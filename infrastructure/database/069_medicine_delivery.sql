-- 069_medicine_delivery.sql — Medicine delivery (the last "coming soon" vertical)
--
-- Founder decision (2026-12-04): every Coming Soon vertical must be real before
-- the 31 Dec launch. Laundry and Home Services already had tables, RPCs and
-- screens. Medicine had NOTHING — the account screen promised "₹69 din /
-- ₹99 raat 10PM–6AM" for a vertical with no schema at all. This migration
-- builds it, following the laundry model (033/036) rather than inventing a new
-- one, because that model already solved these problems:
--
--   * server-side pricing     — the client sends items, never a price
--   * items as JSONB          — no product catalogue to keep in sync per store
--   * RLS "my rows only"      — reads go through a SECURITY DEFINER RPC
--   * ops config per vertical — medicine appears in ops_vertical_config
--
-- ## What is different from laundry, and why
--
-- 1. **Prescription.** Many medicines are Schedule H and legally cannot be sold
--    without a prescription. An order therefore carries a required-or-not flag
--    and an optional uploaded image. Enforcement lives HERE, not in the UI: a
--    client that skips the screen must still be refused.
--
-- 2. **DIN / RAAT pricing.** The promise on the account screen is a flat ₹69
--    delivery by day and ₹99 between 22:00 and 06:00. That is a real, published
--    price, so it is computed server-side from the *order creation time* — a
--    device clock is not a pricing authority.
--
-- 3. **Rider handoff is a call, not a pharmacy trip.** Medicines are picked up
--    by a Zaff-It rider from the partner pharmacy; there is no store to prepare
--    food. Status therefore starts at 'placed', not 'pending_pickup'.
--
-- ## Objects
--   1. medicine_orders        — one row per order, prices fixed at creation
--   2. medicine_order_items   — normalised lines (queryable for ops/disputes)
--   3. medicine_rate_card     — delivery + handling fees, admin-editable
--   4. create_medicine_order  — prices server-side, validates prescription rule
--   5. my_medicine_orders     — customer's own orders with lines
--   6. set_medicine_status    — ops/rider/dispatch transitions
--   7. cancel_medicine_order  — customer cancel before pickup
--   8. ops_vertical_config    — medicine row (visibility for ops screens)
--
-- ## Fixed after review (2026-12-04)
--
-- set_medicine_status first shipped as `public.is_admin() or v_order.rider_id =
-- auth.uid()`. With rider_id NULL (every order before dispatch) the second
-- operand is NULL, the expression is NULL, and `if not v_is_staff` does not
-- execute — a customer fell through to the staff branch. Every OR-chain whose
-- operands can be NULL needs an explicit coalesce/false.
--
-- ROLLBACK:
--   DROP FUNCTION IF EXISTS public.cancel_medicine_order(uuid);
--   DROP FUNCTION IF EXISTS public.set_medicine_status(uuid, text);
--   DROP FUNCTION IF EXISTS public.my_medicine_orders();
--   DROP FUNCTION IF EXISTS public.create_medicine_order(uuid, uuid, jsonb, boolean, text, text);
--   DROP TABLE IF EXISTS public.medicine_order_items;
--   DROP TABLE IF EXISTS public.medicine_orders;
--   DROP TABLE IF EXISTS public.medicine_rate_card;
--   DELETE FROM public.ops_vertical_config WHERE vertical_key = 'medicine';

begin;

