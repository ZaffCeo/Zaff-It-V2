-- ============================================================================
-- 130 · ReSha Fashion — the founder's store pack, as rows
--
-- ── WHERE THIS COMES FROM ───────────────────────────────────────────────────
-- Everything below is transcribed from `ReSha_ZaffIt_Store_Pack.zip`
-- (Google Drive, `ReSha_ZaffIt_Store_Pack/README.md` + `01_UI_Screens_and_Banners/`),
-- not invented here. The README gives the brand, the owners, the address, the
-- phone, the privacy policy and the home-trial rule; the store mockup gives the
-- category chips and the price of every item that carries one.
--
--   Brand        ReSha — Female Modest Wear, Skincare & Home Essentials
--   Owners       Rehana & Shabana          (both women; "Only Female Visit or Contact")
--   Address      Gali No. 6, Sharifa Colony, Joosri Road, Makrana
--   Phone        +91 92513 61400
--   Instagram    https://www.instagram.com/theresha.in
--   Status       ZAFF-IT Verified Partner (Female Modest Wear branch)
--   Home trial   Available in Makrana via a ZAFF-IT rider; rider charges apply
--
-- ── THE FOUR ITEMS THAT ARE NOT HERE, AND WHY ───────────────────────────────
-- The pack also contains Handmade Soaps (Rice Water & Sandal), Facial Wipes,
-- Winter Chappal and Pocha Liquid Cleaner. None of them carries a price in the
-- pack — the mockup shows `+ Add` with no amount — and `store_products` refuses a
-- row without one (`mrp_paise > 0`, `selling <= mrp`). A guessed price is worse
-- than a missing product: it is the number a customer is charged. So the canonical
-- products are NOT created either, to keep the catalogue honest about what is
-- sellable. When the founder sends the four prices, each is one insert each:
--
--   insert into public.products (category_id, sku, name, slug, brand, unit_label, ...)
--   values ((select id from public.categories where slug = 'resha-skincare-home'),
--           'RSH-SOAP-001', 'Handmade Soaps — Rice Water & Sandal', ..., 'ReSha', '2 pcs', ...);
--   insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise)
--   values ((select id from public.stores where slug = 'resha-fashion'), '<product id>',
--           <paise>, <paise>);
--   insert into public.inventory (store_product_id, store_id, on_hand_qty)
--   values (<store_product id>, (select id from public.stores where slug = 'resha-fashion'), 20);
--
-- ── ASSUMPTIONS THAT ARE NOT IN THE PACK (each one labelled) ────────────────
--   · Latitude/longitude: the pack gives a street address, not coordinates. The
--     value below is Makrana Central's zone centre, which is what the delivery
--     engine needs to quote a distance; ops should refine it from the map.
--   · Opening hours 10:00–21:00: a shop, not a kirana. Not stated in the pack.
--   · `min_order_paise = 0`: no minimum is quoted anywhere.
--   · Stock counts: a small trial shop. Adjustable from the merchant console.
--   · GST 5%/12% by garment price and 18% on skincare: the statutory rates, not a
--     founder decision — flagged for the CA rather than presented as fact.
--
-- ── IDEMPOTENT BY CONSTRUCTION ──────────────────────────────────────────────
-- Every statement is `on conflict ... do nothing` on a natural key (slug, sku,
-- store+product, store_product), so re-running the file on a database that
-- already has the store is a no-op. Fixed UUIDs do the same job for the rows
-- whose natural key is the id.
-- ============================================================================

set timezone = 'UTC';

-- 1. The merchant entity -------------------------------------------------------
-- `owner_user_id` stays null: Rehana and Shabana have no auth user yet. When they
-- sign up, `register_as_merchant` / the admin console attaches the account to this
-- row instead of creating a second one.
insert into public.merchants (
  id, owner_user_id, business_name, legal_name, phone, kyc_status, commission_bps, is_active
)
values (
  '13000000-0000-4000-8000-000000000001',
  null,
  'ReSha Fashion',
  null,
  '+919251361400',
  'verified',
  800,
  true
)
on conflict (id) do nothing;

-- 2. The store ----------------------------------------------------------------
-- Zone: Joosri Road / Sharifa Colony is the central zone (MKN-CENTRAL). Looked up
-- by code rather than hard-coded, so a zone re-seed cannot orphan the store.
insert into public.stores (
  id, merchant_id, service_zone_id, name, slug, fulfillment_type,
  address_line1, city, state, pincode, lat, lng, phone,
  is_open, opens_at, closes_at, prep_time_minutes, min_order_paise, is_active
)
select
  '13000000-0000-4000-8000-000000000002',
  '13000000-0000-4000-8000-000000000001',
  z.id,
  'ReSha Fashion',
  'resha-fashion',
  'merchant',
  'Gali No. 6, Sharifa Colony, Joosri Road',
  'Makrana',
  'Rajasthan',
  '341505',
  27.0378,
  74.7250,
  '+919251361400',
  true,
  '10:00:00',
  '21:00:00',
  20,
  0,
  true
