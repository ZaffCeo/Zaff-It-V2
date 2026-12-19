-- 163 — the grocery shelf: 35 SKUs from the operator sheet
--
-- Generated from `scripts/catalogue/skus.csv` by the same rules
-- `scripts/catalogue/ingest-catalog.mjs` applies, in one set-based statement:
-- products key on sku, listings on (store_id, product_id), inventory is seeded
-- only when a listing is created (a re-run must never reset a stock count the
-- shop has since changed). Rupees from the sheet are integer paise here.
--
-- Seven rows of the sheet were dropped before this ran because those SKUs already
-- exist (Amul butter, Aashirvaad atta, India Gate rice, Tata salt, Fortune oil,
-- Parle-G, Surf Excel) — the catalogue keys on sku, so a second SKU for the same
-- packet would have shown the customer the same product twice.

-- ## Which shop these go on (and why it changed)
--
-- The sheet named three shop slugs and this file listed each SKU into one of them,
-- which is how a shop with eighteen lines came to be handed another fourteen: the
-- free-tier cap (`plan_sku_limit`, 30) refused it, and because one statement lists
-- every row, the whole file failed — for as long as it has existed. Nothing in this
-- file has ever applied.
--
-- The three shops were seed storefronts. `135_demo_sellers_out.sql` retired them and
-- moved their shelves into one house shop, `zaff-fresh-godown`, which is the
-- platform's own dark store and — since 194 — carries no subscription and no SKU
-- cap. Spreading our own catalogue over three fictional shopfronts only to merge it
-- back again is churn with a failure mode, so every row now lands on the one shelf
-- that will actually sell it. No price, name or pack changed.

