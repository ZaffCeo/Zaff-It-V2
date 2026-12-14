-- ============================================================================
-- 131 · ReSha Fashion — the second half of the shelf
--
-- ── WHAT THIS IS ────────────────────────────────────────────────────────────
-- `130_resha_store.sql` deliberately stopped at the five items the founder's
-- mockup prices, and said so: Handmade Soaps, Facial Wipes, Winter Chappal and
-- Pocha Cleaner had no amount anywhere in the pack. The founder has now sent
-- prices for the soap counter and two refreshments, so they go in here instead
-- of editing 130 — 130 is already applied in production and its history is the
-- transcript of what the pack contained.
--
--   Handmade Soap (Rice Water & Sandal)      ₹30 / 1 piece
--                                            ₹100 / 4 pieces   (MRP ₹120)
--   Mouth Freshener — Saunf                  ₹10 / pack
--   Diamond Chikni Supari                    ₹20 / pack
--                                            ₹50 / pack
--
-- ── WHY THESE ARE SEPARATE PRODUCTS, NOT "SIZES" ────────────────────────────
-- This schema has no variant table: a `store_products` row is one price. A
-- 4-soap bundle at ₹100 is not the ₹30 soap with a different quantity — it is a
-- different thing a customer adds to the basket, with its own stock (`four
-- singles` and `one four-pack` must not share a counter) and its own price. So
-- each pack size is a row: two soap rows, two supari rows. `max_qty_per_order`
-- keeps a bundle from being ordered five times in one go.
--
-- ── THE ONE ROW WHERE MRP IS NOT THE SELLING PRICE ──────────────────────────
-- The soap four-pack is the single place in this store where a strike-through is
-- honest: four singles at this same shop cost 4 × ₹30 = ₹120, and the pack is
-- ₹100. That is a real saving the customer can verify on the same screen, not an
-- invented MRP like the ones 130 refused to write. Every other row keeps
-- `mrp = selling`.
--
-- ── STILL NOT PRICED ────────────────────────────────────────────────────────
-- Facial Wipes and Pocha Liquid Cleaner, and Winter Chappal, remain in the pack
-- without an amount. They stay out for the same reason as before: a guessed
-- price is what the customer is charged. One insert each when the numbers come.
--
-- ── GST ─────────────────────────────────────────────────────────────────────
-- 18% on soap, mouth freshener and supari. Statutory rates, not a founder
-- decision — flagged for the CA like the garment rates in 130.
--
-- ── A NOTE ON SUPARI, FOR WHOEVER OPS THIS SHELF ────────────────────────────
-- Chikni supari is areca nut, a food product: it needs the FSSAI category, the
-- statutory "chewing of supari is injurious to health" warning on the pack, and
-- it must never be listed as gutka / pan masala with tobacco or magnesium
-- carbonate — those are banned in Rajasthan. The listing below is plain
-- flavoured supari; if the founder's carton says anything else, stop and ask
-- before this shelf goes live.
--
-- ── IDEMPOTENT ──────────────────────────────────────────────────────────────
-- Same construction as 130: fixed UUIDs, natural-key conflicts, so a replay on a
-- database that already has these rows is a no-op.
-- ============================================================================

set timezone = 'UTC';

-- 1. One more chip: the refreshments do not belong under Skincare & Home ------
-- `get_store_catalogue` shows this name as the filter chip, so it is written the
-- way a customer reads it, not as a database slug.
insert into public.categories (id, parent_id, name, slug, sort_order, is_active)
values (
  '13000000-0000-4000-8000-000000000016',
  null,
  'Mouth Freshener & Supari',
  'resha-mouth-freshener',
  15,
  true
)
on conflict (slug) do nothing;

-- 2. Products -----------------------------------------------------------------
insert into public.products (
  id, category_id, sku, name, slug, brand, description, unit_label, gst_bps, is_veg, is_active
)
values
  (
    '13000000-0000-4000-8000-000000000026',
    '13000000-0000-4000-8000-000000000015',
    'RSH-SOAP-001',
    'Handmade Soap — Rice Water & Sandal',
    'resha-handmade-soap-rice-water-sandal',
    'ReSha',
    'Handmade soap, rice water and sandal. One piece.',
    '1 piece',
    1800,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000027',
    '13000000-0000-4000-8000-000000000015',
    'RSH-SOAP-004',
    'Handmade Soap — Rice Water & Sandal (4 Pack)',
    'resha-handmade-soap-rice-water-sandal-4-pack',
    'ReSha',
    'Four pieces of the rice water and sandal handmade soap. ₹120 bought singly, ₹100 as a pack.',
    '4 pieces',
    1800,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000028',
    '13000000-0000-4000-8000-000000000016',
    'RSH-SAUF-010',
    'Mouth Freshener — Saunf',
    'resha-mouth-freshener-saunf-10',
    'ReSha',
    'Fennel mouth freshener, single pack.',
    '1 pack',
    1800,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000029',
    '13000000-0000-4000-8000-000000000016',
    'RSH-SUPARI-020',
    'Diamond Chikni Supari',
    'resha-diamond-chikni-supari-20',
    'Diamond',
    'Diamond brand chikni supari, ₹20 pack.',
    '1 pack',
    1800,
    true,
    true
  ),
  (
    '13000000-0000-4000-8000-000000000030',
    '13000000-0000-4000-8000-000000000016',
    'RSH-SUPARI-050',
    'Diamond Chikni Supari — ₹50 Pack',
    'resha-diamond-chikni-supari-50',
    'Diamond',
    'Diamond brand chikni supari, larger ₹50 pack.',
    '1 pack',
    1800,
    true,
    true
  )
on conflict (sku) do nothing;

-- 3. Store shelves ------------------------------------------------------------
-- The four-pack is 12000 → 10000. Every other row: mrp = selling.
insert into public.store_products (
  id, store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available
)
values
  ('13000000-0000-4000-8000-000000000036', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000026',  3000,  3000, 10, true),
  ('13000000-0000-4000-8000-000000000037', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000027', 12000, 10000,  3, true),
  ('13000000-0000-4000-8000-000000000038', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000028',  1000,  1000, 10, true),
  ('13000000-0000-4000-8000-000000000039', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000029',  2000,  2000, 10, true),
  ('13000000-0000-4000-8000-000000000040', '13000000-0000-4000-8000-000000000002', '13000000-0000-4000-8000-000000000030',  5000,  5000,  5, true)
on conflict (store_id, product_id) do nothing;

-- 4. Stock --------------------------------------------------------------------
-- Generous counts on purpose: these are the fast-moving tray items by the
-- counter, and a ₹10 pack going out of stock on a Sunday is worse than a
-- slightly optimistic count.
insert into public.inventory (id, store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
values
  ('13000000-0000-4000-8000-000000000046', '13000000-0000-4000-8000-000000000036', '13000000-0000-4000-8000-000000000002', 30, 0, 6),
  ('13000000-0000-4000-8000-000000000047', '13000000-0000-4000-8000-000000000037', '13000000-0000-4000-8000-000000000002',  8, 0, 2),
  ('13000000-0000-4000-8000-000000000048', '13000000-0000-4000-8000-000000000038', '13000000-0000-4000-8000-000000000002', 40, 0, 10),
  ('13000000-0000-4000-8000-000000000049', '13000000-0000-4000-8000-000000000039', '13000000-0000-4000-8000-000000000002', 40, 0, 10),
  ('13000000-0000-4000-8000-000000000050', '13000000-0000-4000-8000-000000000040', '13000000-0000-4000-8000-000000000002', 20, 0, 5)
on conflict (store_product_id) do nothing;
