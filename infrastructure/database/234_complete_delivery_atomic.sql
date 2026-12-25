-- 234: delivery completion is ONE transaction (H-5, 2026-12-22 scan follow-up).
--
-- The OTP was verified — and CONSUMED — by verify_delivery_otp as its own
-- transaction, after which order-lifecycle recorded the COD collection,
-- flipped the task and flipped the order as separate statements. Any failure
-- in between (lock timeout, RLS change, a raised trigger) left the OTP burned
-- and the order undeliverable without support, possibly with COD cash already
-- recorded against a still-undelivered order.
--
-- complete_delivery performs the whole handover in one transaction, called
-- as the rider (auth.uid() gates the OTP check and the COD record):
--   1. verify + consume the OTP (verify_delivery_otp, unchanged semantics:
--      a WRONG code returns a verdict and COMMITs the attempt increment;
--      a RIGHT code consumes — but the consume now lives or dies with the
--      rest of the transaction below);
--   2. fast-forward rider_assigned/picked_up through the pickup states the
--      one-tap handover screen skips;
--   3. record the COD collection (record_cod_collection, unchanged);
--   4. mark the COD payment captured (amount corrected on discrepancy);
--   5. flip task and order to delivered (settlement triggers fire here).
-- Any RAISE after step 1 rolls the consumption back with everything else:
-- the rider retries with the same code. Notifications, coin awards and the
-- audit row stay in the edge function — they are outside the money handover
-- and already failure-isolated there.
--
-- apply with: psql "$DATABASE_URL" -f 234_complete_delivery_atomic.sql

create or replace function public.complete_delivery(
    p_order_id          uuid,
    p_otp               text,
    p_collected_paise   integer default null,
    p_shortfall_reason  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = 'public', 'auth'
as $$
declare
    v_actor      uuid := auth.uid();
    v_order      public.orders%rowtype;
    v_task       public.delivery_tasks%rowtype;
    v_verdict    jsonb;
    v_collection jsonb;
    v_discrepancy integer := 0;
begin
    if v_actor is null then
        raise exception 'Authentication required' using errcode = 'insufficient_privilege';
    end if;

    select * into v_order from public.orders where id = p_order_id for update;
    if not found then
        raise exception 'Order not found' using errcode = 'no_data_found';
    end if;

    select * into v_task from public.delivery_tasks where order_id = p_order_id for update;
    if not found then
        return jsonb_build_object('ok', false, 'code', 'NO_TASK',
                                  'message', 'No delivery task for this order');
    end if;

    /* One-tap handover: only these states can complete. Checked BEFORE the
       OTP so an invalid state never burns an attempt. */
    if v_order.status not in ('rider_assigned', 'picked_up', 'out_for_delivery') then
        return jsonb_build_object('ok', false, 'code', 'INVALID_STATE',
            'message', 'Order in status ' || v_order.status || ' cannot be delivered');
    end if;

    /* OTP verify + consume (085/222). A wrong code returns a verdict here and
       the attempt increment commits with this transaction's normal return;
       a right code consumes — rolled back automatically if anything below
       raises. The assigned-rider gate inside verify_delivery_otp also covers
       the actor check for the whole handover. */
    v_verdict := public.verify_delivery_otp(p_order_id, p_otp);
    if coalesce((v_verdict ->> 'ok')::boolean, false) is false then
        return v_verdict;
    end if;

    /* Fast-forward the skipped pickup states (the edge function did these as
       separate updates; here they are part of the same transaction). */
    if v_order.status <> 'out_for_delivery' then
        update public.delivery_tasks
           set status = 'arrived_customer',
               picked_up_at = case
                   when v_order.status in ('rider_assigned', 'picked_up')
                   then coalesce(picked_up_at, now())
                   else picked_up_at
               end
         where id = v_task.id;
        update public.orders
           set status = 'out_for_delivery'
         where id = v_order.id;
    end if;

    /* COD: record what was actually collected. A shortfall is recorded, not
       refused (the delivery still completes); a SECOND, different recording
       raises unique_violation and rolls the whole handover back — OTP
       included — so the rider retries against the recorded amount. */
    if lower(v_order.payment_method) = 'cod' then
        if p_collected_paise is null then
            raise exception 'Confirm the cash amount collected before marking delivered'
                using errcode = 'check_violation';
        end if;

        v_collection := public.record_cod_collection(
            p_order_id, p_collected_paise, p_shortfall_reason, null);
        v_discrepancy := coalesce((v_collection ->> 'discrepancy_paise')::integer, 0);

        update public.payments
           set status = 'captured',
               verified_at = now(),
               amount_paise = case
                   when v_discrepancy <> 0 then p_collected_paise
                   else amount_paise
               end
         where order_id = v_order.id and provider = 'cod';
    end if;

    update public.delivery_tasks
       set status = 'delivered', delivered_at = now()
     where id = v_task.id;

    update public.orders
       set status = 'delivered', delivered_at = now()
     where id = v_order.id;

    return jsonb_build_object(
        'ok', true,
        'code', 'OK',
        'status', 'delivered',
        'discrepancy_paise', v_discrepancy,
        'collected_paise', p_collected_paise);
end;
$$;

comment on function public.complete_delivery(uuid, text, integer, text) is
    'H-5: atomic handover — OTP verify/consume, pickup fast-forward, COD record, payment capture and delivered flips in one transaction. A failure after the OTP check rolls the consumption back; a wrong-code verdict commits only the attempt increment.';

revoke all on function public.complete_delivery(uuid, text, integer, text) from public, anon;
grant execute on function public.complete_delivery(uuid, text, integer, text) to authenticated;
