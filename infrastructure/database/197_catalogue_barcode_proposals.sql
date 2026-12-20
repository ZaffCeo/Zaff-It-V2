-- 197 — a merchant's confirmed scan becomes a proposal, not a catalogue row
--
-- 196 gave the catalogue one safe way to learn a barcode, and `barcode-import.mjs`
-- turns an operator's sheet into calls to it. Both assume the number reaches ops
-- somehow. The person holding the packet is the cheapest verifier the platform has,
-- and today the app scans a packet, shows the answer, and forgets it.
--
-- The phone must not write `catalogue_master`: a device that can attach a barcode
-- can attach the *wrong* barcode to a product every customer in the zone buys. So a
-- confirmed scan becomes a row in a queue that only ops can act on — a proposal,
-- with the evidence that produced it (which source said the name, what the pack
-- said) and the shop that saw the packet.
--
-- ── The rules ────────────────────────────────────────────────────────────────
--
--   * one live proposal per packet. Ten shops scanning the same atta is one row to
--     review, not ten — the second proposal joins the first (`duplicate = true`).
--   * a packet already in the catalogue is not a proposal. The function says which
--     SKU holds it, because "we already have this" is the useful answer.
--   * the proposal remembers *where the name came from*. A proposal typed by the
--     merchant and one read off Open Food Facts are different claims, and the
--     reviewer needs to know which they are looking at.
--   * applying is ops-only and goes through `attach_master_barcode()`, so a
--     proposal inherits all four of 196's refusals. It is marked `accepted` only if
--     the attach actually happened.
--
-- ROLLBACK
--   DROP FUNCTION IF EXISTS public.apply_catalogue_barcode_proposal(uuid, text);
--   DROP FUNCTION IF EXISTS public.reject_catalogue_barcode_proposal(uuid, text);
--   DROP FUNCTION IF EXISTS public.propose_catalogue_barcode(text, text, text, text, text, text, uuid);
--   DROP TABLE IF EXISTS public.catalogue_barcode_proposals;

-- ── 1. The queue ────────────────────────────────────────────────────────────
create table if not exists public.catalogue_barcode_proposals (
  id              uuid primary key default gen_random_uuid(),
  /** Canonical GTIN-14, the same form `catalogue_master.barcode` holds. */
  barcode         text not null,
  store_id        uuid references public.stores (id) on delete set null,
  proposed_by     uuid,
  /** What the scan said, kept as evidence rather than trusted as data. */
  external_name   text,
  external_brand  text,
  quantity        text,
  source          text not null default 'manual' check (source in ('openfoodfacts', 'openproducts', 'upcitemdb', 'manual')),
  note            text,
  status          text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  master_sku      text references public.catalogue_master (sku) on delete set null,
  created_at      timestamptz not null default now(),
  reviewed_at     timestamptz,
  reviewed_by     uuid,
  decision_note   text,
  constraint catalogue_barcode_proposals_gtin_ck check (barcode ~ '^\d{14}$'),
  constraint catalogue_barcode_proposals_decision_ck check (
    status = 'pending'
    or (reviewed_at is not null and (status <> 'rejected' or decision_note is not null))
  )
);

comment on table public.catalogue_barcode_proposals is
  'Packets a merchant scanned and confirmed that the master catalogue does not know yet. '
  'Phones propose; only ops applies, through attach_master_barcode() (196).';

comment on column public.catalogue_barcode_proposals.external_name is
  'The name the scan returned, kept as evidence. It is not the catalogue name and is '
  'never copied into catalogue_master without a human.';

/* One live row per packet: the queue is a list of packets, not a list of shops. */
create unique index if not exists catalogue_barcode_proposals_pending_uidx
  on public.catalogue_barcode_proposals (barcode)
  where status = 'pending';

create index if not exists catalogue_barcode_proposals_store_idx
  on public.catalogue_barcode_proposals (store_id, created_at desc);

alter table public.catalogue_barcode_proposals enable row level security;

/* A shop sees its own proposals; an admin sees the queue. Nobody inserts directly —
 * `propose_catalogue_barcode()` is the only door, which is what keeps the packet
 * validation in one place. */
drop policy if exists catalogue_barcode_proposals_read on public.catalogue_barcode_proposals;
create policy catalogue_barcode_proposals_read on public.catalogue_barcode_proposals
  for select using (
    public.is_admin()
    or (store_id is not null and public.is_merchant_owner_of_store(store_id))
  );

revoke all on public.catalogue_barcode_proposals from anon, authenticated;
grant select on public.catalogue_barcode_proposals to authenticated;

