-- 172_grocery_gaps.sql — the shelves a kirana has and this catalogue does not
--
-- Tea and coffee, chocolate, poha/sooji, personal care. Four categories with no
-- rows at all, which is why a customer searching "nescafe" or "rava" gets a search
-- miss on a store that would obviously stock both.
--
-- ## Why these rows are not listed in a shop
--
-- They cannot be. Every real store is at its free-tier ceiling of 30 SKUs — the
-- drink ladder in 171 filled the last of them — and a listing is what a customer
-- sees. So this file does the half that is not blocked: it puts the SKUs in
-- `products` and `catalogue_master` with a price, a unit and a category, so the
-- moment a shop is on a bigger plan (Growth ₹399/mo = 150 SKUs) they are one
-- `store_products` insert away instead of a research project.
--
-- The rows carry `art_source = 'none'` on purpose: no picture has been verified
-- for them yet, and a category plate is a better answer than a borrowed pack shot
-- under the wrong name. That is the same rule the rest of the catalogue follows.

-- Everything below runs in one transaction, because the staging tables are
-- declared `on commit drop`: outside a transaction block each bare CREATE commits
-- on its own and drops the table immediately, so the very next `insert into` the
-- staging table failed with `relation ... does not exist`.
begin;
insert into public.categories (name, slug, sort_order, is_active)
values
  ('Tea & Coffee', 'tea-coffee', 134, true),
  ('Chocolates', 'chocolates', 135, true),
  ('Poha, Sooji & Rava', 'poha-sooji', 136, true),
  ('Personal Care', 'personal-care', 137, true)
on conflict (slug) do update
  set name = excluded.name,
      sort_order = excluded.sort_order,
      is_active = true,
      updated_at = now();

create temporary table _gap (
  sku text primary key,
  category_slug text not null,
  name text not null,
  brand text not null,
  unit_label text not null,
  mrp_paise int not null,
  selling_price_paise int not null,
  description text not null
) on commit drop;

insert into _gap values
  ('GRO-TEA-001', 'tea-coffee', 'Nescafe Classic Instant Coffee 50 g', 'Nescafe', '50 g', 17500, 16000, 'Instant coffee powder. One teaspoon per cup; add hot milk or water.'),
  ('GRO-TEA-002', 'tea-coffee', 'Tata Tea Premium 500 g', 'Tata Tea', '500 g', 29000, 26500, 'Assam CTC leaf tea blended for a strong cup with milk.'),
  ('GRO-CHO-001', 'chocolates', 'Cadbury Dairy Milk 40 g', 'Cadbury', '40 g', 5000, 4500, 'Milk chocolate bar, 40 g.'),
  ('GRO-CHO-002', 'chocolates', 'Cadbury 5 Star 40 g', 'Cadbury', '40 g', 2000, 1800, 'Caramel and chocolate bar, 40 g.'),
  ('GRO-SOJ-001', 'poha-sooji', 'Sooji / Rava 500 g', 'Loose', '500 g', 4500, 4000, 'Semolina for upma and halwa. Store airtight.'),
  ('GRO-SOJ-002', 'poha-sooji', 'Poha (Flattened Rice) 500 g', 'Loose', '500 g', 4000, 3500, 'Thick poha for the standard namkeen breakfast. Rinse before cooking.'),
  ('GRO-CARE-001', 'personal-care', 'Dove Cream Beauty Bathing Bar 100 g', 'Dove', '100 g', 6500, 5800, 'Moisturising bathing bar with a quarter cream.'),
  ('GRO-CARE-002', 'personal-care', 'Dettol Original Soap 125 g', 'Dettol', '125 g', 5000, 4400, 'Antibacterial soap bar, 125 g.');

insert into public.products (category_id, sku, name, slug, brand, description, unit_label, gst_bps, is_veg, is_active, source_system)
select c.id,
       g.sku,
       g.name,
       lower(regexp_replace(g.sku, '[^A-Za-z0-9]+', '-', 'g')),
       g.brand,
       g.description,
       g.unit_label,
       case when g.category_slug in ('tea-coffee', 'chocolates') then 1800 else 500 end,
       true,
       true,
       'platform'
from _gap g
join public.categories c on c.slug = g.category_slug
on conflict (sku) do update
  set name = excluded.name,
      brand = excluded.brand,
      description = excluded.description,
      unit_label = excluded.unit_label,
      category_id = excluded.category_id,
      is_active = true,
      updated_at = now();

insert into public.catalogue_master (sku, name, category_slug, brand, unit_label, mrp_paise, selling_price_paise, is_veg, image_url, art_source, stock_default, is_active)
select g.sku, g.name, g.category_slug, g.brand, g.unit_label, g.mrp_paise, g.selling_price_paise, true,
       null, 'none', 24, true
from _gap g
on conflict (sku) do update
  set name = excluded.name,
      category_slug = excluded.category_slug,
      brand = excluded.brand,
      unit_label = excluded.unit_label,
      mrp_paise = excluded.mrp_paise,
      selling_price_paise = excluded.selling_price_paise,
      art_source = excluded.art_source,
      is_active = true,
      updated_at = now();

-- Report, do not pretend: the shortfall is the answer to "why is it not in the app".
do $$
declare
  unlisted int;
begin
  select count(*) into unlisted
    from public.catalogue_master m
   where m.is_active
     and not exists (
       select 1 from public.store_products sp
         join public.products p on p.id = sp.product_id
        where p.sku = m.sku
     );
  raise notice 'master catalogue: % active SKUs are not listed in any shop (free tier = 30 per shop)', unlisted;
end $$;

commit;