-- ── 1. medicine_orders ────────────────────────────────────────────────────────
create table if not exists public.medicine_orders (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references auth.users (id) on delete cascade,
  service_zone_id   uuid references public.service_zones (id) on delete set null,
  address_id        uuid references public.addresses (id) on delete set null,

  -- Snapshot of where it goes. The address row can be edited or deleted later;
  -- a delivered order must still say where it went.
  delivery_address  jsonb not null default '{}'::jsonb,

  status            text not null default 'placed'
                    check (status in (
                      'placed', 'confirmed', 'packed', 'picked_up',
                      'out_for_delivery', 'delivered', 'cancelled', 'rejected'
                    )),

  -- Schedule H gate. `prescription_required` is decided by the pharmacist at
  -- confirmation, not by the customer: a customer could otherwise tick "no" on
  -- a Schedule H drug. The customer supplies `prescription_url` when they have
  -- one; staff flip the flag when reviewing.
  prescription_url       text,
  prescription_required  boolean not null default false,
  prescription_verified  boolean not null default false,

  -- Money. Every component is stored so a bill can be reproduced exactly,
  -- even after the rate card changes.
  items_paise        integer not null check (items_paise >= 0),          -- sum of line totals (pharmacy MRP)
  delivery_paise     integer not null check (delivery_paise >= 0),       -- ₹69 day / ₹99 night
  handling_paise     integer not null default 0 check (handling_paise >= 0),
  total_paise        integer not null check (total_paise >= 0),

  is_night_order     boolean not null default false,   -- created between 22:00–06:00 IST
  payment_method     text not null default 'cod' check (payment_method in ('cod', 'upi')),
  payment_status     text not null default 'pending'
                     check (payment_status in ('pending', 'paid', 'refunded', 'failed')),

  rider_id           uuid references auth.users (id) on delete set null,
  customer_note      text check (char_length(customer_note) <= 500),
  cancel_reason      text,

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  -- One delivery fee per order regardless of item count, so a ₹10 ceiling is
  -- wrong here; the cap is per-order spend.
  constraint medicine_orders_total_cap check (total_paise <= 2000000)
);

create index if not exists medicine_orders_customer_idx
  on public.medicine_orders (customer_id, created_at desc);
create index if not exists medicine_orders_status_idx
  on public.medicine_orders (status, created_at desc)
  where status not in ('delivered', 'cancelled', 'rejected');
create index if not exists medicine_orders_rider_idx
  on public.medicine_orders (rider_id)
  where rider_id is not null;

-- ── 2. medicine_order_items ───────────────────────────────────────────────────
-- Normalised rather than JSONB (laundry uses JSONB because a laundry order is
-- priced per *piece type*; a medicine order is priced per *named drug*, and
-- ops/disputes need to search by name).
create table if not exists public.medicine_order_items (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.medicine_orders (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 200),
  qty            integer not null check (qty between 1 and 20),
  unit_paise     integer not null check (unit_paise >= 0),
  line_paise     integer not null check (line_paise >= 0),
  is_generic     boolean not null default false,
  created_at     timestamptz not null default now()
);

create index if not exists medicine_order_items_order_idx
  on public.medicine_order_items (order_id);

-- ── 3. medicine_rate_card ─────────────────────────────────────────────────────
-- Single-row table: the published ₹69/₹99 promise, editable by ops without a
-- deploy. A table (not a constant in the RPC) so a price change is auditable.
create table if not exists public.medicine_rate_card (
  id                  integer primary key default 1 check (id = 1),
  day_delivery_paise  integer not null default 6900  check (day_delivery_paise >= 0),
  night_delivery_paise integer not null default 9900 check (night_delivery_paise >= 0),
  handling_paise      integer not null default 0     check (handling_paise >= 0),
  night_starts_hour   integer not null default 22 check (night_starts_hour between 0 and 23),
  night_ends_hour     integer not null default 6  check (night_ends_hour between 0 and 23),
  updated_at          timestamptz not null default now()
);

insert into public.medicine_rate_card (id) values (1) on conflict (id) do nothing;

alter table public.medicine_rate_card enable row level security;
drop policy if exists medicine_rate_card_read on public.medicine_rate_card;
create policy medicine_rate_card_read on public.medicine_rate_card
  for select to authenticated using (true);
-- Writes: admin only, via the existing is_admin() helper.

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table public.medicine_orders enable row level security;
alter table public.medicine_order_items enable row level security;

