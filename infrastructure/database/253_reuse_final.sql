-- ============================================================================
-- 253 — ReUse: rent with dates, rate the other side, see who you are buying from.
--
-- WHAT WAS MISSING (from `docs/product/verticals-strategy-2026-12-22.md` §1)
-- -------------------------------------------------------------------------
--   * A rental was a deal with a day rate and no dates. `reuse_rentals` existed
--     (179) with `starts_on`, `ends_on` and a deposit, but nothing wrote a row,
--     so "Rent" was a sale with a different label. The customer could not say
--     *when* they wanted the item, and the shop could not see how long.
--   * Nothing let either side rate the other after a handover. Twenty deals in,
--     no one knew who was reliable; every new customer started blind.
--   * There was no way to see "who is this seller": name, how long on Zaff-It,
--     how many finished deals, what past buyers said. The "more from this
--     seller" rail was the only hint of a person behind the listing.
--
-- WHAT THIS MIGRATION ADDS
-- ------------------------
--   1. `reuse_offers` gains `starts_on` and `days` (both null or both set,
--      days 1..60). A rental reservation carries the dates it is for.
--   2. `reuse_accept_offer` (recreated from 229) reads those two columns:
--        - the deal amount for a rent listing is recomputed on the server as
--          `rent_per_day_paise * days` — the client cannot pick a cheaper
--          total by editing the amount;
--        - the listing's deposit is copied to the deal (it already was);
--        - a `reuse_rentals` row is created with `ends_on = starts_on + days - 1`,
--          so the rental now has the dates and the deposit period the customer
--          was shown.
--      A sale, or a legacy offer with no dates, behaves exactly as before.
--   3. `reuse_reviews` — one review per side per deal, written only after the
--      deal is `released` (both sides confirmed the handover, 251). Both the
--      buyer and the seller can review the other. Rating 1..5, up to 3 of four
--      fixed tags (on time / as described / polite / careful), optional body
--      up to 300 characters. Publicly readable (a reputation nobody can see
--      is not a reputation); written only through `reuse_submit_review`, so a
--      modified client cannot review a deal it was not part of.
--   4. `reuse_seller_profile(seller_id)` — one SECURITY DEFINER call that
--      returns the seller's display name, member-since date, finished deals,
--      average rating, review count and the five most recent reviews. It is
--      readable by anon too: the profile is the trust signal shown before a
--      customer ever chats, and `profiles` itself stays own-or-admin (001).
--
-- WHAT IT DOES NOT DO
-- -------------------
--   * No notification for a new review. One more notification kind for "you
--     were rated" is noise on a marketplace where a review is not urgent.
--   * No money. A deposit is still a promise between two people; the app
--     records the period it is for, not a held amount.
-- ============================================================================

-- ── 1. rental dates on an offer ─────────────────────────────────────────────

alter table public.reuse_offers
  add column if not exists starts_on date,
  add column if not exists days integer;

alter table public.reuse_offers
  drop constraint if exists reuse_offer_rental_shape;
alter table public.reuse_offers
  add constraint reuse_offer_rental_shape check (
    (starts_on is null and days is null)
    or (starts_on is not null and days is not null and days between 1 and 60)
  );

comment on column public.reuse_offers.starts_on is
  'First day of a rental reservation. Null for a sale or an offer with no dates.';
comment on column public.reuse_offers.days is
  'Number of rental days the buyer asked for (1..60). Both rental columns are set together.';

