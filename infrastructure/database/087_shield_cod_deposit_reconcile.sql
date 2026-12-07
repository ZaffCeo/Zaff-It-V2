-- ============================================================================
-- 087_shield_cod_deposit_reconcile.sql
-- ZAFF SHIELD · S2 close-out — reconcile rider deposits against the COD ledger
-- ============================================================================
--
-- ── THE BUG THIS FIXES ──────────────────────────────────────────────────────
-- `submit_cod_deposit` (032, re-issued in 044/045) demanded an amount that exactly
-- equalled the SUM OF ORDER TOTALS for the orders being deposited:
--
--     IF p_amount_paise IS NULL OR p_amount_paise <> v_sum THEN
--         RAISE EXCEPTION 'Amount mismatch: COD total is %, got %', v_sum, ...
--
-- That rule was survivable only while shortfalls were impossible. Migration 083
-- made them *recordable* — a rider who collects ₹800 on an ₹850 order keeps the
-- delivery and books a ₹50 discrepancy. From that moment the old rule turned the
-- honest path into a dead end: the rider owes ₹800 (all they hold), the deposit
-- function insists on ₹850, and the only way to clear the ledger is to overstate
-- what was collected. A reconciliation system whose only exit is a lie is worse
-- than no reconciliation system.
--
-- ── WHAT CHANGES ────────────────────────────────────────────────────────────
-- The expected deposit is now `sum(shield_cod_collections.collected_paise)` — the
-- cash the rider actually took, per the ledger. The order totals remain the
-- *obligation* the customer was billed; the ledger is what the rider is holding.
-- The two are not the same number, and pretending otherwise is precisely how cash
-- goes missing without anybody noticing.
--
-- Consequences, all deliberate:
--   · A rider deposits what they hold. A shortfall does not block deposit.
--   · The shortfall stays open in the ledger (`status='shortfall'`) until an admin
--     waives it or recovers it via `resolve_cod_shortfall` (083).
--   · A collection with no ledger row (delivered before 083, or a non-Shield
--     client) still falls back to `orders.total_paise`, so old orders and
--     un-migrated paths keep working. The fallback is explicit, not accidental.
--   · Deposits mark the ledger `pending → reconciled` ONLY when the deposit is
--     verified; `submit` leaves the ledger alone. Cash is not revenue until the
--     office has counted it.
--
-- ── COMPATIBILITY ───────────────────────────────────────────────────────────
-- Same signature `(uuid[], integer)`, so the existing rider app and the existing
-- grants keep working. Nothing is dropped. Rollback = restore the 045 body.
-- ============================================================================

begin;

-- ── 1. Record which ledger rows a deposit settles ───────────────────────────
-- Without this link the ledger cannot tell a deposited collection from one the
-- rider is still carrying. It is an array (not a join table) because a deposit
-- already carries `order_ids` in the same shape; a second table would duplicate it.
alter table public.rider_cod_deposits
    add column if not exists ledger_reconciled boolean not null default false;

comment on column public.rider_cod_deposits.ledger_reconciled is
    'True once verify_cod_deposit has moved the matching shield_cod_collections rows to reconciled.';

