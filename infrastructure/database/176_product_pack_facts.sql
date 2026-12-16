-- 176 — the facts a product page may print, and where each one was read.
--
-- The founder's product page draws Shelf Life / Origin / Storage above the
-- description. Until now the app had no such columns, so the card rendered the
-- rows it did have (brand, pack, category) and the design's three rows were a
-- promise with nothing behind it.
--
-- What is behind it now is a tape: `scripts/catalogue/tape.json`, transcribed by
-- hand from published pack copy, one record per SKU, with the date it was read
-- and the source it was read from. This migration is generated from that tape by
-- `scripts/catalogue/pack-facts.mjs` and carries the tape's own attributions into
-- `facts_source` / `facts_read_on` — so the page can say where a fact came from,
-- and a reviewer can check the same line on the same pack.
--
-- Deliberately nullable, every column. A missing fact must render as *no row*,
-- never as a guess: the app hides a label it has no value for. `shelf_life_days`
-- is here with **no seed values** — no pack in the tape states a shelf life in
-- days, and a number would have to be invented. It fills the day a seller types
-- one.
--
-- `nutrition` is jsonb on purpose: nutrition tables differ by product (per 100 g
-- for atta, per piece for bread), so the column holds the printed table as
-- printed, and the page renders whatever rows are there.

alter table public.products
  add column if not exists origin text,
  add column if not exists storage_note text,
  add column if not exists grade text,
  add column if not exists allergens text,
  add column if not exists pack_type text,
  add column if not exists shelf_life_days integer
    check (shelf_life_days is null or shelf_life_days > 0),
  add column if not exists ingredients text,
  add column if not exists nutrition jsonb,
  add column if not exists facts_source text,
  add column if not exists facts_read_on date;

alter table public.catalogue_master
  add column if not exists origin text,
  add column if not exists storage_note text,
  add column if not exists grade text,
  add column if not exists allergens text,
  add column if not exists pack_type text,
  add column if not exists shelf_life_days integer
    check (shelf_life_days is null or shelf_life_days > 0),
  add column if not exists ingredients text,
  add column if not exists nutrition jsonb,
  add column if not exists facts_source text,
  add column if not exists facts_read_on date;

comment on column public.products.facts_source is
  'What the pack facts were read from, verbatim from tape.json. Printed on the product page.';
comment on column public.products.nutrition is
  'The printed nutrition table, as printed. Shape: {"basis": "per 100 g", "rows": [{"label": "...", "value": "..."}]}. Null when the pack was not read — never estimated.';

-- ── the tape ────────────────────────────────────────────────────────────────
-- 16 SKUs, 0 fact(s) the schema has no column for.

update public.products as p
set origin = v.origin,
    storage_note = v.storage_note,
    grade = v.grade,
    allergens = v.allergens,
    pack_type = v.pack_type,
    facts_source = v.facts_source,
    facts_read_on = v.facts_read_on,
    updated_at = now()
from (values
  ('ZAF-DAIRY-001', null, 'Cool dry place; refrigerate after opening', null, 'Milk', 'Toned milk, UHT', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-DAIRY-002', null, 'Refrigerate after opening', null, 'Milk', 'Pasteurised salted butter', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-001', 'Maharashtra / Gujarat mandi', 'Room temperature; refrigerate only once fully ripe', 'Grade A', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-002', 'Shimla, Himachal Pradesh', 'Refrigerate; stays crisp for about a week', 'Medium grade', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-003', 'Solapur, Maharashtra', 'Cool dry place; refrigerate for a longer shelf life', 'Medium to large', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-004', 'Local Makrana mandi', 'Room temperature to ripen, then refrigerate', 'Ripe', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-005', 'Nashik, Maharashtra', 'Refrigerate; wash before eating', 'Seedless', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-006', 'Nagpur, Maharashtra', 'Cool dry place, about 4–5 days', 'Medium', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-007', 'Rajasthan belt', 'Room temperature; refrigerate once ripe', 'Medium', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-008', 'Rajasthan / Gujarat', 'Whole in a cool spot; cut fruit refrigerated and eaten within two days', 'Whole', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-HOME-001', null, 'Keep dry; keep the scoop out of the powder', null, 'Not a food product', 'Detergent powder', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-OIL-001', null, 'Cool dark place; keep the pouch sealed', null, 'None declared', 'Refined sunflower oil', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-SALT-001', null, 'Airtight container, dry spoon', null, 'None declared', 'Iodised table salt', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-SNACK-001', null, 'Cool dry place; reseal after opening', null, 'Gluten (wheat), milk', 'Glucose biscuits', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-STAPLE-001', null, 'Airtight container, dry place', null, 'Gluten (wheat)', 'Whole wheat flour', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-STAPLE-002', null, 'Airtight jar, away from moisture', null, 'None declared', 'Aged basmati rice', 'Published pack copy / manufacturer listing', '2026-12-10'::date)
) as v(sku, origin, storage_note, grade, allergens, pack_type, facts_source, facts_read_on)
where p.sku = v.sku;

update public.catalogue_master as cm
set origin = v.origin,
    storage_note = v.storage_note,
    grade = v.grade,
    allergens = v.allergens,
    pack_type = v.pack_type,
    facts_source = v.facts_source,
    facts_read_on = v.facts_read_on,
    updated_at = now()
from (values
  ('ZAF-DAIRY-001', null, 'Cool dry place; refrigerate after opening', null, 'Milk', 'Toned milk, UHT', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-DAIRY-002', null, 'Refrigerate after opening', null, 'Milk', 'Pasteurised salted butter', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-001', 'Maharashtra / Gujarat mandi', 'Room temperature; refrigerate only once fully ripe', 'Grade A', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-002', 'Shimla, Himachal Pradesh', 'Refrigerate; stays crisp for about a week', 'Medium grade', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-003', 'Solapur, Maharashtra', 'Cool dry place; refrigerate for a longer shelf life', 'Medium to large', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-004', 'Local Makrana mandi', 'Room temperature to ripen, then refrigerate', 'Ripe', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-005', 'Nashik, Maharashtra', 'Refrigerate; wash before eating', 'Seedless', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-006', 'Nagpur, Maharashtra', 'Cool dry place, about 4–5 days', 'Medium', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-007', 'Rajasthan belt', 'Room temperature; refrigerate once ripe', 'Medium', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-FRUIT-008', 'Rajasthan / Gujarat', 'Whole in a cool spot; cut fruit refrigerated and eaten within two days', 'Whole', null, null, 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-HOME-001', null, 'Keep dry; keep the scoop out of the powder', null, 'Not a food product', 'Detergent powder', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-OIL-001', null, 'Cool dark place; keep the pouch sealed', null, 'None declared', 'Refined sunflower oil', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-SALT-001', null, 'Airtight container, dry spoon', null, 'None declared', 'Iodised table salt', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-SNACK-001', null, 'Cool dry place; reseal after opening', null, 'Gluten (wheat), milk', 'Glucose biscuits', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-STAPLE-001', null, 'Airtight container, dry place', null, 'Gluten (wheat)', 'Whole wheat flour', 'Published pack copy / manufacturer listing', '2026-12-10'::date),
  ('ZAF-STAPLE-002', null, 'Airtight jar, away from moisture', null, 'None declared', 'Aged basmati rice', 'Published pack copy / manufacturer listing', '2026-12-10'::date)
) as v(sku, origin, storage_note, grade, allergens, pack_type, facts_source, facts_read_on)
where cm.sku = v.sku;
