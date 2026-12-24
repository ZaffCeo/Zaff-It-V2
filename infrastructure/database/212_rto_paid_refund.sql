-- 212: a final RTO on a prepaid order is a refund, not just a cancellation.
--
-- Row 7 of the 2026-12-22 scan: `record_delivery_failure` (082) ended a paid
-- order by setting it straight to `cancelled`. The payment stayed `captured`,
-- spent coins were not returned, and `claim_order_refund` later refused because
-- the order was not `refund_pending`.
--
-- This trigger narrows itself to RTO cancellations (`rto:<reason>` written by
-- 082) so it cannot double-process the customer/merchant cancellation paths,
-- which already set refund_pending and return coins themselves. A captured
-- Razorpay payment moves to refund_pending and is claimed in the same
-- transaction; spent wallet coins are returned best-effort (a coin-pot refusal
-- must not undo the RTO record).

create or replace function public.trg_orders_rto_paid_refund()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_payment public.payments%rowtype;
    v_was_captured boolean := false;
begin
    if new.status is distinct from 'cancelled'
       or coalesce(new.cancellation_reason, '') not like 'rto:%' then
        return new;
    end if;

    select * into v_payment
      from public.payments
     where order_id = new.id
       and provider = 'razorpay'
       and status in ('authorized', 'captured')
     order by created_at desc
     limit 1
       for update;

    if found then
        v_was_captured := v_payment.status = 'captured';

        update public.payments
           set status = 'refund_pending', updated_at = now()
         where id = v_payment.id;

        update public.orders
           set status = 'refund_pending', updated_at = now()
         where id = new.id
           and status = 'cancelled';

        if v_was_captured then
            perform public.claim_order_refund(new.id);
        end if;
    end if;

    if new.wallet_coins_used > 0 then
        begin
            perform public.wallet_credit(
                new.customer_id,
                new.wallet_coins_used,
                'refund',
                'Order ' || new.order_number || ' cancelled refund',
                180,
                'order',
                new.id,
                true
            );
        exception when others then
            null;  -- the RTO and payment refund above must survive a coin-pot refusal
        end;
    end if;

    return new;
end;
$$;

drop trigger if exists trg_orders_rto_paid_refund on public.orders;
create trigger trg_orders_rto_paid_refund
    after update of status on public.orders
    for each row
    when (old.status is distinct from new.status)
    execute function public.trg_orders_rto_paid_refund();

revoke all on function public.trg_orders_rto_paid_refund() from public, anon, authenticated;
