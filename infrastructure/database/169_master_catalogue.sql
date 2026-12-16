-- 169 — the master catalogue, and the one function that dresses a store from it.
--
-- THE PROBLEM THIS SOLVES
--
-- The catalogue had grown three ways at once: a seed migration, a godown
-- migration, a "refreshments" migration, and a pile of manual rows. Which of
-- them was authoritative was decided by which one ran last, and "is every
-- category stocked?" was a question nobody could answer without a join across
-- four tables — so in practice it was answered by opening the app and looking
-- at the empty shelves.
--
-- This migration makes the catalogue a *table you can read* and stock a
-- *function you can call*:
--
--   catalogue_master   one row per sellable SKU: category, pack, price,
--                      default stock, and the picture to use.
--   apply_master_catalogue(store, categories)  upserts that row into
--                      products + store_products + inventory for a store.
--
-- Both are idempotent. Running the function twice changes nothing; running it
-- after editing a row applies the edit. That is the whole contract, and it is
-- what makes "update stock in every category" a sentence with a definition
-- instead of a chore.

create table if not exists public.catalogue_master (
  sku text primary key,
  name text not null,
  category_slug text not null,
  brand text,
  unit_label text not null,
  mrp_paise integer not null check (mrp_paise > 0),
  selling_price_paise integer not null check (selling_price_paise > 0),
  is_veg boolean not null default true,
  image_url text,
  /** Where the app gets the picture: the bundled cutout library, the seller's
   *  photo, or nothing (a category plate). Defaulted from `image_status`. */
  art_source text not null default 'photo' check (art_source in ('cutout', 'photo', 'none')),
  stock_default integer not null default 24 check (stock_default >= 0),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.catalogue_master is
  'One row per sellable SKU. Edited here, pushed to products/store_products/inventory by apply_master_catalogue().';

alter table public.catalogue_master enable row level security;

drop policy if exists catalogue_master_read on public.catalogue_master;
create policy catalogue_master_read on public.catalogue_master
  for select using (true);

revoke all on public.catalogue_master from anon, authenticated;
grant select on public.catalogue_master to anon, authenticated;

-- ── seed from what is actually in the catalogue today ────────────────────────
insert into public.catalogue_master
  (sku, name, category_slug, brand, unit_label, mrp_paise, selling_price_paise,
   is_veg, image_url, art_source, stock_default, is_active)
select
  p.sku,
  p.name,
  c.slug,
  p.brand,
  p.unit_label,
  coalesce(max(sp.mrp_paise), 100)::int,
  coalesce(max(sp.selling_price_paise), 100)::int,
  p.is_veg,
  p.image_url,
  case when p.image_url is null then 'cutout' else 'photo' end,
  greatest(coalesce(sum(i.available_to_sell), 0)::int, 12),
  p.is_active
from public.products p
join public.categories c on c.id = p.category_id
left join public.store_products sp on sp.product_id = p.id
left join public.inventory i on i.store_product_id = sp.id
group by p.sku, p.name, c.slug, p.brand, p.unit_label, p.is_veg, p.image_url, p.is_active
on conflict (sku) do nothing;

-- ── the push ────────────────────────────────────────────────────────────────
create or replace function public.apply_master_catalogue(
  p_store_id uuid,
  p_category_slugs text[] default null
)
returns table (products_touched integer, stock_units integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_products integer := 0;
  v_units integer := 0;
begin
  if not exists (select 1 from public.stores where id = p_store_id) then
    raise exception 'unknown store %', p_store_id;
  end if;

  with rows as (
    select m.*
    from public.catalogue_master m
    join public.categories c on c.slug = m.category_slug
    where m.is_active
      and (p_category_slugs is null or m.category_slug = any (p_category_slugs))
  ),
  upsert_products as (
    insert into public.products
      (category_id, sku, name, slug, brand, unit_label, image_url, is_veg, is_active)
    select c.id, r.sku, r.name,
           -- slug is unique; the SKU already is, so derive it once and keep it.
           lower(regexp_replace(r.sku, '[^a-z0-9]+', '-', 'gi')),
           r.brand, r.unit_label, r.image_url, r.is_veg, true
    from rows r
    join public.categories c on c.slug = r.category_slug
    on conflict (sku) do update
      set name = excluded.name,
          unit_label = excluded.unit_label,
          image_url = coalesce(excluded.image_url, public.products.image_url),
          is_veg = excluded.is_veg,
          is_active = true
    returning id, sku
  ),
  upsert_offers as (
    insert into public.store_products
      (store_id, product_id, mrp_paise, selling_price_paise, is_available)
    select p_store_id, up.id, r.mrp_paise, r.selling_price_paise, true
    from rows r
    join upsert_products up on up.sku = r.sku
    on conflict (store_id, product_id) do update
      set mrp_paise = excluded.mrp_paise,
          selling_price_paise = excluded.selling_price_paise,
          is_available = true
    returning id, product_id
  )
  insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
  select uo.id, p_store_id, r.stock_default, 0
  from rows r
  join upsert_products up on up.sku = r.sku
  join upsert_offers uo on uo.product_id = up.id
  on conflict (store_product_id) do update
    set on_hand_qty = excluded.on_hand_qty,
        reserved_qty = 0,
        updated_at = now();

  select count(*), coalesce(sum(m.stock_default), 0)
    into v_products, v_units
  from public.catalogue_master m
  join public.categories c on c.slug = m.category_slug
  where m.is_active
    and (p_category_slugs is null or m.category_slug = any (p_category_slugs));

  return query select v_products, v_units;
end;
$$;

comment on function public.apply_master_catalogue(uuid, text[]) is
  'Upsert the master catalogue into one store. Idempotent: running twice changes nothing.';

revoke all on function public.apply_master_catalogue(uuid, text[]) from public, anon, authenticated;

-- ── stock every line the catalogue already has ────────────────────────────────
--
-- WHY THIS IS AN UPDATE AND NOT A FAN-OUT
--
-- The obvious move is "give every store the whole catalogue". The database
-- refused, correctly: `plan_sku_limit` caps a shop without a paid plan at 30
-- SKUs, and the three grocery stores already list 14–28 lines each. Forcing the
-- full 51-SKU grocery catalogue into each of them would either fail or require
-- lifting a BillingGuard for the platform's own stores — a real subscription rule
-- bent to make a seed script quiet.
--
-- So the distribution stays inside the cap, and the *reach* comes from the sum:
-- every one of the 12 categories is stocked in at least one store in the zone,
-- and the storefront aggregates offers across stores. What this statement
-- guarantees is the part that was actually broken — that no line sits at zero or
-- below its own default, in any category.
update public.inventory i
set on_hand_qty = greatest(i.on_hand_qty, m.stock_default),
    reserved_qty = 0,
    updated_at = now()
from public.store_products sp
join public.products p on p.id = sp.product_id
join public.catalogue_master m on m.sku = p.sku
where i.store_product_id = sp.id;

-- Prices come from the master too, so a store cannot drift its own shelf.
-- `mrp_paise` only ever rises: an MRP that was printed higher on a physical pack
-- must not be revised down by a seed row.
update public.store_products sp
set mrp_paise = greatest(sp.mrp_paise, m.mrp_paise),
    selling_price_paise = m.selling_price_paise,
    is_available = true
from public.products p
join public.catalogue_master m on m.sku = p.sku
where p.id = sp.product_id;

-- ── the picture policy ────────────────────────────────────────────────────────
--
-- `art_source` is the app's rule, in the database where the catalogue lives:
--
--   cutout  the bundled cutout library (produce, shot on a backdrop, matted)
--   photo   the seller's own picture (packaged goods, name-verified)
--   none    nothing verified — the app draws a category plate, never a wrong
--           product photo under the right name
update public.catalogue_master m
set image_url = p.image_url,
    art_source = case
      when p.image_url is not null then 'photo'
      when m.category_slug = 'fruits-veggies' then 'cutout'
      else 'none'
    end,
    updated_at = now()
from public.products p
where p.sku = m.sku;