from public.service_zones z
where z.code = 'MKN-CENTRAL'
on conflict (slug) do nothing;

-- 3. Categories ---------------------------------------------------------------
-- These names are what the store's filter chips show (`get_store_catalogue`
-- returns `category_name`), so they are the pack's own words.
insert into public.categories (id, parent_id, name, slug, sort_order, is_active)
values
  ('13000000-0000-4000-8000-000000000011', null, 'Burqa',              'resha-burqa',         10, true),
  ('13000000-0000-4000-8000-000000000012', null, 'Abayas',            'resha-abayas',        11, true),
  ('13000000-0000-4000-8000-000000000013', null, 'Naqab',             'resha-naqab',         12, true),
  ('13000000-0000-4000-8000-000000000014', null, 'Ethnic Wear',       'resha-ethnic',        13, true),
  ('13000000-0000-4000-8000-000000000015', null, 'Skincare & Home',   'resha-skincare-home', 14, true)
on conflict (slug) do nothing;

-- 4. The five products that carry a price in the pack -------------------------
insert into public.products (
  id, category_id, sku, name, slug, brand, description, unit_label, gst_bps, is_veg, is_active
)
values
  (
    '13000000-0000-4000-8000-000000000021',
    '13000000-0000-4000-8000-000000000011',
    'RSH-BURQA-001',
    'Black Embroidered Burqa',
    'resha-black-embroidered-burqa',
    'ReSha',
    'Black embroidered burqa in ReSha''s modest-wear line. Free home trial in Makrana.',
    '1 piece',
    1200,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000022',
    '13000000-0000-4000-8000-000000000012',
    'RSH-ABAYA-001',
    'Emerald Abaya',
    'resha-emerald-abaya',
    'ReSha',
    'Emerald abaya, modest-wear line. Free home trial in Makrana.',
    '1 piece',
    1200,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000023',
    '13000000-0000-4000-8000-000000000013',
    'RSH-NAQAB-001',
    'Silk Naqab',
    'resha-silk-naqab',
    'ReSha',
    'Silk naqab, modest-wear line.',
    '1 piece',
    500,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000024',
    '13000000-0000-4000-8000-000000000014',
    'RSH-ETHNIC-001',
    'Festive Ethnic Suit',
    'resha-festive-ethnic-suit',
    'ReSha',
    'Festive ethnic suit. Free home trial in Makrana.',
    '1 suit',
    1200,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000025',
    '13000000-0000-4000-8000-000000000015',
    'RSH-NOOR-001',
    'ReSha NOOR Daily Radiance Cream',
    'resha-noor-daily-radiance-cream-30g',
    'ReSha NOOR',
    'Kumkumadi, Sandalwood & Niacinamide. Daily radiance cream, 30 g.',
    '30 g',
    1800,
    true,
    true
  )
on conflict (sku) do nothing;

-- 5. Store shelves: the pack's prices, in paise ------------------------------
-- `mrp = selling`: the mockup shows one price per item and there is no strike
-- through it, so there is no discount to advertise. Inventing a higher MRP to
-- draw a fake "25% off" would be a lie priced in rupees.
insert into public.store_products (
  id, store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available
)
values
  ('13000000-0000-4000-8000-000000000031', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000021', 189900, 189900, 3, true),
  ('13000000-0000-4000-8000-000000000032', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000022', 219900, 219900, 3, true),
  ('13000000-0000-4000-8000-000000000033', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000023',  49900,  49900, 5, true),
  ('13000000-0000-4000-8000-000000000034', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000024', 289900, 289900, 2, true),
  ('13000000-0000-4000-8000-000000000035', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000025',  49900,  49900, 4, true)
on conflict (store_id, product_id) do nothing;

-- 6. Stock --------------------------------------------------------------------
-- `get_store_catalogue` only returns a row when inventory can sell it
-- (`available_to_sell > 0`); a store product without an inventory row is
-- invisible in the app, which looks exactly like a broken catalogue.
insert into public.inventory (id, store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
values
  ('13000000-0000-4000-8000-000000000041', '13000000-0000-4000-8000-000000000031', '13000000-0000-4000-8000-000000000002',  8, 0, 2),
  ('13000000-0000-4000-8000-000000000042', '13000000-0000-4000-8000-000000000032', '13000000-0000-4000-8000-000000000002',  6, 0, 2),
  ('13000000-0000-4000-8000-000000000043', '13000000-0000-4000-8000-000000000033', '13000000-0000-4000-8000-000000000002', 12, 0, 3),
  ('13000000-0000-4000-8000-000000000044', '13000000-0000-4000-8000-000000000034', '13000000-0000-4000-8000-000000000002',  4, 0, 1),
  ('13000000-0000-4000-8000-000000000045', '13000000-0000-4000-8000-000000000035', '13000000-0000-4000-8000-000000000002', 10, 0, 2)
on conflict (store_product_id) do nothing;