-- ── 2. submit_cod_deposit: expected = ledger collected, not order total ─────
create or replace function public.submit_cod_deposit(
    p_order_ids    uuid[],
    p_amount_paise integer
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_rider          uuid := auth.uid();
    v_n              integer;
    v_order_sum      integer;
    v_expected_paise integer;
    v_ledger_rows    integer;
    v_open_shortfall integer;
    v_id             uuid;
begin
    if v_rider is null then
        raise exception 'Authentication required' using errcode='insufficient_privilege';
    end if;
    if p_order_ids is null or array_length(p_order_ids, 1) = 0 then
        raise exception 'At least one COD order required';
    end if;
    if not exists (
        select 1 from public.user_roles ur
         where ur.user_id = v_rider and ur.role = 'rider' and ur.is_active
    ) then
        raise exception 'Rider access required' using errcode='insufficient_privilege';
    end if;

    -- Serialize this rider's submissions so the overlap check and the insert are
    -- atomic under concurrent requests (carried over from 044).
    perform pg_advisory_xact_lock(hashtextextended('cod-deposit:' || v_rider::text, 0));

    if (select count(distinct x) from unnest(p_order_ids) as x) <> array_length(p_order_ids, 1) then
        raise exception 'Duplicate order ids in deposit request';
    end if;

    -- The orders must genuinely be this rider's completed COD deliveries.
    select count(*), coalesce(sum(o.total_paise), 0)
      into v_n, v_order_sum
      from unnest(p_order_ids) as oid
      join public.orders o on o.id = oid
     where lower(o.payment_method) = 'cod'
       and o.status = 'delivered'
       and exists (
           select 1 from public.delivery_tasks dt
            where dt.order_id = o.id and dt.rider_id = v_rider and dt.status = 'delivered'
       );

    if v_n <> array_length(p_order_ids, 1) then
        raise exception 'Some orders are not valid COD deliveries of yours';
    end if;

    /*
     * The authoritative amount is the ledger: what was actually handed over at the
     * door. `coalesce(collected, order total)` per order keeps pre-Shield and
     * non-Shield deliveries (no ledger row) reconcilable at their billed total.
     */
    select count(*), coalesce(sum(coalesce(c.collected_paise, o.total_paise)), 0)
      into v_ledger_rows, v_expected_paise
      from unnest(p_order_ids) as oid
      join public.orders o on o.id = oid
      left join public.shield_cod_collections c on c.order_id = o.id;

    if p_amount_paise is null or p_amount_paise <> v_expected_paise then
        raise exception
            'Amount mismatch: expected % (cash recorded as collected), got %',
            v_expected_paise, p_amount_paise
            using hint = 'Deposit the amount actually collected. A shortfall is recorded against the order, not against your deposit.';
    end if;

    -- A shortfall does not block the deposit, but the rider should KNOW it is open.
    select coalesce(sum(o.total_paise - c.collected_paise), 0)
      into v_open_shortfall
      from unnest(p_order_ids) as oid
      join public.shield_cod_collections c on c.order_id = oid
      join public.orders o on o.id = c.order_id
     where c.collected_paise < o.total_paise
       and c.status in ('pending', 'shortfall');

    if exists (
        select 1
          from public.rider_cod_deposits d
         where d.rider_id = v_rider
           and d.status in ('pending', 'verified')
           and exists (
               select 1 from unnest(p_order_ids) as oid2
                where oid2 = any (d.order_ids)
           )
    ) then
        raise exception 'One or more orders already deposited';
    end if;

    insert into public.rider_cod_deposits (rider_id, amount_paise, order_ids)
    values (v_rider, p_amount_paise, p_order_ids)
    returning id into v_id;

    perform public.record_audit_log(
        v_rider, 'rider', 'cod_deposit_submitted', 'rider_cod_deposits', v_id,
        null,
        jsonb_build_object(
            'amount_paise', p_amount_paise,
            'orders', v_n,
            'order_total_paise', v_order_sum,
            'ledger_expected_paise', v_expected_paise,
            'open_shortfall_paise', v_open_shortfall
        )
    );

    return jsonb_build_object(
        'ok', true,
        'deposit_id', v_id,
        'amount_paise', p_amount_paise,
        'orders', v_n,
        'order_total_paise', v_order_sum,
        /* Non-zero means money the office is owed but has not received. Surfaced
         * to the rider instead of hiding inside the ledger. */
        'open_shortfall_paise', v_open_shortfall
    );
end;
$function$;

revoke all on function public.submit_cod_deposit(uuid[], integer) from public, anon;
grant execute on function public.submit_cod_deposit(uuid[], integer) to authenticated;

-- ── 3. verify_cod_deposit: the only place cash becomes revenue ──────────────
create or replace function public.verify_cod_deposit(
    p_deposit_id uuid,
    p_approve    boolean default true,
    p_note       text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_dep       public.rider_cod_deposits%rowtype;
    v_reconciled integer := 0;
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode='insufficient_privilege';
    end if;

    select * into v_dep from public.rider_cod_deposits where id = p_deposit_id for update;
    if not found then
        raise exception 'Deposit not found';
    end if;
    if v_dep.status <> 'pending' then
        raise exception 'Deposit is already %', v_dep.status;
    end if;

    if not p_approve then
        update public.rider_cod_deposits
           set status = 'rejected', verified_at = now(), verified_by = auth.uid()
         where id = p_deposit_id;
        return jsonb_build_object('ok', true, 'status', 'rejected');
    end if;

    update public.rider_cod_deposits
       set status = 'verified', verified_at = now(), verified_by = auth.uid(),
           ledger_reconciled = true
     where id = p_deposit_id;

    /*
     * A verified deposit closes every collection where the cash and the ledger
     * already agree — `pending` (exact) and `overage` (collected more; the rider
     * handed over the larger amount).
     *
     * A `shortfall` deliberately stays OPEN. The cash is missing, and only an admin
     * can waive or recover it via resolve_cod_shortfall (083). Closing it on
     * deposit would launder the discrepancy into a clean ledger line, which is the
     * exact failure this ledger exists to prevent.
     */
    with closed as (
        update public.shield_cod_collections c
           set status = 'reconciled',
               reconciled_at = now(),
               reconciled_by = auth.uid()
         where c.order_id = any (v_dep.order_ids)
           and c.status in ('pending', 'overage')
        returning c.order_id
    )
    select count(*) into v_reconciled from closed;

    perform public.record_audit_log(
        auth.uid(), 'admin', 'cod_deposit_verified', 'rider_cod_deposits', p_deposit_id,
        jsonb_build_object('status', 'pending'),
        jsonb_build_object(
            'status', 'verified',
            'amount_paise', v_dep.amount_paise,
            'rider_id', v_dep.rider_id,
            'ledger_rows_reconciled', v_reconciled,
            'note', p_note
        )
    );

    return jsonb_build_object(
        'ok', true,
        'status', 'verified',
        'amount_paise', v_dep.amount_paise,
        'ledger_rows_reconciled', v_reconciled
    );
end;
$function$;

revoke all on function public.verify_cod_deposit(uuid, boolean, text) from public, anon;
grant execute on function public.verify_cod_deposit(uuid, boolean, text) to authenticated;

-- ── 4. Rider-facing position: what am I still carrying? ─────────────────────
create or replace function public.my_cash_position()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_rider  uuid := auth.uid();
    v_held   integer;
    v_short  integer;
    v_count  integer;
begin
    if v_rider is null then
        raise exception 'Authentication required' using errcode='insufficient_privilege';
    end if;

    select coalesce(sum(c.collected_paise), 0),
           coalesce(sum(greatest(o.total_paise - c.collected_paise, 0)), 0),
           count(*)
      into v_held, v_short, v_count
      from public.shield_cod_collections c
      join public.orders o on o.id = c.order_id
     where c.rider_id = v_rider
       and c.status in ('pending', 'shortfall');

    return jsonb_build_object(
        'cash_in_hand_paise',   v_held,
        'open_shortfall_paise', v_short,
        'undeposited_orders',   v_count,
        /* Plain-language nudge; riders asked for this in the field. */
        'message', case
            when v_count = 0 then 'No cash to deposit.'
            when v_short > 0 then format('Deposit %s across %s order(s). %s shortfall is under review.',
                                         v_held, v_count, v_short)
            else format('Deposit %s across %s order(s).', v_held, v_count)
        end
    );
end;
$function$;

revoke all on function public.my_cash_position() from public, anon;
grant execute on function public.my_cash_position() to authenticated;

-- ── 5. Backfill: deposits verified before this migration ────────────────────
-- `verify_cod_deposit` did not touch the ledger before 087, so any deposit already
-- marked verified leaves its collections stranded in 'pending'. Close the ones whose
-- amounts agree, exactly as a fresh verification would.
with settled as (
    update public.shield_cod_collections c
       set status = 'reconciled',
           reconciled_at = coalesce(d.verified_at, now()),
           reconciled_by = d.verified_by
      from public.rider_cod_deposits d
     where c.order_id = any (d.order_ids)
       and d.status = 'verified'
       and not d.ledger_reconciled
       and c.status in ('pending', 'overage')
    returning c.order_id
)
update public.rider_cod_deposits d
   set ledger_reconciled = true
 where d.status = 'verified'
   and not d.ledger_reconciled;

commit;
