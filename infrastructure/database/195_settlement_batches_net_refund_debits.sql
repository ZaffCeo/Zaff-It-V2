-- 195 — a settlement batch pays the credit minus the refund that cancelled it
--
-- `093_refund_execution_and_seller_reversal.sql` rebuilt `build_seller_settlements()`
-- so a batch nets pending `refund_debit` rows against pending `order_credit` rows:
--
--     WHERE entry_type IN ('order_credit', 'refund_debit')
--     ...
--     HAVING count(*) FILTER (WHERE entry_type = 'order_credit') > 0
--
-- `145_seller_payouts.sql` rewrote the same function to add the payout hold and the
-- open-return exclusion, and in doing so narrowed the WHERE clause back to
-- `entry_type = 'order_credit'`. The hold is right and stays. The narrowing is a
-- money bug: a seller whose delivered order is refunded keeps the credit, the
-- `refund_debit` is never applied to a payout, and it sits `pending` forever with
-- `settlement_id IS NULL` — the platform pays out money it has already given back
-- to the customer.
--
-- `refund_execution.sql` H-7b reports this as "expected 1 batch, got 0": order B's
-- credit (+1800) and debit (−1800) net to zero, so that batch is correctly refused;
-- the next credit should then pay out netted against that debit, and does not.
--
-- This restores the netting while keeping both of 145's rules:
--
--   * the hold (`payout_hold_hours`, default 72) still gates *credits* — money is
--     biddable only after the return window;
--   * a debit is applied whenever it exists. It is money that has already left the
--     platform; holding it out of the batch would only delay the correction, and a
--     debit that arrives before its credit is simply netted by a later run;
--   * an open return or dispute still keeps its credit out of a batch.
--
-- The batch is created only when the net is positive (093's guard, now `HAVING`),
-- and rows that go into it are linked, debits included — that is what stops the
-- same debit from being applied twice and what H-7b's "left out of the batch"
-- check counts.
--
-- ROLLBACK
--   CREATE OR REPLACE FUNCTION public.build_seller_settlements() ...  -- the version
--   at the end of 145_seller_payouts.sql (credits only, hold applied, no netting).

create or replace function public.build_seller_settlements()
returns JSONB
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_batches    INT := 0;
    v_row        RECORD;
    v_settlement UUID;
    v_hold_hours SMALLINT;
begin
    if auth.uid() is not null and not public.is_admin() then
        raise exception 'Admin access required';
    end if;

    select payout_hold_hours into v_hold_hours
      from public.ops_seller_fee_config where singleton = true;

    /* Anything the platform owes or has taken back, in one net figure per shop.
     * A credit waits for the hold and for its returns to close; a debit does not
     * wait for either — it is already settled with the customer. */
    for v_row in
        select sl.store_id,
               sl.merchant_id,
               count(*) filter (where sl.entry_type = 'order_credit') as order_count,
               sum(sl.gross_amount_paise) as gross,
               sum(sl.commission_paise)   as commission,
               sum(sl.net_amount_paise)   as net,
               min(sl.created_at) as period_start,
               max(sl.created_at) as period_end
          from public.settlement_ledger sl
         where sl.entry_type in ('order_credit', 'refund_debit')
           and sl.status = 'pending'
           and sl.settlement_id is null
           and (
                sl.entry_type = 'refund_debit'
             or (
                  sl.created_at <= now() - make_interval(hours => coalesce(v_hold_hours, 72))
                  and not exists (
                      select 1 from public.return_requests r
                       where r.order_id = sl.order_id
                         and r.status not in ('rejected', 'completed', 'refund_completed', 'closed')
                  )
                )
           )
         group by sl.store_id, sl.merchant_id
        having sum(sl.net_amount_paise) > 0
           and sum(sl.gross_amount_paise) > 0
    loop
        insert into public.seller_settlements (
            store_id, merchant_id, order_count, gross_paise, commission_paise,
            net_paise, period_start, period_end, status
        ) values (
            v_row.store_id, v_row.merchant_id, v_row.order_count, v_row.gross,
            v_row.commission, v_row.net, v_row.period_start, v_row.period_end, 'pending'
        )
        returning id into v_settlement;

        update public.settlement_ledger sl
           set settlement_id = v_settlement
         where sl.entry_type in ('order_credit', 'refund_debit')
           and sl.status = 'pending'
           and sl.settlement_id is null
           and sl.store_id = v_row.store_id
           and sl.merchant_id is not distinct from v_row.merchant_id
           and (
                sl.entry_type = 'refund_debit'
             or (
                  sl.created_at <= now() - make_interval(hours => coalesce(v_hold_hours, 72))
                  and not exists (
                      select 1 from public.return_requests r
                       where r.order_id = sl.order_id
                         and r.status not in ('rejected', 'completed', 'refund_completed', 'closed')
                  )
                )
           );

        v_batches := v_batches + 1;
    end loop;

    return jsonb_build_object('ok', true, 'batches_created', v_batches, 'hold_hours', v_hold_hours);
end;
$function$;

revoke all on function public.build_seller_settlements() from public, anon, authenticated;
grant execute on function public.build_seller_settlements() to service_role;

comment on function public.build_seller_settlements() is
    'Admin-only. One batch per shop from pending ledger rows: credits past the payout hold '
    'and clear of open returns, plus every refund debit, netted together and linked. '
    'Creates nothing unless the net is positive (195).';