-- ── 2. Proposing ────────────────────────────────────────────────────────────
create or replace function public.propose_catalogue_barcode(
  p_barcode       text,
  p_external_name text default null,
  p_external_brand text default null,
  p_quantity      text default null,
  p_source        text default 'manual',
  p_note          text default null,
  p_store_id      uuid default null
)
returns table (proposal_id uuid, gtin14 text, state text, master_sku text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_gtin   text := public.gtin14(p_barcode);
  v_store  uuid := p_store_id;
  v_master text;
  v_row    public.catalogue_barcode_proposals%rowtype;
begin
  if auth.uid() is null then
    raise exception 'propose_catalogue_barcode: sign in first' using errcode = '42501';
  end if;
  if v_gtin is null then
    raise exception 'propose_catalogue_barcode: % is not a valid GTIN (length or check digit)', p_barcode
      using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('openfoodfacts', 'openproducts', 'upcitemdb', 'manual') then
    raise exception 'propose_catalogue_barcode: unknown source %', p_source using errcode = '22023';
  end if;

  /* Which shop saw the packet. A merchant with one shop should not have to send an
   * id; a merchant with three does, because "somewhere in my account" is not
   * evidence of anything. */
  if v_store is null then
    select s.id into v_store
      from public.stores s
      join public.merchants m on m.id = s.merchant_id
     where m.owner_user_id = auth.uid()
       and m.is_active
     order by s.created_at
     limit 2;
    if v_store is null then
      raise exception 'propose_catalogue_barcode: no shop is linked to this account' using errcode = '42501';
    end if;
    if (select count(*) from public.stores s join public.merchants m on m.id = s.merchant_id
         where m.owner_user_id = auth.uid() and m.is_active) > 1 then
      raise exception 'propose_catalogue_barcode: this account owns several shops — pass p_store_id'
        using errcode = '22023';
    end if;
  elsif not public.is_merchant_owner_of_store(v_store) and not public.is_admin() then
    raise exception 'propose_catalogue_barcode: % is not your shop', v_store using errcode = '42501';
  end if;

  /* Already ours? That is the answer, not a queue entry. */
  select m.sku into v_master from public.catalogue_master m where m.barcode = v_gtin;
  if v_master is not null then
    return query select null::uuid, v_gtin, 'already_in_catalogue'::text, v_master;
    return;
  end if;

  /* The same packet, scanned in another shop, is the same packet. Joining the live
   * proposal is how the queue stays a list of packets. */
  select * into v_row from public.catalogue_barcode_proposals p
   where p.barcode = v_gtin and p.status = 'pending';
  if found then
    return query select v_row.id, v_gtin, 'already_proposed'::text, v_row.master_sku;
    return;
  end if;

  insert into public.catalogue_barcode_proposals
    (barcode, store_id, proposed_by, external_name, external_brand, quantity, source, note)
  values
    (v_gtin, v_store, auth.uid(), nullif(btrim(p_external_name), ''), nullif(btrim(p_external_brand), ''),
     nullif(btrim(p_quantity), ''), p_source, nullif(btrim(p_note), ''))
  returning * into v_row;

  return query select v_row.id, v_gtin, 'proposed'::text, v_row.master_sku;
end;
$$;

comment on function public.propose_catalogue_barcode(text, text, text, text, text, text, uuid) is
  'A merchant confirms a scan the catalogue does not know: queues the packet with the '
  'evidence that produced it. Returns already_in_catalogue (with the SKU), '
  'already_proposed, or proposed. Never writes catalogue_master.';

revoke all on function public.propose_catalogue_barcode(text, text, text, text, text, text, uuid)
  from public, anon;
grant execute on function public.propose_catalogue_barcode(text, text, text, text, text, text, uuid)
  to authenticated, service_role;

-- ── 3. Applying and rejecting — ops only ────────────────────────────────────
create or replace function public.apply_catalogue_barcode_proposal(p_id uuid, p_sku text)
returns table (proposal_id uuid, master_sku text, attached boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row      public.catalogue_barcode_proposals%rowtype;
  v_attached boolean;
begin
  select * into v_row from public.catalogue_barcode_proposals p where p.id = p_id for update;
  if not found then
    raise exception 'apply_catalogue_barcode_proposal: no proposal %', p_id using errcode = 'P0002';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'apply_catalogue_barcode_proposal: % is already %', p_id, v_row.status
      using errcode = '22023';
  end if;

  /* Through 196, so an accepted proposal cannot do anything a sheet could not: a
   * bad check digit, another row's packet, or re-pointing a row is refused here too. */
  select a.attached into v_attached
    from public.attach_master_barcode(p_sku, v_row.barcode, 'packet', null) a;

  update public.catalogue_barcode_proposals p
     set status = 'accepted',
         master_sku = p_sku,
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where p.id = p_id;

  return query select p_id, p_sku, coalesce(v_attached, false);
end;
$$;

comment on function public.apply_catalogue_barcode_proposal(uuid, text) is
  'Ops only. Attaches the proposal''s packet to p_sku through attach_master_barcode() and '
  'marks it accepted — acceptance means the catalogue actually changed.';

create or replace function public.reject_catalogue_barcode_proposal(p_id uuid, p_note text)
returns table (proposal_id uuid, state text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.catalogue_barcode_proposals%rowtype;
begin
  if p_note is null or btrim(p_note) = '' then
    raise exception 'reject_catalogue_barcode_proposal: say why — a rejected packet with no '
      'reason is one somebody proposes again next week' using errcode = '22023';
  end if;
  select * into v_row from public.catalogue_barcode_proposals p where p.id = p_id for update;
  if not found then
    raise exception 'reject_catalogue_barcode_proposal: no proposal %', p_id using errcode = 'P0002';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'reject_catalogue_barcode_proposal: % is already %', p_id, v_row.status
      using errcode = '22023';
  end if;

  update public.catalogue_barcode_proposals p
     set status = 'rejected', decision_note = btrim(p_note), reviewed_at = now(), reviewed_by = auth.uid()
   where p.id = p_id;

  return query select p_id, 'rejected'::text;
end;
$$;

comment on function public.reject_catalogue_barcode_proposal(uuid, text) is
  'Ops only. A rejection must carry a reason.';

revoke all on function public.apply_catalogue_barcode_proposal(uuid, text)
  from public, anon, authenticated;
grant execute on function public.apply_catalogue_barcode_proposal(uuid, text) to service_role;

revoke all on function public.reject_catalogue_barcode_proposal(uuid, text)
  from public, anon, authenticated;
grant execute on function public.reject_catalogue_barcode_proposal(uuid, text) to service_role;