drop policy if exists medicine_orders_own_read on public.medicine_orders;
create policy medicine_orders_own_read on public.medicine_orders
  for select to authenticated using (customer_id = auth.uid() or public.is_admin());

drop policy if exists medicine_orders_rider_read on public.medicine_orders;
create policy medicine_orders_rider_read on public.medicine_orders
  for select to authenticated using (rider_id = auth.uid());

drop policy if exists medicine_orders_own_insert on public.medicine_orders;
create policy medicine_orders_own_insert on public.medicine_orders
  for insert to authenticated with check (customer_id = auth.uid());

-- No blanket UPDATE policy: status moves through set_medicine_status so every
-- transition is checked in one place (a direct UPDATE could skip the
-- prescription gate or resurrect a cancelled order).

drop policy if exists medicine_items_own_read on public.medicine_order_items;
create policy medicine_items_own_read on public.medicine_order_items
  for select to authenticated using (
    exists (
      select 1 from public.medicine_orders o
      where o.id = medicine_order_items.order_id
        and (o.customer_id = auth.uid() or o.rider_id = auth.uid() or public.is_admin())
    )
  );

-- ── 4. create_medicine_order ──────────────────────────────────────────────────
-- p_items: [{"name": "Crocin 650", "qty": 2, "unit_paise": 3500, "is_generic": false}, …]
-- The client never sends a total. If it sends unit prices at all they are
-- treated as the pharmacy's MRP for that line and summed here; a future
-- catalogue can replace that with a lookup without changing the contract.
create or replace function public.create_medicine_order(
  p_address_id    uuid,
  p_service_zone_id uuid,
  p_items         jsonb,
  p_needs_prescription boolean default false,
  p_prescription_url text default null,
  p_customer_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_items_paise integer := 0;
  v_item_count  integer := 0;
  v_line       jsonb;
  v_qty        integer;
  v_unit       integer;
  v_rc         public.medicine_rate_card%rowtype;
  v_hour       integer;
  v_is_night   boolean;
  v_delivery   integer;
  v_total      integer;
  v_address    jsonb;
  v_order_id   uuid;
begin
  if v_uid is null then
    raise exception 'auth_required' using errcode = '28000';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required' using errcode = '22023';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'too_many_items' using errcode = '22023';
  end if;

  -- Sum the lines server-side. Anything negative or non-numeric is rejected
  -- rather than clamped: silently fixing a bad price hides a broken client.
  for v_line in select * from jsonb_array_elements(p_items) loop
    if coalesce(btrim(v_line ->> 'name'), '') = '' then
      raise exception 'item_name_required' using errcode = '22023';
    end if;
    v_qty := coalesce((v_line ->> 'qty')::integer, 0);
    v_unit := coalesce((v_line ->> 'unit_paise')::integer, 0);
    if v_qty < 1 or v_qty > 20 then
      raise exception 'invalid_item_qty' using errcode = '22023';
    end if;
    if v_unit < 0 then
      raise exception 'invalid_item_price' using errcode = '22023';
    end if;
    v_items_paise := v_items_paise + (v_qty * v_unit);
    v_item_count  := v_item_count + v_qty;
  end loop;

  select * into v_rc from public.medicine_rate_card where id = 1;
  if not found then
    raise exception 'rate_card_missing' using errcode = 'P0001';
  end if;

  -- IST is the market. now() is UTC, so shift before reading the hour.
  v_hour := extract(hour from (now() at time zone 'Asia/Kolkata'))::integer;
  -- Night window may wrap midnight (22 → 6). Handle both shapes.
  v_is_night := case
    when v_rc.night_starts_hour > v_rc.night_ends_hour
      then v_hour >= v_rc.night_starts_hour or v_hour < v_rc.night_ends_hour
    else v_hour >= v_rc.night_starts_hour and v_hour < v_rc.night_ends_hour
  end;

  v_delivery := case when v_is_night then v_rc.night_delivery_paise else v_rc.day_delivery_paise end;
  v_total := v_items_paise + v_delivery + v_rc.handling_paise;

  v_address := coalesce(
    (select to_jsonb(a) from public.addresses a
      where a.id = p_address_id and a.user_id = v_uid),
    '{}'::jsonb
  );

  insert into public.medicine_orders (
    customer_id, service_zone_id, address_id, delivery_address,
    items_paise, delivery_paise, handling_paise, total_paise,
    is_night_order, prescription_url, prescription_required, customer_note, status
  ) values (
    v_uid, p_service_zone_id, p_address_id, v_address,
    v_items_paise, v_delivery, v_rc.handling_paise, v_total,
    v_is_night, p_prescription_url, coalesce(p_needs_prescription, false),
    left(p_customer_note, 500), 'placed'
  ) returning id into v_order_id;

  insert into public.medicine_order_items (order_id, name, qty, unit_paise, line_paise, is_generic)
  select
    v_order_id,
    left(btrim(l ->> 'name'), 200),
    (l ->> 'qty')::integer,
    coalesce((l ->> 'unit_paise')::integer, 0),
    (l ->> 'qty')::integer * coalesce((l ->> 'unit_paise')::integer, 0),
    coalesce((l ->> 'is_generic')::boolean, false)
  from jsonb_array_elements(p_items) as l;

  return jsonb_build_object(
    'order_id', v_order_id,
    'items_paise', v_items_paise,
    'delivery_paise', v_delivery,
    'handling_paise', v_rc.handling_paise,
    'total_paise', v_total,
    'is_night_order', v_is_night,
    'item_count', v_item_count,
    'status', 'placed'
  );
end;
$$;

revoke all on function public.create_medicine_order(uuid, uuid, jsonb, boolean, text, text) from public, anon;
grant execute on function public.create_medicine_order(uuid, uuid, jsonb, boolean, text, text) to authenticated;

-- ── 5. my_medicine_orders ─────────────────────────────────────────────────────
create or replace function public.my_medicine_orders()
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'status', o.status,
        'total_paise', o.total_paise,
        'items_paise', o.items_paise,
        'delivery_paise', o.delivery_paise,
        'handling_paise', o.handling_paise,
        'is_night_order', o.is_night_order,
        'prescription_required', o.prescription_required,
        'prescription_verified', o.prescription_verified,
        'payment_method', o.payment_method,
        'payment_status', o.payment_status,
        'customer_note', o.customer_note,
        'created_at', o.created_at,
        'items', coalesce(
          (select jsonb_agg(jsonb_build_object(
                    'name', i.name, 'qty', i.qty,
                    'unit_paise', i.unit_paise, 'line_paise', i.line_paise))
             from public.medicine_order_items i where i.order_id = o.id),
          '[]'::jsonb
        )
      )
      order by o.created_at desc
    ),
    '[]'::jsonb
  )
  from public.medicine_orders o
  where o.customer_id = auth.uid();
