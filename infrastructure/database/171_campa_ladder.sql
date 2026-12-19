-- 171_campa_ladder.sql — Reliance Campa, every size Open Food Facts knows
--
-- Two jobs, one of them a bug fix.
--
-- ## The bug
--
-- 170 filled stores in order of free slots, and the store with the most free slots
-- was `QA Test Store`. So thirteen of the fifteen drinks landed in a store that
-- has never traded, and the three shops a customer can actually walk into had
-- none. A distribution rule that does not know which stores are real is not a
-- distribution rule. This file removes those listings and teaches the placement
-- step to skip fixtures by name.
--
-- ## The ladder
--
-- Campa is a Reliance brand, so the sizes it ships are a fact about their
-- packaging, not something to invent: 150 ml Jeera Up up to the 2 L PET. Each row
-- below carries the barcode Open Food Facts has for that pack, and its photograph
-- at `.full.jpg` — the same CC-BY-SA source the rest of the packaged catalogue
-- already uses.
--
-- ## The cap, stated once more
--
-- Free-tier stores hold 30 SKUs each. Marwar had 16 free slots, Makrana 10,
-- ZAFF-IT Fresh 2 — twenty-eight in total, which is exactly fifteen existing
-- drinks plus thirteen Campa packs. Nothing else fits until a store is upgraded
-- or a listing is dropped; the `raise notice` at the end prints the shortfall so
-- that is visible rather than discovered later.

-- ── 1. undo the QA-store placement ───────────────────────────────────────────
-- Everything below runs in one transaction, because the staging tables are
-- declared `on commit drop`: outside a transaction block each bare CREATE commits
-- on its own and drops the table immediately, so the very next `insert into` the
-- staging table failed with `relation ... does not exist`.
begin;
delete from public.inventory i
using public.store_products sp,
      public.products p,
      public.stores s
where i.store_product_id = sp.id
  and sp.product_id = p.id
  and sp.store_id = s.id
  and s.id = i.store_id
  and p.sku like 'BEV-%'
  and (s.name ilike '%qa%' or s.name ilike '%test%' or s.name ilike '%fashion%');

delete from public.store_products sp
using public.products p, public.stores s
where sp.product_id = p.id
  and sp.store_id = s.id
  and p.sku like 'BEV-%'
  and (s.name ilike '%qa%' or s.name ilike '%test%' or s.name ilike '%fashion%');

-- ── 2. the Campa shelf ───────────────────────────────────────────────────────
/* The image revision is not guessable. Open Food Facts keeps every upload of a
 * product photo at `front_en.<n>.<size>.jpg`, and <n> differs per product — the
 * 2 L is on revision 5, the 500s on 14, Jeera Up on 4. Building the URL with a
 * hardcoded revision gives a 404 on the one SKU it does not match, and a 404 is a
 * blank tile on the shelf. So each barcode carries the revision actually served,
 * read from `api/v2/product/<barcode>.json`; all thirteen were probed and answered
 * 200 `image/jpeg` before this file was committed.
 */
create temporary table _campa_rev (barcode text primary key, rev text not null) on commit drop;
insert into _campa_rev values
  ('8904132976962', '4'),
  ('8904132953413', '3'),
  ('8904132975392', '3'),
  ('8904132949768', '3'),
  ('8904132975408', '14'),
  ('8904132948198', '14'),
  ('8904132950788', '3'),
  ('8904132944671', '3'),
  ('8904132949751', '3'),
  ('8904132949775', '3'),
  ('8904132992313', '5'),
  ('8904132972056', '3'),
  ('8904132974111', '3');

create temporary table _campa (
  sku text primary key,
  category_slug text not null,
  name text not null,
  unit_label text not null,
  barcode text not null,
  mrp_paise int not null,
  selling_price_paise int not null,
  description text not null
) on commit drop;

