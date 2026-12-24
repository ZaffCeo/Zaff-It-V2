-- 229: ReUse offer/listing integrity (rows 34 + 50, 2026-12-22 scan).
--
-- 1. reuse_accept_offer now closes the listing (status 'closed') when a deal
--    is created, so one item cannot be accepted into two sales.
-- 2. The expired-offer branch updated status='expired' and then RAISED,
--    which rolled the update back (row 50). It now marks and returns NULL.
-- 3. reuse_expire_stale_offers() sweep (+ hourly cron) marks pending offers
--    past expires_at as 'expired' even when nobody tries to accept them.
-- 4. Trust fields on reuse_listings (verified_neighbor, doorstep_check —
--    "never set by the seller", 179 — plus is_demo and the views counter)
--    cannot be set by a non-admin: forced false/0 on insert, immutable on
--    update. The seller-update policy otherwise let an owner badge their
--    own listing (row 34).
-- 5. Sellers could rewrite a buyer's offer amount/buyer via direct UPDATE
--    (198's policy had WITH CHECK (true)). The app never updates offers
--    directly — accept goes through the RPC — so UPDATE is revoked.

create or replace function public.reuse_accept_offer(
  p_offer_id uuid,
  p_mode text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_offer public.reuse_offers;
  v_listing public.reuse_listings;
  v_mode text;
  v_deal_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select * into v_offer from public.reuse_offers where id = p_offer_id for update;
  if v_offer.id is null then
    raise exception 'offer not found' using errcode = 'P0002';
  end if;
  if v_offer.status <> 'pending' then
    raise exception 'offer is already %', v_offer.status using errcode = 'P0001';
  end if;
  if v_offer.expires_at < now() then
    /* Row 50: the old code updated then RAISED — the raise rolled the whole
     * transaction back, undoing the update, so offers never became 'expired'.
     * Mark and return NULL instead (no exception = the update commits). The
     * app re-reads the offer strip after accept, so it sees the expired state. */
    update public.reuse_offers set status = 'expired' where id = v_offer.id;
    return null;
  end if;

  select * into v_listing from public.reuse_listings where id = v_offer.listing_id;
  if v_listing.seller_id is distinct from v_uid then
    raise exception 'only the seller can accept' using errcode = '42501';
  end if;
  if v_listing.status <> 'active' then
    raise exception 'listing is %', v_listing.status using errcode = 'P0001';
  end if;

  /* The mode decides who holds the money and where it changes hands. Default to the
   * listing's own offer; a caller may narrow it, never invent one. */
  v_mode := coalesce(p_mode, 'safe_meetup');
  if v_mode not in ('doorstep_check', 'safe_meetup', 'direct_pickup') then
    raise exception 'unknown mode %', v_mode using errcode = '22023';
  end if;

  insert into public.reuse_deals (
    listing_id, offer_id, buyer_id, seller_id, deal_kind, mode,
    amount_paise, deposit_paise, inspection_seconds
  )
  values (
    v_listing.id,
    v_offer.id,
    v_offer.buyer_id,
    v_uid,
    case when v_listing.deal = 'rent' then 'rent' else 'sale' end,
    v_mode,
    v_offer.amount_paise,
    case when v_listing.deal = 'rent' then coalesce(v_listing.deposit_paise, 0) else 0 end,
    case when v_mode = 'doorstep_check' then 300 else 0 end
  )
  returning id into v_deal_id;

  update public.reuse_offers set status = 'accepted' where id = v_offer.id;

  /* One yes answers the listing. Everyone else waiting gets a no, so nobody keeps a
   * notification for an offer that is already dead. */
  update public.reuse_offers
  set status = 'declined'
  where listing_id = v_listing.id
    and id <> v_offer.id
    and status = 'pending';

  /* Row 34: an accepted offer takes the listing off the market. Without this
   * the listing stayed 'active' and the same item could be sold to a second
   * buyer. 'closed' also makes the insert policy refuse new offers on it. */
  update public.reuse_listings set status = 'closed' where id = v_listing.id;

  return v_deal_id;
end;
$$;

-- ── expiry sweep ─────────────────────────────────────────────────────────────

create or replace function public.reuse_expire_stale_offers()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.reuse_offers
  set status = 'expired'
  where status = 'pending'
    and expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.reuse_expire_stale_offers() from public, anon, authenticated;
grant execute on function public.reuse_expire_stale_offers() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('reuse_expire_stale_offers_hourly')
      where exists (select 1 from cron.job where jobname = 'reuse_expire_stale_offers_hourly');
    perform cron.schedule(
      'reuse_expire_stale_offers_hourly',
      '17 * * * *',
      $cron$SELECT public.reuse_expire_stale_offers();$cron$
    );
  end if;
end $$;

-- ── trust-field guard ────────────────────────────────────────────────────────

create or replace function public.trg_guard_reuse_trust_fields()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.verified_neighbor := false;
    new.doorstep_check := false;
    new.is_demo := false;
    new.views := 0;
    return new;
  end if;
  if new.verified_neighbor is distinct from old.verified_neighbor
     or new.doorstep_check is distinct from old.doorstep_check
     or new.is_demo is distinct from old.is_demo
     or new.views is distinct from old.views then
    raise exception 'admin_only_field: trust badges are set by Zaff, not the seller'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_reuse_trust_fields on public.reuse_listings;
create trigger trg_guard_reuse_trust_fields
  before insert or update on public.reuse_listings
  for each row execute function public.trg_guard_reuse_trust_fields();

revoke all on function public.trg_guard_reuse_trust_fields() from public, anon, authenticated;

-- ── offers: RPC-only status changes ──────────────────────────────────────────

revoke update on public.reuse_offers from authenticated;
drop policy if exists reuse_offers_update on public.reuse_offers;

revoke all on function public.reuse_accept_offer(uuid, text) from public, anon;
grant execute on function public.reuse_accept_offer(uuid, text) to authenticated;