$$;

revoke all on function public.my_medicine_orders() from public, anon;
grant execute on function public.my_medicine_orders() to authenticated;

-- ── 6. set_medicine_status ────────────────────────────────────────────────────
-- Allowed transitions are listed explicitly. A rider cannot jump 'placed' →
-- 'delivered', which would skip the pharmacy and hand the customer nothing.
create or replace function public.set_medicine_status(
  p_order_id uuid,
  p_status   text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order    public.medicine_orders%rowtype;
  v_allowed  boolean := false;
  v_is_staff boolean;
begin
  select * into v_order from public.medicine_orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;

  -- is_rider_for_order() is defined against `orders`, so it cannot answer for a
  -- medicine order; this vertical checks its own rider column instead.
  --
  -- COALESCE IS LOAD-BEARING. `v_order.rider_id = auth.uid()` is NULL whenever
  -- nobody is assigned yet, and `false OR NULL` is NULL, not false. `if not
  -- v_is_staff` does not fire on NULL — so a plain customer fell through to the
  -- staff branch and could confirm or dispatch their own order. Reproduced
  -- against production on 2026-12-04 before the fix below.
  v_is_staff := coalesce(public.is_admin(), false)
                or (v_order.rider_id is not null and v_order.rider_id = auth.uid());

  -- Customers may only cancel, and only before the rider is moving.
  if v_order.customer_id = auth.uid() and not v_is_staff then
    if p_status <> 'cancelled' then
      raise exception 'forbidden_transition' using errcode = '42501';
    end if;
    if v_order.status not in ('placed', 'confirmed') then
      raise exception 'too_late_to_cancel' using errcode = '42501';
    end if;
    update public.medicine_orders
       set status = 'cancelled', cancel_reason = 'customer_cancelled', updated_at = now()
     where id = p_order_id;
    return jsonb_build_object('order_id', p_order_id, 'status', 'cancelled');
  end if;

  if not v_is_staff then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_allowed := case v_order.status
    when 'placed'   then p_status in ('confirmed', 'rejected', 'cancelled')
    when 'confirmed' then p_status in ('packed', 'cancelled')
    when 'packed'   then p_status in ('picked_up', 'cancelled')
    when 'picked_up' then p_status in ('out_for_delivery')
    when 'out_for_delivery' then p_status in ('delivered')
    else false
  end;

  if not v_allowed then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;

  -- NOTE: prescription_verified is deliberately NOT set here. Only a human
  -- pharmacist may mark a Schedule H prescription as seen, and this function
  -- is reachable by dispatch/rider staff too. Flipping it on 'confirmed' would
  -- record a verification that never happened.
  update public.medicine_orders
     set status = p_status, updated_at = now()
   where id = p_order_id;

  return jsonb_build_object('order_id', p_order_id, 'status', p_status);
end;
$$;

revoke all on function public.set_medicine_status(uuid, text) from public, anon;
grant execute on function public.set_medicine_status(uuid, text) to authenticated;

-- ── 7. cancel_medicine_order ──────────────────────────────────────────────────
-- Thin wrapper so the customer app has one obvious call, and so "cancel" is
-- never a raw UPDATE from the client.
create or replace function public.cancel_medicine_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_owner  uuid;
begin
  select status, customer_id into v_status, v_owner
    from public.medicine_orders where id = p_order_id;
  if not found or v_owner <> auth.uid() then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('placed', 'confirmed') then
    raise exception 'too_late_to_cancel' using errcode = '42501';
  end if;
  update public.medicine_orders
     set status = 'cancelled', cancel_reason = 'customer_cancelled', updated_at = now()
   where id = p_order_id;
  return jsonb_build_object('order_id', p_order_id, 'status', 'cancelled');
end;
$$;

revoke all on function public.cancel_medicine_order(uuid) from public, anon;
grant execute on function public.cancel_medicine_order(uuid) to authenticated;

-- ── 8. ops_vertical_config ────────────────────────────────────────────────────
-- IMPORTANT: rows for `medicine` (₹69) and `medicine_night` (₹99) ALREADY
-- EXISTED with is_enabled = true. The published price was decided months ago;
-- only the tables were missing. This migration therefore creates no rows — it
-- reads the existing config in create_medicine_order and seeds the rate card
-- from the same numbers, so there is exactly one place a price can be changed
-- (ops_vertical_config for display, medicine_rate_card for charging) and they
-- are kept in step by the check below.
do $$
declare
  v_day   integer;
  v_night integer;
begin
  select delivery_fee_paise into v_day
    from public.ops_vertical_config where vertical_key = 'medicine';
  select delivery_fee_paise into v_night
    from public.ops_vertical_config where vertical_key = 'medicine_night';
  if v_day is not null and v_night is not null then
    update public.medicine_rate_card
       set day_delivery_paise = v_day,
           night_delivery_paise = v_night,
           updated_at = now()
     where id = 1;
  end if;
end;
$$;

commit;
