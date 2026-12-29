-- 258 — the master catalogue is sold by the house store, with a real store id
--
-- THE BUG THIS FIXES
--
-- The home feed reads `get_master_catalogue()`, and its rows carry no store id,
-- so the app stamped every card with `MASTER_STORE.id`
-- (`00000000-0000-0000-0000-000000000001`). That id is not a row in `stores`:
--
--   * `cart-preview` and `checkout-create-order` look the store up first, so a
--     master-catalogue basket was refused with 404 NOT_FOUND ("Store not found");
--   * `get_recommended_products(store_id)` filters orders by `o.store_id`, so the
--     "Aapke liye" rail was always empty;
--   * only the 30 lines listed in the house store's `store_products` could be
--     bought at all; the rest of the catalogue was browse-only.
--
-- THE MODEL
--
-- The pilot sells from the master catalogue and ZAFF-IT is the seller of record.
-- The house shopfront (`stores.is_house`, slug `zaff-fresh-godown`) is that
-- seller. Its shelf is uncapped (`194_house_shelf_and_duplicate_produce.sql`),
-- so every active master SKU is listed there with stock from `stock_default`.
-- Once sellers are onboarded, the store-driven feed shows each seller's own
-- listings with that seller's real store id; nothing here treats any merchant
-- (ReSha included) differently — the house store is the only special row, and it
-- is the platform's own.
--
-- SAFE TO RE-RUN: guarded upserts; the function recreate drops and recreates the
-- same signature, then re-grants the same two roles.
--
-- ROLLBACK
--   drop trigger if exists trg_master_catalogue_house_shelf on public.catalogue_master;
--   drop function if exists public.sync_master_catalogue_house_shelf();
--   -- restore the 173 body of get_master_catalogue(uuid, text, integer, integer);
--   delete from public.inventory where store_product_id in (
--     select sp.id from public.store_products sp
--     join public.stores s on s.id = sp.store_id and s.is_house);
--   delete from public.store_products where store_id in (
--     select id from public.stores where is_house);

set timezone = 'UTC';

-- ── 1. the house store lists and stocks every active master SKU ─────────────

insert into public.store_products
  (store_id, product_id, mrp_paise, selling_price_paise, is_available)
select hs.id, p.id, m.mrp_paise, m.selling_price_paise, true
from public.catalogue_master m
join public.products p    on p.sku = m.sku
join public.categories c  on c.slug = m.category_slug
cross join lateral (
  select s.id
  from public.stores s
  where s.is_house and s.is_active
  order by (s.slug = 'zaff-fresh-godown') desc, s.id
  limit 1
) hs
where m.is_active
  and p.is_active
  and c.is_active
on conflict (store_id, product_id) do update
  set mrp_paise = greatest(public.store_products.mrp_paise, excluded.mrp_paise),
      selling_price_paise = excluded.selling_price_paise,
      is_available = true;

insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
select sp.id, sp.store_id, greatest(m.stock_default, 0), 0
from public.catalogue_master m
join public.products p    on p.sku = m.sku
join public.store_products sp on sp.product_id = p.id
where m.is_active
  and p.is_active
  and sp.store_id in (
    select s.id from public.stores s where s.is_house and s.is_active
  )
on conflict (store_product_id) do update
  set on_hand_qty = greatest(public.inventory.on_hand_qty, excluded.on_hand_qty),
      updated_at = now();

-- ── 2. the feed names the store that sells the row ──────────────────────────
--
-- `store_id` / `store_name` are null when no house store exists, so the app
-- falls back instead of losing the whole feed on a database without one.

drop function if exists public.get_master_catalogue(uuid, text, integer, integer);

create function public.get_master_catalogue(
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
  store_name text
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
    greatest(0, m.stock_default)::integer as available_to_sell,
    hs.id                         as store_id,
    hs.name                       as store_name
  from public.catalogue_master m
  join public.products p    on p.sku = m.sku
  join public.categories c  on c.slug = m.category_slug
  left join lateral (
    select s.id, s.name
    from public.stores s
    where s.is_house and s.is_active
    order by (s.slug = 'zaff-fresh-godown') desc, s.id
    limit 1
  ) hs on true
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
  'The catalogue ZAFF-IT sells itself, with the house store that fulfils it. Same shape as get_store_catalogue() plus store_id/store_name.';

revoke all on function public.get_master_catalogue(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.get_master_catalogue(uuid, text, integer, integer)
  to anon, authenticated;

-- ── 3. keep the house shelf in step with the master row ─────────────────────
--
-- Editing a price or stock_default in `catalogue_master` would otherwise leave
-- the house listing on its old price, and checkout would quote one number while
-- the card showed another. Price edits sync; stock only ever rises, so a sale
-- that lowered `on_hand_qty` is not undone by an unrelated edit.

create or replace function public.sync_master_catalogue_house_shelf()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_product uuid;
begin
  select s.id into v_store
  from public.stores s
  where s.is_house and s.is_active
  order by (s.slug = 'zaff-fresh-godown') desc, s.id
  limit 1;
  if v_store is null then
    return NEW;
  end if;

  select p.id into v_product from public.products p where p.sku = NEW.sku;
  if v_product is null then
    return NEW;
  end if;

  insert into public.store_products
    (store_id, product_id, mrp_paise, selling_price_paise, is_available)
  values (v_store, v_product, NEW.mrp_paise, NEW.selling_price_paise, NEW.is_active)
  on conflict (store_id, product_id) do update
    set mrp_paise = greatest(public.store_products.mrp_paise, excluded.mrp_paise),
        selling_price_paise = excluded.selling_price_paise,
        is_available = excluded.is_available;

  insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
  select sp.id, sp.store_id, greatest(NEW.stock_default, 0), 0
  from public.store_products sp
  where sp.store_id = v_store and sp.product_id = v_product
  on conflict (store_product_id) do update
    set on_hand_qty = greatest(public.inventory.on_hand_qty, excluded.on_hand_qty),
        updated_at = now();

  return NEW;
end;
$$;

comment on function public.sync_master_catalogue_house_shelf() is
  'Trigger: mirror a catalogue_master price/stock/active edit into the house store listing and inventory.';

revoke all on function public.sync_master_catalogue_house_shelf()
  from public, anon, authenticated;

drop trigger if exists trg_master_catalogue_house_shelf on public.catalogue_master;
create trigger trg_master_catalogue_house_shelf
  after insert or update of mrp_paise, selling_price_paise, stock_default, is_active
  on public.catalogue_master
  for each row execute function public.sync_master_catalogue_house_shelf();