-- ── 2. accepting an offer: dates become a rental row ────────────────────────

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
  v_is_rent boolean;
  v_amount integer;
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
    /* Row 50 (229): mark and return NULL, never update-then-raise. */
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

  v_mode := coalesce(p_mode, 'safe_meetup');
  if v_mode not in ('doorstep_check', 'safe_meetup', 'direct_pickup') then
    raise exception 'unknown mode %', v_mode using errcode = '22023';
  end if;

  v_is_rent := v_listing.deal = 'rent';

  /* A dated reservation is priced by the listing, not by the client: days × the
   * seller's own day rate. An offer with no dates keeps its agreed amount, which
   * is how every sale and every pre-253 rental already worked. */
  if v_is_rent and v_offer.days is not null and v_offer.starts_on is not null then
    if v_listing.rent_per_day_paise is null then
      raise exception 'listing has no day rate' using errcode = 'P0001';
    end if;
    v_amount := v_listing.rent_per_day_paise * v_offer.days;
  else
    v_amount := v_offer.amount_paise;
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
    case when v_is_rent then 'rent' else 'sale' end,
    v_mode,
    v_amount,
    case when v_is_rent then coalesce(v_listing.deposit_paise, 0) else 0 end,
    case when v_mode = 'doorstep_check' then 300 else 0 end
  )
  returning id into v_deal_id;

  if v_is_rent and v_offer.days is not null and v_offer.starts_on is not null then
    insert into public.reuse_rentals (deal_id, starts_on, ends_on)
    values (v_deal_id, v_offer.starts_on, v_offer.starts_on + (v_offer.days - 1))
    on conflict (deal_id) do nothing;
  end if;

  update public.reuse_offers
  set status = 'accepted',
      amount_paise = v_amount
  where id = v_offer.id;

  update public.reuse_offers
  set status = 'declined'
  where listing_id = v_listing.id
    and id <> v_offer.id
    and status = 'pending';

  update public.reuse_listings set status = 'closed' where id = v_listing.id;

  return v_deal_id;
end;
$$;

revoke all on function public.reuse_accept_offer(uuid, text) from public, anon;
grant execute on function public.reuse_accept_offer(uuid, text) to authenticated;

comment on function public.reuse_accept_offer(uuid, text) is
  'Seller-only: accepts a pending offer, closes the listing, and for a dated rent offer prices the deal as day rate x days and writes the reuse_rentals row.';

-- ── 3. reviews: one per side per finished deal ──────────────────────────────

create table if not exists public.reuse_reviews (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.reuse_deals (id) on delete cascade,
  reviewer_id uuid not null references auth.users (id) on delete cascade,
  /** The other party: the seller is rated by the buyer and the buyer by the seller. */
  subject_id uuid not null references auth.users (id) on delete cascade,
  rating integer not null,
  tags text[] not null default '{}',
  body text,
  created_at timestamptz not null default now(),

  constraint reuse_review_rating check (rating between 1 and 5),
  constraint reuse_review_tags_allowed check (
    tags <@ array['on_time', 'as_described', 'polite', 'careful']::text[]
    and cardinality(tags) <= 3
  ),
  constraint reuse_review_body_len check (body is null or char_length(body) <= 300),
  constraint reuse_review_not_self check (reviewer_id <> subject_id),
  constraint reuse_review_once unique (deal_id, reviewer_id)
);

comment on table public.reuse_reviews is
  'A review one side of a released ReUse deal leaves for the other: 1..5 stars, up to 3 fixed tags, optional body. Public to read, written only through reuse_submit_review.';

create index if not exists reuse_reviews_subject_idx
  on public.reuse_reviews (subject_id, created_at desc);

alter table public.reuse_reviews enable row level security;

-- Reputation is public: a rating nobody can read protects nobody.
drop policy if exists reuse_reviews_read on public.reuse_reviews;
create policy reuse_reviews_read on public.reuse_reviews
  for select to anon, authenticated
  using (true);

revoke all on public.reuse_reviews from anon, authenticated;
grant select on public.reuse_reviews to anon, authenticated;

