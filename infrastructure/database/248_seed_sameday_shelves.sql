-- 248 — the Same-Day shelves: modest wear, tech, hardware, gifts, fashion,
-- kitchen, study, toys.
--
-- These eight tiles have always shown a "Soon" pill because their
-- `catalogueCategories` was empty. Empty was honest: there was no stock. This
-- file gives them stock — real, orderable listings on the house shop — so the
-- tiles open a catalogue instead of a search miss.
--
-- It is a seed, not schema. It follows the exact shape of 163: categories upsert
-- on slug, products upsert on sku, listings upsert on (store_id, product_id), and
-- inventory is seeded only when a listing is first created (a re-run must never
-- reset a stock count the shop has since changed). Rupees below are integer paise.
--
-- The same rule as every other seed holds: this only ever runs on the database it
-- is applied to (`supabase db push`). It invents no client-side products; a shelf
-- is "live" because a row exists in `store_products`, which is the only thing the
-- "Soon" pill actually keys on. Delete the listings and the pills come back.
--
-- Category names here are the exact strings `categoryMeta.ts` maps the tiles to,
-- because the category screen filters by `category_name`. Rename one and rename
-- the other in the same commit.
--
-- The names/prices are representative of the shelves, not a supplier sheet. Replace
-- them with the real assortment by re-running `ingest-catalog.mjs` against each
-- shelf's sheet; the skus (`ZAF-SD-*`) are the handles to overwrite.

set timezone = 'UTC';

-- 1. The shelves themselves ---------------------------------------------------
INSERT INTO public.categories (name, slug, sort_order, is_active) VALUES
  ('Modest Wear',        'modest-wear',      901, true),
  ('Tech & Gadgets',     'tech-gadgets',     902, true),
  ('Hardware',           'hardware',         903, true),
  ('Gifts',              'gifts',            904, true),
  ('Men''s Fashion',     'mens-fashion',     905, true),
  ('Kitchen & Cookware', 'kitchen-cookware', 906, true),
  ('Study & Books',      'study-books',      907, true),
  ('Toys & Games',       'toys-games',       908, true)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  sort_order = EXCLUDED.sort_order,
  is_active = true,
  updated_at = now();

