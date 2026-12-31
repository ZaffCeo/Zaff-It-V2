-- 264 — one server-side page for the home feed: master + seller listings
--
-- THE BUG THIS FIXES
--
-- The `market` feed asked `get_store_catalogue` once per active seller store.
-- With 50 sellers that is 51 round trips before the first card renders, and each
-- page repeats the whole loop. The client merge also compared prices only inside
-- one window per store, so a product could switch shops between pages.
--
-- THE SHAPE
--
-- `get_home_catalogue` unions:
--
--   * the master catalogue (sold by the house store, with stock from
--     `stock_default`, same rows as 263 `get_master_catalogue`); and
--   * every active store that is not the house store and not a demo store, read
--     from `store_products`/`inventory` (same filter as `get_store_catalogue`).
--
-- Then it picks one offer per product, best first, before pagination:
--
--   in stock, then score = selling_price_paise + eta_max * 150
--   (the same ₹1.50/minute rule as the app's `beats`; reliability is 0 penalty
--   until a store carries a score), then cheaper, faster, lower store id.
--
-- One product is one row, carrying the winning store's real id and name, so the
-- card, cart and checkout all quote the store that actually fulfils it.
-- Rows are sorted produce-first (same rule as the app's `freshFirst`), then
-- in-stock, category, name, product id. Paging is one offset/limit over the
-- merged list.
--
-- SAFE TO RE-RUN: create or replace, grants repeated.
--
-- ROLLBACK
--   drop function if exists public.get_home_catalogue(uuid, text, integer, integer);

set timezone = 'UTC';

create or replace function public.get_home_catalogue(
  p_category_id uuid default null,
  p_search text default null,
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  product_id uuid,
  name text,
  brand text,
  image_url text,
  category_id uuid,
  category_name text,
  unit_label text,
  mrp_paise integer,
  selling_price_paise integer,
  available_to_sell integer,
  store_id uuid,
  store_name text,
  prep_time_minutes integer
)
language sql
stable
set search_path to 'public'
as $$
  with house as (
    select s.id, s.name, s.prep_time_minutes
    from public.stores s
    where s.is_house and s.is_active
    order by (s.slug = 'zaff-fresh-godown') desc, s.id
    limit 1
  ),
  offers as (
    -- the master catalogue: ZAFF-IT is seller of record via the house store
    select
      p.id                                as product_id,
      m.name                              as name,
      m.brand                             as brand,
      coalesce(m.image_url, p.image_url)  as image_url,
      c.id                                as category_id,
      c.name                              as category_name,
      m.unit_label                        as unit_label,
      m.mrp_paise                         as mrp_paise,
      m.selling_price_paise               as selling_price_paise,
      greatest(0, m.stock_default)::integer as available_to_sell,
      h.id                                as store_id,
      coalesce(h.name, 'ZAFF-IT')         as store_name,
      h.prep_time_minutes                 as prep_time_minutes,
      c.sort_order                        as sort_order
    from public.catalogue_master m
    join public.products p    on p.sku = m.sku
    join public.categories c  on c.slug = m.category_slug
    left join house h on true
    where m.is_active
      and p.is_active
      and c.is_active
      and (p_category_id is null or c.id = p_category_id)
      and (
        p_search is null
        or p_search = ''
        or m.name ilike '%' || p_search || '%'
        or m.brand ilike '%' || p_search || '%'
        or c.name ilike '%' || p_search || '%'
      )

    union all

    -- seller shelves: every active, non-house, non-demo store
    select
      p.id                                as product_id,
      p.name                              as name,
      p.brand                             as brand,
      p.image_url                         as image_url,
      c.id                                as category_id,
      c.name                              as category_name,
      p.unit_label                        as unit_label,
      sp.mrp_paise                        as mrp_paise,
      sp.selling_price_paise              as selling_price_paise,
      greatest(0, coalesce(inv.available_to_sell, 0))::integer as available_to_sell,
      s.id                                as store_id,
      s.name                              as store_name,
      s.prep_time_minutes                 as prep_time_minutes,
      c.sort_order                        as sort_order
    from public.store_products sp
    join public.products p    on p.id = sp.product_id
    join public.categories c  on c.id = p.category_id
    join public.stores s      on s.id = sp.store_id
    left join public.inventory inv on inv.store_product_id = sp.id
    where s.is_active
      and not s.is_house
      and not s.is_demo
      and sp.is_available
      and p.is_active
      and c.is_active
      and (p_category_id is null or c.id = p_category_id)
      and (
        p_search is null
        or p_search = ''
        or p.name ilike '%' || p_search || '%'
        or p.brand ilike '%' || p_search || '%'
        or c.name ilike '%' || p_search || '%'
      )
  ),
  ranked as (
    select
      o.*,
      case
        when o.prep_time_minutes is null or o.prep_time_minutes < 0 then 25
        else round(o.prep_time_minutes)::integer
      end as prep
    from offers o
  ),
  best as (
    select distinct on (r.product_id)
      r.product_id,
      r.name,
      r.brand,
      r.image_url,
      r.category_id,
      r.category_name,
      r.unit_label,
      r.mrp_paise,
      r.selling_price_paise,
      r.available_to_sell,
      r.store_id,
      r.store_name,
      r.prep_time_minutes,
      r.sort_order
    from ranked r
    order by
      r.product_id,
      (r.available_to_sell > 0) desc,
      (r.selling_price_paise + (r.prep + 20) * 150) asc,
      r.selling_price_paise asc,
      (r.prep + 20) asc,
      r.store_id nulls last
  )
  select
    b.product_id,
    b.name,
    b.brand,
    b.image_url,
    b.category_id,
    b.category_name,
    b.unit_label,
    b.mrp_paise,
    b.selling_price_paise,
    b.available_to_sell,
    b.store_id,
    b.store_name,
    b.prep_time_minutes
  from best b
  order by
    (b.category_name ~* '(fruit|veg|sabzi|sabji|फल|सब्ज़ी|सब्जी)') desc,
    (b.available_to_sell > 0) desc,
    b.sort_order nulls last,
    b.category_name asc,
    b.name asc,
    b.product_id asc
  limit greatest(1, least(100, coalesce(p_limit, 30)))
  offset greatest(0, coalesce(p_offset, 0))
$$;

comment on function public.get_home_catalogue(uuid, text, integer, integer) is
  'Home feed page: master catalogue (house store) plus active seller listings, one best offer per product, real store id/name.';

revoke all on function public.get_home_catalogue(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.get_home_catalogue(uuid, text, integer, integer)
  to anon, authenticated;
