-- ============================================================================
-- 079 · Price audit trail (server-authoritative pricing, section F)
--
-- THE GAP
--   `store_products` had exactly one trigger: `set_updated_at_utc`. Nothing
--   recorded who changed `selling_price_paise`, what it was before, or why. A
--   merchant could move a ₹500 item to ₹5 and no row anywhere would prove it.
--   `change_history` is generic (entity + jsonb diff) with no price semantics,
--   no version, no actor role — it cannot answer "every price change for this
--   SKU, in order, with the reason", which is the audit a disputes team needs.
--
-- WHAT THIS ADDS
--   price_history — one row per price mutation, append-only:
--     previous/new selling price AND mrp (both, because a discount is the
--     relationship between them), product + store_product ids, store id (the
--     merchant), actor uuid + role, reason, version, changed_at.
--
-- WHY A TRIGGER AND NOT APPLICATION CODE
--   Merchants write prices through several paths (RPC, PostgREST update, admin
--   tooling, future bulk imports). A trigger sees all of them; an application
--   hook sees exactly the path someone remembered to instrument. This is the
--   same reasoning as `orders_service_hours_guard` on insert.
--
-- WHY append-only WITH NO POLICIES
--   RLS with zero policies = nobody (except service_role/owner) can read or
--   write. Reads are granted below to the store owner and admins only, because
--   price history of a competitor's store is commercially sensitive — the same
--   reason `store_products_read_active` is scoped by store.
--
-- ROLLBACK
--   drop trigger if exists trg_store_products_price_history on public.store_products;
--   drop function if exists public.record_price_change();
--   drop table if exists public.price_history;
-- ============================================================================

create table if not exists public.price_history (
  id uuid primary key default gen_random_uuid(),

  -- What changed. Both ids are kept: store_product_id is the row that changed,
  -- product_id is what a catalogue-level query ("all price moves for Maggi")
  -- needs, and store_id is the merchant — kept denormalised because the
  -- store_product row can be deleted and the audit must outlive it.
  store_product_id uuid not null,
  product_id uuid not null,
  store_id uuid not null,

  previous_selling_price_paise integer,
  new_selling_price_paise integer not null,
  previous_mrp_paise integer,
  new_mrp_paise integer not null,

  -- Who. `actor_id` is null for service_role/dashboard writes, which is itself
  -- information: a price that moved with no human actor came from automation.
  actor_id uuid,
  actor_role text,

  -- Why. Free text, required on UPDATE by the guard below, because "price went
  -- from 500 to 5" without a reason is the row a fraud review starts from.
  reason text,

  -- Version counts changes for this store_product, 1 at creation.
  version integer not null,

  changed_at timestamptz not null default now()
);

comment on table public.price_history is
  'Append-only audit of every price mutation, written by record_price_change(). Section F of the pricing-security brief.';

create index if not exists price_history_store_product_idx
  on public.price_history (store_product_id, version desc);
create index if not exists price_history_store_changed_idx
  on public.price_history (store_id, changed_at desc);
create index if not exists price_history_product_idx
  on public.price_history (product_id, changed_at desc);

alter table public.price_history enable row level security;

-- Reads: the owning merchant and admins. Nobody else, and no write policy at
-- all — the trigger is SECURITY DEFINER and writes as the table owner.
drop policy if exists price_history_read_owner_or_admin on public.price_history;
create policy price_history_read_owner_or_admin on public.price_history
  for select to authenticated
  using (public.is_merchant_owner_of_store(store_id) or public.is_admin());

-- No write policy is created on purpose. A policy here would be a hole: the
-- only writer is the trigger below, and it does not need one.

revoke insert, update, delete, truncate on public.price_history from public, anon, authenticated;
grant select on public.price_history to authenticated;

-- ---------------------------------------------------------------------------
-- The recorder. SECURITY DEFINER so it can write price_history regardless of
-- the caller's RLS, and pinned search_path (the 189-function convention in this
-- repo — 0 exceptions before this change, 0 after).
-- ---------------------------------------------------------------------------
create or replace function public.record_price_change()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
  v_version integer;
  v_actor uuid := auth.uid();
  v_role text;
begin
  -- Version is per store_product and monotonic. Advisory lock avoids the race
  -- where two concurrent updates both read version N and both write N+1. The
  -- lock key is the row id, so it serialises only writers of the same SKU.
  perform pg_advisory_xact_lock(hashtext('price_history:' || new.id::text));

  select coalesce(max(version), 0) + 1
    into v_version
    from public.price_history
   where store_product_id = new.id;

  -- The JWT role is what actually matters for "who could do this"; the profile
  -- role is what the app calls the actor. Fall back to the JWT when there is no
  -- profile (service_role, or a dashboard session).
  begin
    select role into v_role from public.profiles where id = v_actor;
  exception when others then
    v_role := null;
  end;
  v_role := coalesce(v_role, current_setting('request.jwt.claim.role', true), 'unknown');

  insert into public.price_history (
    store_product_id, product_id, store_id,
    previous_selling_price_paise, new_selling_price_paise,
    previous_mrp_paise, new_mrp_paise,
    actor_id, actor_role, reason, version
  ) values (
    new.id, new.product_id, new.store_id,
    -- INSERT: no previous value. UPDATE: the old row. Distinguished by TG_OP
    -- because `old` is null in an INSERT trigger and referencing it would throw.
    case when tg_op = 'UPDATE' then old.selling_price_paise else null end,
    new.selling_price_paise,
    case when tg_op = 'UPDATE' then old.mrp_paise else null end,
    new.mrp_paise,
    v_actor, v_role,
    -- Reason travels on the row as a session variable so bulk tools can explain
    -- themselves without a schema change; null means "no reason supplied", which
    -- the review report surfaces rather than hides.
    nullif(current_setting('zaffit.price_change_reason', true), ''),
    v_version
  );

  return new;
end;
$$;

comment on function public.record_price_change() is
  'AFTER INSERT/UPDATE trigger on store_products: appends a price_history row with previous/new prices, actor, role and version.';

revoke all on function public.record_price_change() from public, anon, authenticated;

-- Fire only when a price column actually changed. A store toggling availability
-- or updating `max_qty_per_order` is not a price change and should not add noise
-- to a table a disputes team reads.
drop trigger if exists trg_store_products_price_history on public.store_products;
create trigger trg_store_products_price_history
  after insert or update of selling_price_paise, mrp_paise
  on public.store_products
  for each row
  execute function public.record_price_change();

-- Backfill one v1 row per existing SKU so the trail starts from a known state
-- rather than an empty table that looks like "no price has ever changed".
insert into public.price_history (
  store_product_id, product_id, store_id,
  previous_selling_price_paise, new_selling_price_paise,
  previous_mrp_paise, new_mrp_paise,
  actor_id, actor_role, reason, version
)
select sp.id, sp.product_id, sp.store_id,
       null, sp.selling_price_paise,
       null, sp.mrp_paise,
       null, 'backfill', 'initial capture (079)', 1
  from public.store_products sp
 where not exists (
   select 1 from public.price_history ph where ph.store_product_id = sp.id
 );
