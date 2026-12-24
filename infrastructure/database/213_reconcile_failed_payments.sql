-- 213: reconciliation must look at locally-failed payments too.
--
-- Row 10 of the 2026-12-22 scan: `payments_needing_reconciliation` (143) only
-- listed created/authorized/captured-without-id payments. A payment the
-- 30-minute sweep or a failed first attempt had marked `failed` was never
-- checked again, so a captured attempt behind it was lost forever.
--
-- Failed rows join the work list for 24 hours (bounded, so abandoned attempts
-- cannot starve the queue), ordered after the never-settled rows. Orders that
-- already refunded are excluded; cancelled orders stay in for 24h so a late
-- capture can still be turned into a refund claim by razorpay-reconcile.

create or replace function public.payments_needing_reconciliation(p_limit integer default 25)
returns table (
    payment_id          uuid,
    order_id            uuid,
    razorpay_order_id   text,
    status              text,
    amount_paise        integer,
    currency            text,
    created_at          timestamptz,
    reason              text
)
language sql
stable
security definer
set search_path to 'public'
as $function$
    SELECT p.id,
           p.order_id,
           p.razorpay_order_id,
           p.status,
           p.amount_paise,
           p.currency,
           p.created_at,
           CASE
               WHEN p.status = 'captured' AND p.razorpay_payment_id IS NULL
                   THEN 'captured_without_id'
               WHEN p.status = 'authorized'
                   THEN 'authorized_hold'
               WHEN p.status = 'failed'
                   THEN 'failed_locally'
               ELSE 'stale_unpaid'
           END
      FROM public.payments p
      LEFT JOIN public.orders o ON o.id = p.order_id
     WHERE p.provider = 'razorpay'
       AND p.razorpay_order_id IS NOT NULL
       AND (
              (p.status = 'created'    AND p.created_at < now() - interval '10 minutes')
           OR (p.status = 'authorized')
           OR (p.status = 'captured'   AND p.razorpay_payment_id IS NULL)
           OR (p.status = 'failed'
               AND p.created_at >= now() - interval '24 hours'
               AND p.created_at <  now() - interval '10 minutes'
               AND (o.id IS NULL OR o.status NOT IN ('refunded', 'delivered')))
       )
     ORDER BY (case when p.status = 'failed' then 1 else 0 end), p.created_at
     LIMIT GREATEST(COALESCE(p_limit, 25), 1);
$function$;

revoke all on function public.payments_needing_reconciliation(integer)
    from public, anon, authenticated;
grant execute on function public.payments_needing_reconciliation(integer) to service_role;
