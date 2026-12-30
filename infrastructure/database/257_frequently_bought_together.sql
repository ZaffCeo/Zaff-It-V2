-- 257_frequently_bought_together.sql
-- PDP "Frequently bought together": what else rides in baskets with this SKU.
--
-- Co-occurrence over real orders: orders containing the anchor product (and
-- only real purchases — created/payment_pending/cancelled/rejected/refunded
-- excluded), ranked by how many of those orders also contain the candidate.
-- Aggregate counts only; no customer identity leaves the function, which is
-- why it can be SECURITY DEFINER and granted to anon like the other
-- catalogue reads (get_price_drops, 181).
--
-- Only buyable rows come back: active product, available store_product at an
-- active store, with stock to sell. One row per product (cheapest offer) —
-- the PDP rail keys by product, and a duplicate card for the same SKU at two
-- stores would read as two products.
--
-- Depends on nothing new. Guard: scripts/test-sql-fbt.mjs.

create or replace function public.get_frequently_bought_together(
  p_product_id uuid,
  p_limit integer default 6
)
returns table (
  product_id uuid,
  name text,
  unit_label text,
  image_url text,
  store_id uuid,
  store_name text,
  selling_price_paise integer,
  mrp_paise integer,
  co_orders integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with anchor_orders as (
    select distinct oi.order_id
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
     where oi.product_id = p_product_id
       and o.status not in ('created', 'payment_pending', 'cancelled', 'rejected', 'refunded')
  ),
  co as (
    select oi.product_id, count(distinct oi.order_id)::integer as co_orders
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
     where oi.order_id in (select order_id from anchor_orders)
       and oi.product_id <> p_product_id
       and o.status not in ('created', 'payment_pending', 'cancelled', 'rejected', 'refunded')
     group by oi.product_id
  ),
  ranked as (
    select distinct on (co.product_id)
           p.id as product_id, p.name, p.unit_label, p.image_url,
           sp.store_id, s.name as store_name,
           sp.selling_price_paise, sp.mrp_paise, co.co_orders
      from co
      join public.products p on p.id = co.product_id and p.is_active
      join public.store_products sp on sp.product_id = co.product_id and sp.is_available
      join public.stores s on s.id = sp.store_id and s.is_active
      join public.inventory inv on inv.store_product_id = sp.id and inv.available_to_sell > 0
     order by co.product_id, sp.selling_price_paise asc
  )
  select * from ranked
   order by co_orders desc, name
   limit greatest(1, least(coalesce(p_limit, 6), 20));
$$;

comment on function public.get_frequently_bought_together(uuid, integer) is
  'PDP rail: products most often in the same completed basket as p_product_id, buyable offers only, one row per product.';

revoke all on function public.get_frequently_bought_together(uuid, integer) from public, anon;
grant execute on function public.get_frequently_bought_together(uuid, integer) to anon, authenticated, service_role;
