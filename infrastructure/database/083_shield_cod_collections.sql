-- ============================================================================
-- 083 — ZAFF SHIELD · Per-order COD cash collection and shortfall reconciliation
--
-- THE GAP THIS CLOSES
-- -------------------
-- `order-lifecycle` accepts a COD delivery when the rider sends
-- `cod_cash_collected: true`. The rider never states an amount, and the amount they
-- *do* sometimes send is only compared for equality with the order total. So the
-- system can model exactly two outcomes:
--
--   rider says "collected in full"  → payments.status = 'captured'
--   rider says anything else        → refused with a validation error
--
-- There is no third state, which means **a shortfall cannot be recorded**. A rider
-- who collects ₹800 on an ₹850 order has no way to report it truthfully: the
-- delivery is refused, so they must either lie ("collected in full") or abandon the
-- delivery. `submit_cod_deposit` then also refuses any amount that is not the exact
-- server total, so the batch ledger inherits the same blind spot.
--
-- That is the reconciliation exception from the brief's §9 — "rider deposits ₹800,
-- expected ₹850, unreconciled ₹50" — and today it is unrepresentable.
--
-- DESIGN
-- ------
-- * One row per order (`shield_cod_collections`), created when the rider confirms
--   handover. `expected_paise` is copied from the order, never from the client.
-- * `collected_paise` IS client-supplied, and that is correct: only the rider knows
--   what they actually took. It is validated against the expected amount and a
--   shortfall is *recorded*, not silently rounded up. It never changes the order's
--   authoritative total — `orders.total_paise` is immutable (migration 081).
-- * A shortfall does **not** block delivery completion. Blocking it is what forces
--   riders to lie. It creates an exception for reconciliation instead.
-- * `rider_cod_deposits` keeps its exact-total rule; it now reconciles against
--   `collected_paise` rather than `orders.total_paise`, so a shortfall order can
--   still be deposited for what was actually collected.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. shield_cod_collections — expected vs actually collected, per order
-- ---------------------------------------------------------------------------
create table if not exists public.shield_cod_collections (
    order_id          uuid primary key references public.orders(id) on delete restrict,
    task_id           uuid references public.delivery_tasks(id) on delete set null,
    rider_id          uuid not null references public.profiles(id) on delete restrict,
    expected_paise    integer not null check (expected_paise >= 0),
    collected_paise   integer not null check (collected_paise >= 0),
    discrepancy_paise integer generated always as (collected_paise - expected_paise) stored,
    status            text not null default 'pending' check (status in (
                          'pending',      -- collected, awaiting deposit
                          'reconciled',   -- deposit verified
                          'shortfall',    -- collected less than expected
                          'overage',      -- collected more (rounding, tip, change)
                          'waived'        -- admin wrote the difference off
                      )),
    shortfall_reason  text check (char_length(shortfall_reason) <= 300),
    note              text check (char_length(note) <= 500),
    collected_at      timestamptz not null default now(),
    reconciled_at     timestamptz,
    reconciled_by     uuid,
    created_at        timestamptz not null default now(),

    /* An overage beyond a rounding tolerance is a data-entry error, not a gift. */
    constraint shield_cod_overage_sane check (collected_paise - expected_paise <= 10000)
);

create index if not exists idx_shield_cod_rider
    on public.shield_cod_collections (rider_id, status);
create index if not exists idx_shield_cod_shortfall
    on public.shield_cod_collections (status) where status = 'shortfall';

alter table public.shield_cod_collections enable row level security;

revoke all on public.shield_cod_collections from anon, authenticated;
grant select on public.shield_cod_collections to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='shield_cod_collections'
                    and policyname='shield_cod_collections_read_scoped') then
    create policy shield_cod_collections_read_scoped on public.shield_cod_collections
      for select to authenticated
      using (rider_id = auth.uid()
             or exists (select 1 from public.orders o
                         where o.id = shield_cod_collections.order_id
                           and public.is_merchant_owner_of_store(o.store_id))
             or public.is_admin());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. record_cod_collection — called by the delivered path in order-lifecycle