insert into _campa values
  ('BEV-CAMPA-JEERA-150', 'cold-drinks', 'Campa Jeera Up 150 ml', '150 ml', '8904132976962', 2000, 1800, 'Jeera-flavoured fizzy drink in a 150 ml pack. Serve chilled.'),
  ('BEV-CAMPA-COLA-185',  'cold-drinks', 'Campa Cola 185 ml', '185 ml', '8904132953413', 2000, 1800, 'Campa Cola in the small 185 ml pack. Serve chilled.'),
  ('BEV-CAMPA-COLA-200',  'cold-drinks', 'Campa Cola 200 ml', '200 ml', '8904132975392', 2000, 1800, 'Campa Cola, 200 ml PET bottle. Serve chilled.'),
  ('BEV-CAMPA-LEMON-200', 'cold-drinks', 'Campa Lemon 200 ml', '200 ml', '8904132949768', 2000, 1800, 'Campa Lemon, 200 ml PET bottle. Serve chilled.'),
  ('BEV-CAMPA-COLA-500',  'cold-drinks', 'Campa Cola 500 ml', '500 ml', '8904132975408', 3000, 2700, 'Campa Cola, 500 ml PET bottle. Serve chilled.'),
  ('BEV-CAMPA-LEMON-500', 'cold-drinks', 'Campa Lemon 500 ml', '500 ml', '8904132948198', 3000, 2700, 'Campa Lemon, 500 ml PET bottle. Serve chilled.'),
  ('BEV-CAMPA-CRICKET-500', 'cold-drinks', 'Campa Cricket Electrolyte 500 ml', '500 ml', '8904132950788', 4000, 3600, 'Electrolyte drink for heat and sport, 500 ml bottle.'),
  ('BEV-CAMPA-COLA-600',  'cold-drinks', 'Campa Cola 600 ml', '600 ml', '8904132944671', 4000, 3600, 'Campa Cola, 600 ml PET bottle. Serve chilled.'),
  ('BEV-CAMPA-COLA-1L',   'cold-drinks', 'Campa Cola 1 L', '1 L', '8904132949751', 6000, 5500, 'Campa Cola, 1 litre PET bottle. Serve chilled.'),
  ('BEV-CAMPA-LEMON-1L',  'cold-drinks', 'Campa Lemon 1 L', '1 L', '8904132949775', 6000, 5500, 'Campa Lemon, 1 litre PET bottle. Serve chilled.'),
  ('BEV-CAMPA-COLA-2L',   'cold-drinks', 'Campa Cola 2 L', '2 L', '8904132992313', 10000, 9000, 'Campa Cola, 2 litre PET bottle. Serve chilled.'),
  ('BEV-CAMPA-ENERGY-250', 'beverage-cans', 'Campa Energy 250 ml', '250 ml', '8904132972056', 4000, 3600, 'Campa Energy drink, 250 ml.'),
  ('BEV-CAMPA-ENERGY-330', 'beverage-cans', 'Campa Energy 330 ml', '330 ml', '8904132974111', 5000, 4500, 'Campa Energy drink, 330 ml.');

insert into public.products (category_id, sku, barcode, name, slug, brand, description, unit_label, image_url, gst_bps, is_veg, is_active, source_system)
select c.id,
       b.sku,
       b.barcode,
       b.name,
       lower(regexp_replace(b.sku, '[^A-Za-z0-9]+', '-', 'g')),
       'Campa',
       b.description,
       b.unit_label,
       'https://images.openfoodfacts.org/images/products/'
         || substr(b.barcode, 1, 3) || '/' || substr(b.barcode, 4, 3) || '/'
         || substr(b.barcode, 7, 3) || '/' || substr(b.barcode, 10)
         || '/front_en.' || r.rev || '.full.jpg',
       1800,
       true,
       true,
       'openfoodfacts'
from _campa b
join _campa_rev r on r.barcode = b.barcode
join public.categories c on c.slug = b.category_slug
on conflict (sku) do update
  set name = excluded.name,
      barcode = excluded.barcode,
      description = excluded.description,
      unit_label = excluded.unit_label,
      image_url = excluded.image_url,
      category_id = excluded.category_id,
      is_active = true,
      updated_at = now();

insert into public.catalogue_master (sku, name, category_slug, brand, unit_label, mrp_paise, selling_price_paise, is_veg, image_url, art_source, stock_default, is_active)
select b.sku, b.name, b.category_slug, 'Campa', b.unit_label, b.mrp_paise, b.selling_price_paise, true,
       p.image_url, 'photo', 24, true
from _campa b
join public.products p on p.sku = b.sku
on conflict (sku) do update
  set name = excluded.name,
      category_slug = excluded.category_slug,
      brand = excluded.brand,
      unit_label = excluded.unit_label,
      mrp_paise = excluded.mrp_paise,
      selling_price_paise = excluded.selling_price_paise,
      image_url = excluded.image_url,
      art_source = excluded.art_source,
      is_active = true,
      updated_at = now();

-- ── 3. place every drink, in real shops only ─────────────────────────────────
do $$
declare
  placed int := 0;
  skipped int := 0;
  rec record;
  target record;
begin
  for rec in
    select m.sku, m.mrp_paise, m.selling_price_paise
      from public.catalogue_master m
     where m.sku like 'BEV-%'
     order by m.sku
  loop
    -- A shop a customer can walk into: has a zone (deliverable), is not a
    -- fixture, and is not a fashion counter being asked to hold cold drinks.
    select s.id, s.name
      into target
      from public.stores s
     where s.name not ilike '%qa%'
       and s.name not ilike '%test%'
       and s.name not ilike '%fashion%'
       and coalesce(s.slug, '') not like 'st-%'
       and 30 - (select count(*) from public.store_products sp where sp.store_id = s.id) > 0
       and not exists (select 1 from public.store_products sp
                         join public.products p on p.id = sp.product_id
                        where sp.store_id = s.id and p.sku = rec.sku)
     order by 30 - (select count(*) from public.store_products sp where sp.store_id = s.id) desc, s.name
     limit 1;

    if target.id is null then
      skipped := skipped + 1;
      continue;
    end if;

    insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)
    select target.id, p.id, rec.mrp_paise, rec.selling_price_paise, true
      from public.products p where p.sku = rec.sku
    on conflict do nothing;

    insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty)
    select sp.id, target.id, 24, 0
      from public.store_products sp
      join public.products p on p.id = sp.product_id
     where p.sku = rec.sku and sp.store_id = target.id
    on conflict do nothing;

    placed := placed + 1;
  end loop;

  raise notice 'drinks: % placed, % unplaced — the free tier has 30 SKUs per shop', placed, skipped;
end $$;

commit;
