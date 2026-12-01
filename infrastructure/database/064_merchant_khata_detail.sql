-- 064: merchant khata ledger detail (Wave 28 — Stitch gap #4, PR #84)
--
-- Dedicated Khata ledger surface for the merchant Khata tab:
--   - today's cash (COD) vs online (Razorpay) order breakdown
--   - last N days daily cash/online/order rows (oldest → newest)
--   - settlement_ledger history (newest first, capped)
--   - recent orders (aggregate-safe fields only: order_number, total,
--     payment_method, status, created_at — no customer PII)
--
-- Same trust model as merchant_khata_summary (015): SECURITY DEFINER, the
-- merchant row is derived from auth.uid() via merchants.owner_user_id.
-- Honest surfaces only — every number here comes from orders /
-- settlement_ledger; no derived or invented credit figures.

create or replace function public.merchant_khata_detail(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
    v_merchant_id uuid;
    v_days integer := least(greatest(coalesce(p_days, 7), 3), 14);
    v_today_orders integer;
    v_today_cash bigint;
    v_today_online bigint;
    v_today_commission bigint;
    v_pending bigint;
    v_settled bigint;
    v_lifetime_orders integer;
    v_days_out jsonb;
    v_settlements jsonb;
    v_recent_orders jsonb;
begin
    select m.id into v_merchant_id
    from public.merchants m
    where m.owner_user_id = auth.uid()
    order by m.created_at
    limit 1;

    if v_merchant_id is null then
        return jsonb_build_object('bound', false);
    end if;

    -- today: cash vs online split over the same status set as the summary RPC
    select count(*),
           coalesce(sum(case when o.payment_method = 'cod' then o.total_paise else 0 end), 0),
           coalesce(sum(case when o.payment_method = 'razorpay' then o.total_paise else 0 end), 0)
    into v_today_orders, v_today_cash, v_today_online
    from public.orders o
    where o.store_id in (select st.id from public.stores st where st.merchant_id = v_merchant_id)
      and o.status in (
            'delivered', 'out_for_delivery', 'picked_up',
            'rider_assigned', 'ready_for_pickup', 'preparing', 'accepted'
          )
      and o.created_at >= date_trunc('day', now());

    select coalesce(sum(sl.commission_paise), 0) into v_today_commission
    from public.settlement_ledger sl
    where sl.merchant_id = v_merchant_id
      and sl.created_at >= date_trunc('day', now());

    select coalesce(sum(case when sl.status = 'pending' then sl.net_amount_paise else 0 end), 0),
           coalesce(sum(case when sl.status = 'settled' then sl.net_amount_paise else 0 end), 0),
           (select count(*)
            from public.orders o2
            where o2.store_id in (select st2.id from public.stores st2 where st2.merchant_id = v_merchant_id))
    into v_pending, v_settled, v_lifetime_orders;

    -- daily cash/online rows for the last v_days days (oldest → newest)
    select coalesce(jsonb_agg(jsonb_build_object(
               'day', to_char(d.day, 'YYYY-MM-DD'),
               'label', to_char(d.day, 'DD Mon'),
               'orders', coalesce(day_stats.order_count, 0),
               'cash_paise', coalesce(day_stats.cash_paise, 0),
               'online_paise', coalesce(day_stats.online_paise, 0)
           ) order by d.day), '[]'::jsonb)
    into v_days_out
    from generate_series(
             date_trunc('day', now()) - make_interval(days => v_days - 1),
             date_trunc('day', now()),
             interval '1 day'
         ) as d(day)
    left join (
        select date_trunc('day', o.created_at) as day,
               count(*) as order_count,
               sum(case when o.payment_method = 'cod' then o.total_paise else 0 end) as cash_paise,
               sum(case when o.payment_method = 'razorpay' then o.total_paise else 0 end) as online_paise
        from public.orders o
        where o.store_id in (select st3.id from public.stores st3 where st3.merchant_id = v_merchant_id)
          and o.status in (
                'delivered', 'out_for_delivery', 'picked_up',
                'rider_assigned', 'ready_for_pickup', 'preparing', 'accepted'
              )
          and o.created_at >= date_trunc('day', now()) - make_interval(days => v_days - 1)
        group by date_trunc('day', o.created_at)
    ) day_stats on day_stats.day = d.day;

    select coalesce(jsonb_agg(jsonb_build_object(
               'id', sl.id,
               'entry_type', sl.entry_type,
               'gross_amount_paise', sl.gross_amount_paise,
               'commission_paise', sl.commission_paise,
               'net_amount_paise', sl.net_amount_paise,
               'status', sl.status,
               'payout_reference', sl.payout_reference,
               'settled_at', sl.settled_at,
               'created_at', sl.created_at
           ) order by sl.created_at desc), '[]'::jsonb)
    into v_settlements
    from (
        select *
        from public.settlement_ledger
        where merchant_id = v_merchant_id
        order by created_at desc
        limit 20
    ) sl;

    select coalesce(jsonb_agg(jsonb_build_object(
               'order_number', ro.order_number,
               'total_paise', ro.total_paise,
               'payment_method', ro.payment_method,
               'status', ro.status,
               'created_at', ro.created_at
           ) order by ro.created_at desc), '[]'::jsonb)
    into v_recent_orders
    from (
        select o.order_number, o.total_paise, o.payment_method, o.status, o.created_at
        from public.orders o
        where o.store_id in (select st4.id from public.stores st4 where st4.merchant_id = v_merchant_id)
        order by o.created_at desc
        limit 15
    ) ro;

    return jsonb_build_object(
        'bound', true,
        'today_orders', v_today_orders,
        'today_cash_paise', v_today_cash,
        'today_online_paise', v_today_online,
        'today_commission_paise', v_today_commission,
        'pending_paise', v_pending,
        'settled_paise', v_settled,
        'lifetime_orders', v_lifetime_orders,
        'days', v_days_out,
        'settlements', v_settlements,
        'recent_orders', v_recent_orders
    );
end;
$$;

revoke all on function public.merchant_khata_detail(integer) from public, anon;
grant execute on function public.merchant_khata_detail(integer) to authenticated;