--
--    Returns a verdict rather than raising on shortfall, because raising is what
--    pushes a rider into lying about the amount.
-- ---------------------------------------------------------------------------
create or replace function public.record_cod_collection(
    p_order_id        uuid,
    p_collected_paise integer,
    p_shortfall_reason text default null,
    p_note            text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_actor    uuid := auth.uid();
    v_is_admin boolean := false;
    v_order    public.orders%rowtype;
    v_task     public.delivery_tasks%rowtype;
    v_expected integer;
    v_status   text;
    v_row      public.shield_cod_collections%rowtype;
begin
    if v_actor is null then
        raise exception 'Authentication required' using errcode='insufficient_privilege';
    end if;
    begin v_is_admin := public.is_admin(); exception when others then v_is_admin := false; end;

    select * into v_order from public.orders where id = p_order_id;
    if not found then raise exception 'Order not found' using errcode='no_data_found'; end if;
    if lower(v_order.payment_method) <> 'cod' then
        raise exception 'Order % is not a COD order', v_order.order_number using errcode='check_violation';
    end if;

    select * into v_task from public.delivery_tasks where order_id = p_order_id;
    if not found then raise exception 'No delivery task for this order' using errcode='no_data_found'; end if;

    if not v_is_admin and v_task.rider_id is distinct from v_actor then
        raise exception 'Only the assigned rider can record a COD collection'
            using errcode='insufficient_privilege';
    end if;

    /* The expected amount comes from the order, never from the caller. This is the
     * whole point: the client may report what it took, never what was owed. */
    v_expected := v_order.total_paise;

    if p_collected_paise is null or p_collected_paise < 0 then
        raise exception 'Collected amount must be a non-negative integer'
            using errcode='check_violation';
    end if;

    v_status := case
        when p_collected_paise = v_expected then 'pending'
        when p_collected_paise < v_expected then 'shortfall'
        else 'overage'
    end;

    /* Idempotent: a retried delivery confirmation must not create a second row and
     * must not be able to quietly change a recorded amount. */
    select * into v_row from public.shield_cod_collections where order_id = p_order_id;
    if found then
        if v_row.collected_paise <> p_collected_paise then
            raise exception
                'COD collection already recorded as % paise for this order; contact support to amend',
                v_row.collected_paise using errcode='unique_violation';
        end if;
        return jsonb_build_object(
            'ok', true, 'deduplicated', true, 'status', v_row.status,
            'expected_paise', v_row.expected_paise,
            'collected_paise', v_row.collected_paise,
            'discrepancy_paise', v_row.discrepancy_paise);
    end if;

    insert into public.shield_cod_collections
        (order_id, task_id, rider_id, expected_paise, collected_paise,
         status, shortfall_reason, note)
    values (p_order_id, v_task.id, v_task.rider_id, v_expected, p_collected_paise,
            v_status, nullif(btrim(coalesce(p_shortfall_reason,'')),''),
            nullif(btrim(coalesce(p_note,'')),''))
    returning * into v_row;

    perform public.record_audit_log(
        v_actor, case when v_is_admin then 'admin' else 'rider' end,
        'shield.cod_collection_recorded', 'orders', p_order_id,
        null,
        jsonb_build_object('expected_paise', v_expected, 'collected_paise', p_collected_paise,
                           'discrepancy_paise', v_row.discrepancy_paise, 'status', v_status));

    return jsonb_build_object(
        'ok', true,
        'status', v_row.status,
        'expected_paise', v_row.expected_paise,
        'collected_paise', v_row.collected_paise,
        'discrepancy_paise', v_row.discrepancy_paise,
        'needs_reconciliation', v_row.discrepancy_paise <> 0);
end;
$$;

revoke all on function public.record_cod_collection(uuid, integer, text, text)
    from public, anon, authenticated;
grant execute on function public.record_cod_collection(uuid, integer, text, text)
    to authenticated;

-- ---------------------------------------------------------------------------
-- 3. resolve_cod_shortfall — admin decision on a discrepancy
-- ---------------------------------------------------------------------------
create or replace function public.resolve_cod_shortfall(
    p_order_id uuid,
    p_resolution text,          -- 'waived' | 'recovered'
    p_note     text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_row public.shield_cod_collections%rowtype;
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode='insufficient_privilege';
    end if;
    if p_resolution not in ('waived','recovered') then
        raise exception 'Resolution must be waived or recovered' using errcode='check_violation';
    end if;

    select * into v_row from public.shield_cod_collections where order_id = p_order_id for update;
    if not found then raise exception 'No COD collection for this order' using errcode='no_data_found'; end if;
    if v_row.status = 'reconciled' then
        return jsonb_build_object('ok', true, 'deduplicated', true, 'status', v_row.status);
    end if;

    update public.shield_cod_collections
       set status = case when p_resolution = 'waived' then 'waived' else 'reconciled' end,
           note = coalesce(nullif(btrim(coalesce(p_note,'')),''), note),
           reconciled_at = now(),
           reconciled_by = auth.uid()
     where order_id = p_order_id;

    perform public.record_audit_log(
        auth.uid(), 'admin', 'shield.cod_shortfall_resolved', 'orders', p_order_id,
        jsonb_build_object('status', v_row.status, 'discrepancy_paise', v_row.discrepancy_paise),
        jsonb_build_object('status', p_resolution, 'note', p_note));

    return jsonb_build_object('ok', true, 'status', p_resolution,
                              'discrepancy_paise', v_row.discrepancy_paise);
end;
$$;

revoke all on function public.resolve_cod_shortfall(uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.resolve_cod_shortfall(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reconciliation surface for the rider ledger and the Control Center
-- ---------------------------------------------------------------------------
create or replace view public.shield_cod_ledger
with (security_invoker = on) as
select
    c.order_id,
    o.order_number,
    o.customer_id,
    o.store_id,
    c.rider_id,
    c.expected_paise,
    c.collected_paise,
    c.discrepancy_paise,
    c.status,
    c.shortfall_reason,
    c.collected_at,
    c.reconciled_at,
    d.status            as deposit_status,
    d.id                as deposit_id,
    d.deposit_date
  from public.shield_cod_collections c
  join public.orders o on o.id = c.order_id
  left join lateral (
      select rd.id, rd.status, rd.deposit_date
        from public.rider_cod_deposits rd
       where c.order_id = any (rd.order_ids)
       order by rd.created_at desc
       limit 1
  ) d on true;

comment on view public.shield_cod_ledger is
  'Per-order COD cash: expected vs collected vs deposited. Cash is not revenue until status = reconciled or the deposit is verified.';

/*
 * `from public` is load-bearing. Postgres grants SELECT on a new view/table to
 * PUBLIC, and `grant … to authenticated` only ADDS — it never removes that
 * default. Revoking from anon/authenticated alone leaves anon able to read this
 * (proved against the live project: has_table_privilege('anon', …, 'SELECT')
 * returned true for three Shield views). Policy rule BND-11.
 */
revoke all on public.shield_cod_ledger from public, anon, authenticated;
grant select on public.shield_cod_ledger to authenticated;

create or replace view public.shield_rider_cash_position
with (security_invoker = on) as
select
    c.rider_id,
    count(*)                                             as cod_orders,
    sum(c.expected_paise)                                as expected_paise,
    sum(c.collected_paise)                               as collected_paise,
    sum(c.discrepancy_paise)                             as net_discrepancy_paise,
    count(*) filter (where c.status = 'shortfall')        as shortfall_orders,
    coalesce(sum(c.collected_paise) filter (where c.status in ('pending','shortfall','overage')), 0)
                                                         as cash_in_hand_paise
  from public.shield_cod_collections c
 group by c.rider_id;

comment on view public.shield_rider_cash_position is
  'Rider-wise cash position. cash_in_hand_paise is money the rider owes the office.';

/*
 * `from public` is load-bearing. Postgres grants SELECT on a new view/table to
 * PUBLIC, and `grant … to authenticated` only ADDS — it never removes that
 * default. Revoking from anon/authenticated alone leaves anon able to read this
 * (proved against the live project: has_table_privilege('anon', …, 'SELECT')
 * returned true for three Shield views). Policy rule BND-11.
 */
revoke all on public.shield_rider_cash_position from public, anon, authenticated;
grant select on public.shield_rider_cash_position to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Backfill: COD orders already delivered but never given a collection row
--
--    They were recorded under the old "collected in full" assumption. Marking them
--    'pending' is honest — the cash exists but was never reconciled per order —
--    and it gives the Control Center something to work with instead of a blind spot.
-- ---------------------------------------------------------------------------
insert into public.shield_cod_collections
    (order_id, task_id, rider_id, expected_paise, collected_paise, status, note, collected_at)
select o.id, dt.id, dt.rider_id, o.total_paise, o.total_paise, 'pending',
       'backfilled from a delivered COD order predating per-order collection tracking',
       coalesce(o.delivered_at, o.updated_at, now())
  from public.orders o
  join public.delivery_tasks dt on dt.order_id = o.id
 where lower(o.payment_method) = 'cod'
   and o.status = 'delivered'
   and dt.rider_id is not null
   and not exists (select 1 from public.shield_cod_collections c where c.order_id = o.id)
 on conflict (order_id) do nothing;
