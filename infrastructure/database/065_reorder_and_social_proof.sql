-- 065: smart reorder reminders + privacy-safe neighbourhood social proof
--
-- Two read-only customer RPCs, both SECURITY DEFINER with a pinned
-- search_path and derived identity from auth.uid() (never client-supplied):
--
--   customer_reorder_reminders(limit)
--     Groups the caller's DELIVERED order items by product, derives a
--     purchase cadence (days between first and last order, divided by the
--     number of repeat gaps) and returns only products that are at or past
--     80% of their cadence. Every field comes from order history or the live
--     catalogue; nothing is invented.
--
--   product_social_proof(product_id)
--     Distinct buyers for a product in the last 24h. The count is withheld
--     until at least 3 people bought it, so a single order can never be
--     attributed to an individual. No PII is returned.

-- ---------------------------------------------------------------------------
-- Reorder reminders
-- ---------------------------------------------------------------------------
create or replace function public.customer_reorder_reminders(p_limit integer default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
    v_uid uuid := auth.uid();
    v_limit integer := least(greatest(coalesce(p_limit, 6), 1), 12);
    v_rows jsonb;
begin
    if v_uid is null then
        return '[]'::jsonb;
    end if;

    with delivered as (
        select
            oi.product_id,
            o.id as order_id,
            o.created_at,
            oi.qty,
            oi.unit_price_paise
        from public.order_items oi
        join public.orders o on o.id = oi.order_id
        where o.customer_id = v_uid
          and o.status = 'delivered'
    ),
    agg as (
        select
            product_id,
            count(distinct order_id) as times_ordered,
            min(created_at) as first_ordered_at,
            max(created_at) as last_ordered_at,
            (array_agg(qty order by created_at desc))[1] as last_qty,
            (array_agg(unit_price_paise order by created_at desc))[1] as last_price_paise
        from delivered
        group by product_id
        having count(distinct order_id) >= 2
    ),
    cadence as (
        select
            a.*,
            greatest(
                1,
                extract(epoch from (a.last_ordered_at - a.first_ordered_at))
                    / 86400.0
                    / greatest(a.times_ordered - 1, 1)
            ) as cadence_days,
            extract(epoch from (now() - a.last_ordered_at)) / 86400.0 as days_since
        from agg a
    )
    select jsonb_agg(row_json order by due_ratio desc)
    into v_rows
    from (
        select
            jsonb_build_object(
                'product_id', c.product_id,
                'name', p.name,
                'unit_label', p.unit_label,
                'image_url', p.image_url,
                'price_paise', coalesce(sp.selling_price_paise, c.last_price_paise),
                'mrp_paise', coalesce(sp.mrp_paise, c.last_price_paise),
                'store_id', sp.store_id,
                'store_name', sp.store_name,
                'store_product_id', sp.id,
                'qty', c.last_qty,
                'times_ordered', c.times_ordered,
                'days_since', round(c.days_since::numeric, 1),
                'cadence_days', round(c.cadence_days::numeric, 1)
            ) as row_json,
            (c.days_since / c.cadence_days) as due_ratio
        from cadence c
        join public.products p
            on p.id = c.product_id
           and p.is_active
        left join lateral (
            select sp2.id, sp2.store_id, sp2.selling_price_paise, sp2.mrp_paise, s2.name as store_name
            from public.store_products sp2
            join public.stores s2 on s2.id = sp2.store_id
            where sp2.product_id = c.product_id
              and sp2.is_available
              and s2.is_active
            order by sp2.selling_price_paise asc
            limit 1
        ) sp on true
        where c.days_since >= c.cadence_days * 0.8
          and sp.id is not null
        order by due_ratio desc
        limit v_limit
    ) due;

    return coalesce(v_rows, '[]'::jsonb);
end;
$$;

revoke all on function public.customer_reorder_reminders(integer) from public, anon;
grant execute on function public.customer_reorder_reminders(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Neighbourhood social proof (aggregate only, k-anonymity >= 3)
-- ---------------------------------------------------------------------------
create or replace function public.product_social_proof(p_product_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
    v_uid uuid := auth.uid();
    v_buyers integer := 0;
    v_units integer := 0;
begin
    if v_uid is null or p_product_id is null then
        return jsonb_build_object('enabled', false, 'buyers_24h', 0, 'units_24h', 0);
    end if;

    select
        count(distinct o.customer_id),
        coalesce(sum(oi.qty), 0)
    into v_buyers, v_units
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.product_id = p_product_id
      and o.status in ('placed', 'accepted', 'preparing', 'ready_for_pickup',
                       'rider_assigned', 'picked_up', 'out_for_delivery', 'delivered')
      and o.created_at >= now() - interval '24 hours';

    -- Below the k-anonymity threshold we return nothing at all.
    if v_buyers < 3 then
        return jsonb_build_object('enabled', false, 'buyers_24h', 0, 'units_24h', 0);
    end if;

    return jsonb_build_object(
        'enabled', true,
        'buyers_24h', v_buyers,
        'units_24h', v_units
    );
end;
$$;

revoke all on function public.product_social_proof(uuid) from public, anon;
grant execute on function public.product_social_proof(uuid) to authenticated;
