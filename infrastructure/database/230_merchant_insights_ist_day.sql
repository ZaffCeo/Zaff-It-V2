-- 230: "today" is the IST day in the merchant insights RPC (row 36).
--
-- get_merchant_daily_insights used date_trunc('day', now()) in the database
-- session timezone (UTC), so the business day started at 05:30 IST and the
-- first hours of the trading day were counted as yesterday — disagreeing
-- with the app, which now uses the IST boundary too (shared/time). Bodies
-- are otherwise the 010 version.

create or replace function public.get_merchant_daily_insights(
  p_store_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_today_orders integer;
  v_today_revenue_paise integer;
  v_avg_order_paise integer;
  v_top_today jsonb;
  v_top_7d jsonb;
  v_low_stock jsonb;
  v_unsold jsonb;
begin
  -- Access: admins or the merchant who owns this store.
  if not (is_admin() or is_merchant_owner_of_store(p_store_id)) then
    raise exception 'NOT_AUTHORIZED: not the owner of store %', p_store_id
      using errcode = '42501';
  end if;

  select
    count(*), coalesce(sum(total_paise), 0), coalesce(round(avg(total_paise)), 0)
  into v_today_orders, v_today_revenue_paise, v_avg_order_paise
  from public.orders
  where store_id = p_store_id
    and status not in ('cancelled', 'refunded')
    and placed_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata');

  -- Best sellers: today first; 7-day window keeps the widget useful on slow days.
  select coalesce(
    jsonb_agg(t order by t.qty desc),
    '[]'::jsonb
  ) into v_top_today
  from (
    select oi.product_name_snapshot as name, sum(oi.qty) as qty, sum(oi.line_total_paise) as revenue_paise
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.store_id = p_store_id
      and o.status not in ('cancelled', 'refunded')
      and o.placed_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
    group by oi.product_name_snapshot
    order by qty desc
    limit 5
  ) t;

  select coalesce(jsonb_agg(t order by t.qty desc), '[]'::jsonb) into v_top_7d
  from (
    select oi.product_name_snapshot as name, sum(oi.qty) as qty, sum(oi.line_total_paise) as revenue_paise
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.store_id = p_store_id
      and o.status not in ('cancelled', 'refunded')
      and o.placed_at >= now() - interval '7 days'
    group by oi.product_name_snapshot
    order by qty desc
    limit 5
  ) t;

  -- Low stock: running low, most urgent first.
  select coalesce(jsonb_agg(t order by t.available asc), '[]'::jsonb) into v_low_stock
  from (
    select p.name, sp.id as store_product_id, inv.available_to_sell as available
    from public.store_products sp
    join public.products p on p.id = sp.product_id
    join public.inventory inv on inv.store_product_id = sp.id
    where sp.store_id = p_store_id
      and sp.is_available
    order by inv.available_to_sell asc
    limit 20
  ) t
  where t.available <= 10;

  -- Unsold 7d: active catalogue items with zero sales this week.
  select coalesce(jsonb_agg(t order by t.name), '[]'::jsonb) into v_unsold
  from (
    select p.name, sp.id as store_product_id
    from public.store_products sp
    join public.products p on p.id = sp.product_id
    where sp.store_id = p_store_id
      and sp.is_available
      and not exists (
        select 1
        from public.order_items oi
        join public.orders o on o.id = oi.order_id
        where oi.store_product_id = sp.id
          and o.status not in ('cancelled', 'refunded')
          and o.placed_at >= now() - interval '7 days'
      )
    order by p.name
    limit 20
  ) t;

  return jsonb_build_object(
    'store_id', p_store_id,
    'generated_at', now(),
    'today_orders', v_today_orders,
    'today_revenue_paise', v_today_revenue_paise,
    'avg_order_paise', v_avg_order_paise,
    'top_products_today', v_top_today,
    'top_products_7d', v_top_7d,
    'low_stock', v_low_stock,
    'unsold_7d', v_unsold
  );
end;
$$;

revoke all on function public.get_merchant_daily_insights(uuid) from public, anon;
grant execute on function public.get_merchant_daily_insights(uuid) to authenticated;