WITH incoming(sku, barcode, name, hi_name, slug, brand, unit_label, gst_bps, is_veg, cat_slug, mrp_paise, price_paise, store_slug) AS (
  VALUES
  ('ZAF-MILK-004', null, 'Amul Gold Full Cream Milk', 'अमूल गोल्ड दूध 500 मिली', 'amul-gold-full-cream-milk-500-ml', 'Amul', '500 ml', 0, true, 'dairy-breakfast', 3600, 3500, 'zaff-fresh-godown'),
  ('ZAF-MILK-005', null, 'Mother Dairy Classic Curd', 'मदर डेयरी दही 400 ग्राम', 'mother-dairy-classic-curd-400-g', 'Mother Dairy', '400 g', 0, true, 'dairy-breakfast', 4000, 3800, 'zaff-fresh-godown'),
  ('ZAF-MILK-006', null, 'Amul Masti Dahi', 'अमूल मस्ती दही 500 ग्राम', 'amul-masti-dahi-500-g', 'Amul', '500 g', 0, true, 'dairy-breakfast', 4500, 4300, 'zaff-fresh-godown'),
  ('ZAF-MILK-007', null, 'Nestle Everyday Dairy Whitener', 'नेस्ले एवरीडे 400 ग्राम', 'nestle-everyday-dairy-whitener-400-g', 'Nestle', '400 g', 500, true, 'dairy-breakfast', 25500, 24200, 'zaff-fresh-godown'),
  ('ZAF-EGG-001', null, 'Farm Fresh Brown Eggs (6 pc)', 'फार्म अंडे 6 पीस', 'farm-fresh-brown-eggs-6-pc-6-pc', 'Local Farm', '6 pc', 0, false, 'dairy-breakfast', 6000, 5600, 'zaff-fresh-godown'),
  ('ZAF-BREAD-001', null, 'Makrana Bakery Milk Bread', 'मकराना बेकरी ब्रेड 400 ग्राम', 'makrana-bakery-milk-bread-400-g', 'Makrana Bakery', '400 g', 500, true, 'dairy-breakfast', 4000, 3800, 'zaff-fresh-godown'),
  ('ZAF-STA-004', null, 'Tata Sampann Toor Dal', 'टाटा तूर दाल 1 किलो', 'tata-sampann-toor-dal-1-kg', 'Tata', '1 kg', 0, true, 'atta-rice-dal', 18500, 17200, 'zaff-fresh-godown'),
  ('ZAF-STA-005', null, 'Tata Sampann Chana Dal', 'टाटा चना दाल 1 किलो', 'tata-sampann-chana-dal-1-kg', 'Tata', '1 kg', 0, true, 'atta-rice-dal', 12000, 11200, 'zaff-fresh-godown'),
  ('ZAF-STA-006', null, 'Uttam Sugar', 'उत्तम चीनी 1 किलो', 'uttam-sugar-1-kg', 'Uttam', '1 kg', 500, true, 'atta-rice-dal', 5200, 4800, 'zaff-fresh-godown'),
  ('ZAF-STA-008', null, 'Madhur Refined Sugar 5 kg', 'मधुर चीनी 5 किलो', 'madhur-refined-sugar-5-kg-5-kg', 'Madhur', '5 kg', 500, true, 'atta-rice-dal', 27500, 24900, 'zaff-fresh-godown'),
  ('ZAF-OIL-003', null, 'Saffola Gold Blended Oil 1 L', 'सैफोला गोल्ड तेल 1 लीटर', 'saffola-gold-blended-oil-1-l-1-l', 'Saffola', '1 L', 500, true, 'oils-masala', 21000, 18900, 'zaff-fresh-godown'),
  ('ZAF-OIL-004', null, 'Mustard Oil Kachi Ghani 1 L', 'सरसों तेल कच्ची घानी 1 लीटर', 'mustard-oil-kachi-ghani-1-l-1-l', 'Engine Brand', '1 L', 500, true, 'oils-masala', 17500, 15800, 'zaff-fresh-godown'),
  ('ZAF-MAS-001', null, 'Everest Turmeric Powder', 'एवरेस्ट हल्दी 100 ग्राम', 'everest-turmeric-powder-100-g', 'Everest', '100 g', 500, true, 'oils-masala', 4200, 3800, 'zaff-fresh-godown'),
  ('ZAF-MAS-002', null, 'MDH Deggi Mirch', 'एमडीएच देगी मिर्च 100 ग्राम', 'mdh-deggi-mirch-100-g', 'MDH', '100 g', 500, true, 'oils-masala', 5500, 4900, 'zaff-fresh-godown'),
  ('ZAF-MAS-003', null, 'Catch Coriander Powder', 'कैच धनिया पाउडर 100 ग्राम', 'catch-coriander-powder-100-g', 'Catch', '100 g', 500, true, 'oils-masala', 4000, 3600, 'zaff-fresh-godown'),
  ('ZAF-MAS-004', null, 'Tata Tea Gold Leaf', 'टाटा टी गोल्ड 500 ग्राम', 'tata-tea-gold-leaf-500-g', 'Tata Tea', '500 g', 500, true, 'oils-masala', 29500, 27500, 'zaff-fresh-godown'),
  ('ZAF-SNK-002', null, 'Maggi 2-Minute Masala Noodles 70 g', 'मैगी मसाला नूडल्स 70 ग्राम', 'maggi-2-minute-masala-noodles-70-g-70-g', 'Maggi', '70 g', 1800, true, 'snacks-biscuits', 1400, 1400, 'zaff-fresh-godown'),
  ('ZAF-SNK-003', null, 'Maggi 2-Minute Masala Noodles 8 Pack', 'मैगी 8 पैक', 'maggi-2-minute-masala-noodles-8-pack-8-x-70-g', 'Maggi', '8 x 70 g', 1800, true, 'snacks-biscuits', 11200, 10400, 'zaff-fresh-godown'),
  ('ZAF-SNK-004', null, 'Lays Classic Salted Chips', 'लेज़ क्लासिक 52 ग्राम', 'lays-classic-salted-chips-52-g', 'Lays', '52 g', 1800, true, 'snacks-biscuits', 2000, 2000, 'zaff-fresh-godown'),
  ('ZAF-SNK-005', null, 'Kurkure Masala Munch', 'कुरकुरे मसाला 90 ग्राम', 'kurkure-masala-munch-90-g', 'Kurkure', '90 g', 1800, true, 'snacks-biscuits', 2000, 2000, 'zaff-fresh-godown'),
  ('ZAF-SNK-006', null, 'Britannia Good Day Cashew', 'ब्रिटानिया गुड डे 200 ग्राम', 'britannia-good-day-cashew-200-g', 'Britannia', '200 g', 1800, true, 'snacks-biscuits', 4500, 4200, 'zaff-fresh-godown'),
  ('ZAF-SNK-007', null, 'Haldiram Bhujia', 'हल्दीराम भुजिया 200 ग्राम', 'haldiram-bhujia-200-g', 'Haldiram', '200 g', 1800, true, 'snacks-biscuits', 6000, 5500, 'zaff-fresh-godown'),
  ('ZAF-SNK-008', null, 'Parle Monaco Salted Biscuits', 'पारले मोनाको 200 ग्राम', 'parle-monaco-salted-biscuits-200-g', 'Parle', '200 g', 1800, true, 'snacks-biscuits', 3000, 2800, 'zaff-fresh-godown'),
  ('ZAF-HHD-002', null, 'Vim Dishwash Bar 300 g', 'विम बार 300 ग्राम', 'vim-dishwash-bar-300-g-300-g', 'Vim', '300 g', 1800, true, 'household-cleaning', 3000, 2800, 'zaff-fresh-godown'),
  ('ZAF-HHD-003', null, 'Colgate Strong Teeth 200 g', 'कोलगेट 200 ग्राम', 'colgate-strong-teeth-200-g-200-g', 'Colgate', '200 g', 1800, true, 'household-cleaning', 10500, 9500, 'zaff-fresh-godown'),
  ('ZAF-HHD-004', null, 'Lifebuoy Total Soap 125 g', 'लाइफबॉय साबुन 125 ग्राम', 'lifebuoy-total-soap-125-g-125-g', 'Lifebuoy', '125 g', 1800, true, 'household-cleaning', 3500, 3200, 'zaff-fresh-godown'),
  ('ZAF-HHD-005', null, 'Harpic Power Plus Toilet Cleaner 500 ml', 'हार्पिक 500 मिली', 'harpic-power-plus-toilet-cleaner-500-ml-500-ml', 'Harpic', '500 ml', 1800, true, 'household-cleaning', 9900, 9200, 'zaff-fresh-godown'),
  ('ZAF-HHD-006', null, 'Good Knight Gold Flash Refill', 'गुड नाइट रिफिल', 'good-knight-gold-flash-refill-45-ml', 'Good Knight', '45 ml', 1800, true, 'household-cleaning', 7800, 7200, 'zaff-fresh-godown'),
  ('ZAF-FRT-009', null, 'Tomato Hybrid', 'टमाटर 500 ग्राम', 'tomato-hybrid-500-g', 'ZAFF Fresh', '500 g', 0, true, 'fruits-veggies', 3200, 2900, 'zaff-fresh-godown'),
  ('ZAF-FRT-010', null, 'Potato (Aloo)', 'आलू 1 किलो', 'potato-aloo-1-kg', 'ZAFF Fresh', '1 kg', 0, true, 'fruits-veggies', 3800, 3400, 'zaff-fresh-godown'),
  ('ZAF-FRT-011', null, 'Onion (Pyaz)', 'प्याज़ 1 किलो', 'onion-pyaz-1-kg', 'ZAFF Fresh', '1 kg', 0, true, 'fruits-veggies', 4200, 3800, 'zaff-fresh-godown'),
  ('ZAF-FRT-012', null, 'Coriander Bunch (Dhaniya)', 'धनिया गड्डी', 'coriander-bunch-dhaniya-100-g', 'ZAFF Fresh', '100 g', 0, true, 'fruits-veggies', 1500, 1200, 'zaff-fresh-godown'),
  ('ZAF-FRT-013', null, 'Green Chilli (Hari Mirch)', 'हरी मिर्च 100 ग्राम', 'green-chilli-hari-mirch-100-g', 'ZAFF Fresh', '100 g', 0, true, 'fruits-veggies', 1200, 1000, 'zaff-fresh-godown'),
  ('ZAF-FRT-014', null, 'Spinach Bunch (Palak)', 'पालक गड्डी', 'spinach-bunch-palak-250-g', 'ZAFF Fresh', '250 g', 0, true, 'fruits-veggies', 2500, 2200, 'zaff-fresh-godown'),
  ('ZAF-FRT-015', null, 'Cucumber (Kheera)', 'खीरा 500 ग्राम', 'cucumber-kheera-500-g', 'ZAFF Fresh', '500 g', 0, true, 'fruits-veggies', 2800, 2400, 'zaff-fresh-godown')
),
prod AS (
  INSERT INTO public.products (sku, barcode, name, hi_name, slug, brand, unit_label, gst_bps, is_veg, source_system, category_id)
  SELECT i.sku, i.barcode, i.name, i.hi_name, i.slug, i.brand, i.unit_label, i.gst_bps, i.is_veg, 'operator-sheet', c.id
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