create or replace function public.reuse_submit_review(
  p_deal_id uuid,
  p_rating integer,
  p_tags text[] default '{}'::text[],
  p_body text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  d public.reuse_deals;
  v_subject uuid;
  v_tags text[];
  v_body text;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  select * into d from public.reuse_deals where id = p_deal_id;
  if d.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if d.buyer_id <> auth.uid() and d.seller_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_yours');
  end if;
  /* Only a finished handover can be rated: a deal still at `held` has not
   * happened yet, and a cancelled one has nothing to judge. */
  if d.status <> 'released' then
    return jsonb_build_object('ok', false, 'reason', 'not_settled');
  end if;

  v_subject := case when d.buyer_id = auth.uid() then d.seller_id else d.buyer_id end;

  if p_rating is null or p_rating not between 1 and 5 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_rating');
  end if;

  v_tags := coalesce(p_tags, '{}'::text[]);
  if cardinality(v_tags) > 3
     or not (v_tags <@ array['on_time', 'as_described', 'polite', 'careful']::text[]) then
    return jsonb_build_object('ok', false, 'reason', 'invalid_tags');
  end if;
  /* The same tag twice is one tag. */
  select coalesce(array_agg(distinct t), '{}'::text[]) into v_tags from unnest(v_tags) as t;

  v_body := nullif(btrim(coalesce(p_body, '')), '');
  if v_body is not null and char_length(v_body) > 300 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_body');
  end if;

  if exists (
    select 1 from public.reuse_reviews where deal_id = p_deal_id and reviewer_id = auth.uid()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'exists');
  end if;

  begin
    insert into public.reuse_reviews (deal_id, reviewer_id, subject_id, rating, tags, body)
    values (p_deal_id, auth.uid(), v_subject, p_rating, v_tags, v_body);
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'reason', 'exists');
  end;

  return jsonb_build_object('ok', true);
end;
$$;

comment on function public.reuse_submit_review(uuid, integer, text[], text) is
  'Either party of a released ReUse deal rates the other once: 1..5 stars, up to 3 fixed tags, optional 300-char body. Returns { ok, reason }.';

revoke all on function public.reuse_submit_review(uuid, integer, text[], text)
  from public, anon, authenticated;
grant execute on function public.reuse_submit_review(uuid, integer, text[], text)
  to authenticated, service_role;

-- ── 4. the seller profile: who am I buying from ─────────────────────────────

create or replace function public.reuse_seller_profile(p_seller_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_since timestamptz;
  v_deals integer;
  v_avg numeric;
  v_count integer;
  v_recent jsonb;
begin
  if p_seller_id is null then
    return jsonb_build_object('found', false);
  end if;

  select full_name, created_at into v_name, v_since
    from public.profiles where id = p_seller_id;
  if v_name is null then
    return jsonb_build_object('found', false);
  end if;

  select count(*) into v_deals
    from public.reuse_deals
   where seller_id = p_seller_id and status = 'released';

  select round(avg(rating)::numeric, 2), count(*) into v_avg, v_count
    from public.reuse_reviews
   where subject_id = p_seller_id;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'rating', x.rating,
               'tags', x.tags,
               'body', x.body,
               'created_at', x.created_at,
               'reviewer_name', x.reviewer_name
             )
             order by x.created_at desc
           ),
           '[]'::jsonb
         )
    into v_recent
    from (
      select r.rating, r.tags, r.body, r.created_at,
             coalesce(p.full_name, '') as reviewer_name
        from public.reuse_reviews r
        left join public.profiles p on p.id = r.reviewer_id
       where r.subject_id = p_seller_id
       order by r.created_at desc
       limit 5
    ) x;

  return jsonb_build_object(
    'found', true,
    'seller_id', p_seller_id,
    'name', v_name,
    'member_since', v_since,
    'deals_done', v_deals,
    'rating_avg', v_avg,
    'review_count', v_count,
    'recent', v_recent
  );
end;
$$;

comment on function public.reuse_seller_profile(uuid) is
  'Public ReUse reputation: seller name, member-since, released deals, average rating, review count and five recent reviews. Returns { found: false } when the profile does not exist.';

revoke all on function public.reuse_seller_profile(uuid) from public, anon, authenticated;
grant execute on function public.reuse_seller_profile(uuid) to anon, authenticated, service_role;