-- 2. Products + listings + stock ---------------------------------------------
WITH incoming(sku, barcode, name, hi_name, slug, brand, unit_label, gst_bps, is_veg, cat_slug, mrp_paise, price_paise, store_slug) AS (
  VALUES
  -- Modest Wear
  ('ZAF-SD-MW-01', null, 'Cotton Kurta Set', 'कॉटन कुर्ता सेट', 'sd-cotton-kurta-set', 'ReSha', '1 set', 500, true, 'modest-wear', 89900, 59900, 'zaff-fresh-godown'),
  ('ZAF-SD-MW-02', null, 'Chiffon Dupatta', 'शिफॉन दुपट्टा', 'sd-chiffon-dupatta', 'ReSha', '1 pc', 500, true, 'modest-wear', 34900, 24900, 'zaff-fresh-godown'),
  ('ZAF-SD-MW-03', null, 'Rayon Palazzo', 'रेयॉन पलाज़ो', 'sd-rayon-palazzo', 'ReSha', '1 pc', 500, true, 'modest-wear', 54900, 39900, 'zaff-fresh-godown'),
  -- Tech & Gadgets
  ('ZAF-SD-TG-01', null, 'USB-C Fast Charger 20W', 'यूएसबी-सी फास्ट चार्जर 20W', 'sd-usbc-fast-charger-20w', 'Zaff Tech', '1 pc', 1800, true, 'tech-gadgets', 79900, 49900, 'zaff-fresh-godown'),
  ('ZAF-SD-TG-02', null, 'Wireless Earbuds TWS', 'वायरलेस ईयरबड्स', 'sd-wireless-earbuds-tws', 'Zaff Tech', '1 pc', 1800, true, 'tech-gadgets', 199900, 129900, 'zaff-fresh-godown'),
  ('ZAF-SD-TG-03', null, 'Braided USB-C Cable 1 m', 'ब्रैडेड यूएसबी-सी केबल 1 मी', 'sd-braided-usbc-cable-1m', 'Zaff Tech', '1 m', 1800, true, 'tech-gadgets', 34900, 19900, 'zaff-fresh-godown'),
  -- Hardware
  ('ZAF-SD-HW-01', null, 'Steel Screwdriver Set (6 pc)', 'स्टील स्क्रूड्राइवर सेट 6 पीस', 'sd-steel-screwdriver-set-6', 'Zaff Hardware', '6 pc', 1800, true, 'hardware', 49900, 29900, 'zaff-fresh-godown'),
  ('ZAF-SD-HW-02', null, 'Insulation Tape (Pack of 2)', 'इंसुलेशन टेप 2 पीस', 'sd-insulation-tape-2', 'Zaff Hardware', '2 pc', 1800, true, 'hardware', 7900, 4900, 'zaff-fresh-godown'),
  ('ZAF-SD-HW-03', null, 'Wall Hanging Hook (Pack of 5)', 'वॉल हुक 5 पीस', 'sd-wall-hook-5', 'Zaff Hardware', '5 pc', 1800, true, 'hardware', 15900, 9900, 'zaff-fresh-godown'),
  -- Gifts
  ('ZAF-SD-GF-01', null, 'Dry Fruit Gift Hamper 500 g', 'ड्राई फ्रूट गिफ्ट हैम्पर 500 ग्राम', 'sd-dry-fruit-gift-hamper-500g', 'Zaff Gifts', '500 g', 500, true, 'gifts', 89900, 69900, 'zaff-fresh-godown'),
  ('ZAF-SD-GF-02', null, 'Scented Candle Jar', 'सुगंधित कैंडल जार', 'sd-scented-candle-jar', 'Zaff Gifts', '1 pc', 1800, true, 'gifts', 44900, 29900, 'zaff-fresh-godown'),
  ('ZAF-SD-GF-03', null, 'Greeting Card + Chocolate', 'ग्रीटिंग कार्ड + चॉकलेट', 'sd-card-chocolate-combo', 'Zaff Gifts', '1 combo', 1800, true, 'gifts', 22900, 14900, 'zaff-fresh-godown'),
  -- Men''s Fashion
  ('ZAF-SD-MF-01', null, 'Cotton Crew T-Shirt', 'कॉटन टी-शर्ट', 'sd-mens-cotton-tshirt', 'Zaff Fashion', '1 pc', 500, true, 'mens-fashion', 59900, 39900, 'zaff-fresh-godown'),
  ('ZAF-SD-MF-02', null, 'Slim Fit Denim Jeans', 'स्लिम फिट डेनिम जींस', 'sd-mens-slim-denim-jeans', 'Zaff Fashion', '1 pc', 500, true, 'mens-fashion', 149900, 99900, 'zaff-fresh-godown'),
  ('ZAF-SD-MF-03', null, 'Formal Full-Sleeve Shirt', 'फॉर्मल फुल-स्लीव शर्ट', 'sd-mens-formal-shirt', 'Zaff Fashion', '1 pc', 500, true, 'mens-fashion', 99900, 69900, 'zaff-fresh-godown'),
  -- Kitchen & Cookware
  ('ZAF-SD-KC-01', null, 'Non-Stick Frying Pan 24 cm', 'नॉन-स्टिक फ्राइंग पैन 24 सेमी', 'sd-nonstick-frying-pan-24', 'Zaff Kitchen', '1 pc', 1800, true, 'kitchen-cookware', 89900, 59900, 'zaff-fresh-godown'),
  ('ZAF-SD-KC-02', null, 'Stainless Steel Kadhai 2 L', 'स्टील कढ़ाई 2 लीटर', 'sd-steel-kadhai-2l', 'Zaff Kitchen', '2 L', 1800, true, 'kitchen-cookware', 119900, 79900, 'zaff-fresh-godown'),
  ('ZAF-SD-KC-03', null, 'Silicone Spatula Set (3 pc)', 'सिलिकॉन स्पैचुला सेट 3 पीस', 'sd-silicone-spatula-3', 'Zaff Kitchen', '3 pc', 1800, true, 'kitchen-cookware', 39900, 24900, 'zaff-fresh-godown'),
  -- Study & Books
  ('ZAF-SD-ST-01', null, 'A4 Notebook (6 Pack)', 'A4 नोटबुक 6 पैक', 'sd-a4-notebook-6', 'Zaff Study', '6 pc', 1800, true, 'study-books', 39900, 29900, 'zaff-fresh-godown'),
  ('ZAF-SD-ST-02', null, 'Gel Pen Set (10 Pack)', 'जेल पेन सेट 10 पीस', 'sd-gel-pen-10', 'Zaff Study', '10 pc', 1800, true, 'study-books', 14900, 9900, 'zaff-fresh-godown'),
  ('ZAF-SD-ST-03', null, 'Highlighter Set (5 pc)', 'हाइलाइटर सेट 5 पीस', 'sd-highlighter-5', 'Zaff Study', '5 pc', 1800, true, 'study-books', 19900, 12900, 'zaff-fresh-godown'),
  -- Toys & Games
  ('ZAF-SD-TY-01', null, 'Building Blocks (100 pc)', 'बिल्डिंग ब्लॉक्स 100 पीस', 'sd-building-blocks-100', 'Zaff Toys', '100 pc', 1800, true, 'toys-games', 79900, 49900, 'zaff-fresh-godown'),
  ('ZAF-SD-TY-02', null, 'Remote Control Car', 'रिमोट कंट्रोल कार', 'sd-remote-control-car', 'Zaff Toys', '1 pc', 1800, true, 'toys-games', 129900, 89900, 'zaff-fresh-godown'),
  ('ZAF-SD-TY-03', null, 'Jigsaw Puzzle (500 pc)', 'जिगसॉ पज़ल 500 पीस', 'sd-jigsaw-puzzle-500', 'Zaff Toys', '1 pc', 1800, true, 'toys-games', 49900, 29900, 'zaff-fresh-godown')
),
prod AS (
  INSERT INTO public.products (sku, barcode, name, hi_name, slug, brand, unit_label, gst_bps, is_veg, source_system, category_id)
  SELECT i.sku, i.barcode, i.name, i.hi_name, i.slug, i.brand, i.unit_label, i.gst_bps, i.is_veg, 'same-day-seed', c.id
    FROM incoming i JOIN public.categories c ON c.slug = i.cat_slug
  ON CONFLICT (sku) DO UPDATE SET
    name = EXCLUDED.name,
    hi_name = COALESCE(EXCLUDED.hi_name, public.products.hi_name),
    brand = COALESCE(EXCLUDED.brand, public.products.brand),
    unit_label = EXCLUDED.unit_label,
    gst_bps = EXCLUDED.gst_bps,
    is_veg = EXCLUDED.is_veg,
    category_id = EXCLUDED.category_id,
    updated_at = now()
  RETURNING id, sku
),
listed AS (
  INSERT INTO public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)
  SELECT s.id, pr.id, i.mrp_paise, i.price_paise, true
    FROM incoming i
    JOIN public.stores s ON s.slug = i.store_slug
    JOIN prod pr ON pr.sku = i.sku
  ON CONFLICT (store_id, product_id) DO UPDATE SET
    mrp_paise = EXCLUDED.mrp_paise,
    selling_price_paise = EXCLUDED.selling_price_paise,
    is_available = true,
    updated_at = now()
  RETURNING id, store_id
)
INSERT INTO public.inventory (store_product_id, store_id, on_hand_qty, low_stock_threshold)
SELECT l.id, l.store_id, 24, 5 FROM listed l
ON CONFLICT (store_product_id) DO NOTHING;
