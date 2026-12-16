-- 173 — the master catalogue becomes what the customer actually browses.
--
-- Until now the home feed was store-driven: `get_store_catalogue` for each open
-- shop, merged. That is right once sellers are listing their own shelves, and it
-- is wrong right now, because there are no seller shelves — ZAFF-IT is the seller
-- of record for the pilot, and the whole catalogue is ours.
--
-- A store-driven feed also hits a ceiling that has nothing to do with the
-- catalogue: every shop is capped at 30 SKUs on the free tier, so three shops
-- hold 90 listings however many hundred SKUs we have written. Round 57 filled
-- those 90 with drinks and grocery and had to stop.
--
-- `get_master_catalogue` reads the catalogue itself. Same column list as
-- `get_store_catalogue` so the app maps it with the same function, and the same
-- paging contract so the feed's "load more" keeps working.
--
-- price and stock: from `catalogue_master`. `stock_default` is the pooled stock
-- we hold as the seller — not a shop's count — and it is the honest number to
-- show while the pilot runs from one pool.
--
-- When sellers do start listing, this function does not go away: it becomes the
-- "pick from the master catalogue" surface, so every seller's card shows the
-- same photograph for the same SKU, which is the reason it exists.

create or replace function public.get_master_catalogue(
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
  available_to_sell integer
)
language sql
stable
set search_path to 'public'
as $$
  select
    p.id                          as product_id,
    m.name                        as name,
    m.brand                       as brand,
    coalesce(m.image_url, p.image_url) as image_url,
    c.id                          as category_id,
    c.name                        as category_name,
    m.unit_label                  as unit_label,
    m.mrp_paise                   as mrp_paise,
    m.selling_price_paise         as selling_price_paise,
    greatest(0, m.stock_default)::integer as available_to_sell
  from public.catalogue_master m
  join public.products p    on p.sku = m.sku
  join public.categories c  on c.slug = m.category_slug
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
  order by
    (m.stock_default > 0) desc,
    c.sort_order nulls last,
    m.name asc,
    m.sku asc
  limit greatest(1, least(100, coalesce(p_limit, 30)))
  offset greatest(0, coalesce(p_offset, 0))
$$;

comment on function public.get_master_catalogue(uuid, text, integer, integer) is
  'The catalogue ZAFF-IT sells itself, independent of any store listing. Same shape as get_store_catalogue().';

revoke all on function public.get_master_catalogue(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.get_master_catalogue(uuid, text, integer, integer)
  to anon, authenticated;

create index if not exists catalogue_master_active_name_idx
  on public.catalogue_master (is_active, name);
