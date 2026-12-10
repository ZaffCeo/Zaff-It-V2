-- ============================================================================
-- 100_loose_pantry_intake.sql — the founder's loose / unbranded catalogue
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- Everything on Zaff It's shelves used to be either a founder photograph of a
-- fruit or an Open Food Facts record with a barcode. The town's actual kirana
-- trade is neither: it is **loose** — poha, besan, moong dal, gud, jeera,
-- mathania mirch, sendha namak, sold by weight out of a sack and weighed into a
-- pouch at the counter. None of it has a barcode, a brand or a manufacturer, so
-- none of it could come from OFF, and none of it may be invented.
--
-- The founder photographed exactly this catalogue (Drive:
-- "ZAFF-IT-Loose-Products-Catalog"): 40 SKUs, 40 studio thumbnails and 52 PDP
-- shots on #F8F6F1 — the same pedestal colour the app already draws product
-- cards on. This migration is that catalogue turned into rows.
--
-- ── WHAT IS SEEDED ─────────────────────────────────────────────────────────
-- 37 of the 40 SKUs, every pack size as its own product (a 250 g and a 1 kg
-- pouch are two products, not one product with a dropdown) — 102 rows in all. The
-- three skipped SKUs are onion, potato and tomato: 099 already carries them at
-- the same godown, and a second listing of the same onion at the same shop is a
-- duplicate, not an assortment.
--
--   * 5 produce SKUs (04–08)                    → Fruits & Veggies,     zaff-fresh-godown
--   * 15 atta / dal / rice / sugar SKUs         → Atta, Rice & Dal,     kirana
--     (09–20, plus peanuts 27, til 31, sabudana 32)
--   * 6 whole-spice SKUs (21–26)                → Edible Oils & Masala, kirana
--   * 7 namkeen & dry-fruit SKUs (28–30, 33–36) → Snacks & Biscuits,    kirana
--   * 4 dairy & pooja SKUs (37–40)              → Dairy & Breakfast,    kirana
--
-- ── WHAT IS *NOT* HERE ─────────────────────────────────────────────────────
-- No MRP. A loose item has no printed maximum price, so `mrp_paise` equals the
-- selling price: the card shows a price and no discount badge. Inventing a
-- "₹90 → ₹75, 17% OFF" for a sack of jeera would be a fabricated claim about a
-- price that does not exist — the same class of error as a fabricated barcode.
--
-- No barcodes, no brand beyond the shop's own, no nutrition panel, no HSN guess.
-- `is_veg` is true because this catalogue is (no SKU here is non-veg).
--
-- ── PRICES ─────────────────────────────────────────────────────────────────
-- Opening prices for these two stores, in paise, same convention as 018/099:
-- what the shop charges today. The merchant inventory screen is where they are
-- corrected as the mandi and the mill rate move. Small packs carry the usual
-- small-pack premium (500 g of jeera is not half a kilo price) — that is how the
-- shop already prices.
--
-- ── IMAGES ─────────────────────────────────────────────────────────────────
-- `loose_intake.image` is the bundled asset under `apps/mobile/assets/loose/`
-- (400×400 WebP, q86, 588 KB total). It is deliberately not written to
-- `products.image_url`: that column means "the seller uploaded this to storage",
-- and these ship inside the app bundle. `catalogueArt.ts` maps a product name to
-- that file, and a parity test proves every row seeded here reaches its own
-- photograph.
--
-- Idempotent: every insert is guarded by slug/id, prices only insert where the
-- store product does not exist yet, and nothing is ever updated or deleted.
-- ============================================================================

-- A temp table, not a permanent staging table: this file has to be runnable on a
-- production database without leaving anything behind.
create temp table if not exists loose_intake (
  seq int primary key,
  id uuid not null,
  sku text not null,
  slug text not null,
  name text not null,
  category_id uuid not null,
  unit_label text not null,
  hi_name text not null,
  description text not null,
  store_slug text not null,
  image text not null,
  price_paise int not null,
  on_hand int not null
);

insert into loose_intake (seq, id, sku, slug, name, category_id, unit_label, hi_name, description, store_slug, image, price_paise, on_hand)
values
  (1, '77777777-7777-4777-8777-000000000001', 'ZAF-LSE-004-100G250G', 'loose-04-green-chilli-lemon-combo-100g250g', 'Green Chilli & Lemon Combo (Hari Mirch + Nimbu)', '44444444-4444-4444-8444-444444444406', '100 g + 250 g', 'hari mirch nimbu', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '04-green-chilli-lemon-combo', 3500, 40),
  (2, '77777777-7777-4777-8777-000000000002', 'ZAF-LSE-004-250GCOMBO', 'loose-04-green-chilli-lemon-combo-250gcombo', 'Green Chilli & Lemon Combo (Hari Mirch + Nimbu)', '44444444-4444-4444-8444-444444444406', '250 g Combo', 'hari mirch nimbu', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '04-green-chilli-lemon-combo', 5500, 25),
  (3, '77777777-7777-4777-8777-000000000003', 'ZAF-LSE-005-100G100G', 'loose-05-ginger-garlic-combo-100g100g', 'Fresh Ginger & Garlic (Adrak + Lehsun)', '44444444-4444-4444-8444-444444444406', '100 g + 100 g', 'adrak lehsun', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '05-ginger-garlic-combo', 4500, 35),
  (4, '77777777-7777-4777-8777-000000000004', 'ZAF-LSE-005-250G250G', 'loose-05-ginger-garlic-combo-250g250g', 'Fresh Ginger & Garlic (Adrak + Lehsun)', '44444444-4444-4444-8444-444444444406', '250 g + 250 g', 'adrak lehsun', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '05-ginger-garlic-combo', 9500, 20),
  (5, '77777777-7777-4777-8777-000000000005', 'ZAF-LSE-006-100GBUNCH', 'loose-06-coriander-mint-dhaniya-pudina-100gbunch', 'Fresh Coriander & Mint (Hara Dhaniya + Pudina)', '44444444-4444-4444-8444-444444444406', '100 g Bunch', 'dhaniya pudina', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '06-coriander-mint-dhaniya-pudina', 1500, 50),
  (6, '77777777-7777-4777-8777-000000000006', 'ZAF-LSE-006-200G', 'loose-06-coriander-mint-dhaniya-pudina-200g', 'Fresh Coriander & Mint (Hara Dhaniya + Pudina)', '44444444-4444-4444-8444-444444444406', '200 g', 'dhaniya pudina', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '06-coriander-mint-dhaniya-pudina', 2500, 30),
  (7, '77777777-7777-4777-8777-000000000007', 'ZAF-LSE-007-250G', 'loose-07-cluster-beans-gawar-phali-250g', 'Fresh Cluster Beans (Gawar Phali)', '44444444-4444-4444-8444-444444444406', '250 g', 'gwar phali', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '07-cluster-beans-gawar-phali', 2500, 25),
  (8, '77777777-7777-4777-8777-000000000008', 'ZAF-LSE-007-500G', 'loose-07-cluster-beans-gawar-phali-500g', 'Fresh Cluster Beans (Gawar Phali)', '44444444-4444-4444-8444-444444444406', '500 g', 'gwar phali', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '07-cluster-beans-gawar-phali', 4500, 20),
  (9, '77777777-7777-4777-8777-000000000009', 'ZAF-LSE-008-250G', 'loose-08-round-gourd-tinda-250g', 'Fresh Indian Round Gourd (Tinda)', '44444444-4444-4444-8444-444444444406', '250 g', 'tinda', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '08-round-gourd-tinda', 2500, 20),
  (10, '77777777-7777-4777-8777-000000000010', 'ZAF-LSE-008-500G', 'loose-08-round-gourd-tinda-500g', 'Fresh Indian Round Gourd (Tinda)', '44444444-4444-4444-8444-444444444406', '500 g', 'tinda', 'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock', 'zaff-fresh-godown', '08-round-gourd-tinda', 4500, 15),
  (11, '77777777-7777-4777-8777-000000000011', 'ZAF-LSE-009-1KG', 'loose-09-chakki-wheat-atta-1kg', 'Chakki Fresh Wheat Atta (Gehu Atta)', '44444444-4444-4444-8444-444444444402', '1 kg', 'gehu atta', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '09-chakki-wheat-atta', 5500, 60),
  (12, '77777777-7777-4777-8777-000000000012', 'ZAF-LSE-009-5KG', 'loose-09-chakki-wheat-atta-5kg', 'Chakki Fresh Wheat Atta (Gehu Atta)', '44444444-4444-4444-8444-444444444402', '5 kg', 'gehu atta', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '09-chakki-wheat-atta', 26500, 25),
  (13, '77777777-7777-4777-8777-000000000013', 'ZAF-LSE-009-10KG', 'loose-09-chakki-wheat-atta-10kg', 'Chakki Fresh Wheat Atta (Gehu Atta)', '44444444-4444-4444-8444-444444444402', '10 kg', 'gehu atta', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '09-chakki-wheat-atta', 52000, 12),
  (14, '77777777-7777-4777-8777-000000000014', 'ZAF-LSE-010-500G', 'loose-10-rajasthani-bajra-atta-500g', 'Rajasthani Bajra Atta (Pearl Millet Flour)', '44444444-4444-4444-8444-444444444402', '500 g', 'bajra atta', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '10-rajasthani-bajra-atta', 4000, 40),
  (15, '77777777-7777-4777-8777-000000000015', 'ZAF-LSE-010-1KG', 'loose-10-rajasthani-bajra-atta-1kg', 'Rajasthani Bajra Atta (Pearl Millet Flour)', '44444444-4444-4444-8444-444444444402', '1 kg', 'bajra atta', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '10-rajasthani-bajra-atta', 7500, 30),
  (16, '77777777-7777-4777-8777-000000000016', 'ZAF-LSE-010-2KG', 'loose-10-rajasthani-bajra-atta-2kg', 'Rajasthani Bajra Atta (Pearl Millet Flour)', '44444444-4444-4444-8444-444444444402', '2 kg', 'bajra atta', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '10-rajasthani-bajra-atta', 14500, 15),
  (17, '77777777-7777-4777-8777-000000000017', 'ZAF-LSE-011-250G', 'loose-11-pure-chana-besan-250g', 'Pure Chana Besan (Gram Flour)', '44444444-4444-4444-8444-444444444402', '250 g', 'besan', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '11-pure-chana-besan', 3500, 40),
  (18, '77777777-7777-4777-8777-000000000018', 'ZAF-LSE-011-500G', 'loose-11-pure-chana-besan-500g', 'Pure Chana Besan (Gram Flour)', '44444444-4444-4444-8444-444444444402', '500 g', 'besan', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '11-pure-chana-besan', 6500, 25),
  (19, '77777777-7777-4777-8777-000000000019', 'ZAF-LSE-011-1KG', 'loose-11-pure-chana-besan-1kg', 'Pure Chana Besan (Gram Flour)', '44444444-4444-4444-8444-444444444402', '1 kg', 'besan', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '11-pure-chana-besan', 12000, 15),
  (20, '77777777-7777-4777-8777-000000000020', 'ZAF-LSE-012-250G', 'loose-12-poha-flattened-rice-250g', 'Thick Poha (Flattened Rice)', '44444444-4444-4444-8444-444444444402', '250 g', 'poha', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '12-poha-flattened-rice', 2500, 50),
  (21, '77777777-7777-4777-8777-000000000021', 'ZAF-LSE-012-500G', 'loose-12-poha-flattened-rice-500g', 'Thick Poha (Flattened Rice)', '44444444-4444-4444-8444-444444444402', '500 g', 'poha', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '12-poha-flattened-rice', 4500, 35),
  (22, '77777777-7777-4777-8777-000000000022', 'ZAF-LSE-012-1KG', 'loose-12-poha-flattened-rice-1kg', 'Thick Poha (Flattened Rice)', '44444444-4444-4444-8444-444444444402', '1 kg', 'poha', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '12-poha-flattened-rice', 8500, 20),
  (23, '77777777-7777-4777-8777-000000000023', 'ZAF-LSE-013-250G', 'loose-13-moong-dal-dhuli-250g', 'Moong Dal Dhuli (Split Yellow Moong)', '44444444-4444-4444-8444-444444444402', '250 g', 'moong dal dhuli', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '13-moong-dal-dhuli', 4500, 35),
  (24, '77777777-7777-4777-8777-000000000024', 'ZAF-LSE-013-500G', 'loose-13-moong-dal-dhuli-500g', 'Moong Dal Dhuli (Split Yellow Moong)', '44444444-4444-4444-8444-444444444402', '500 g', 'moong dal dhuli', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '13-moong-dal-dhuli', 8800, 25),
  (25, '77777777-7777-4777-8777-000000000025', 'ZAF-LSE-013-1KG', 'loose-13-moong-dal-dhuli-1kg', 'Moong Dal Dhuli (Split Yellow Moong)', '44444444-4444-4444-8444-444444444402', '1 kg', 'moong dal dhuli', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '13-moong-dal-dhuli', 17000, 15),
  (26, '77777777-7777-4777-8777-000000000026', 'ZAF-LSE-014-250G', 'loose-14-moong-dal-chilka-250g', 'Moong Dal Chilka (Split Green Moong)', '44444444-4444-4444-8444-444444444402', '250 g', 'moong dal chilka', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '14-moong-dal-chilka', 4200, 30),
  (27, '77777777-7777-4777-8777-000000000027', 'ZAF-LSE-014-500G', 'loose-14-moong-dal-chilka-500g', 'Moong Dal Chilka (Split Green Moong)', '44444444-4444-4444-8444-444444444402', '500 g', 'moong dal chilka', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '14-moong-dal-chilka', 8200, 20),
  (28, '77777777-7777-4777-8777-000000000028', 'ZAF-LSE-014-1KG', 'loose-14-moong-dal-chilka-1kg', 'Moong Dal Chilka (Split Green Moong)', '44444444-4444-4444-8444-444444444402', '1 kg', 'moong dal chilka', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '14-moong-dal-chilka', 16000, 12),
  (29, '77777777-7777-4777-8777-000000000029', 'ZAF-LSE-015-250G', 'loose-15-rajasthani-sabut-moth-250g', 'Rajasthani Sabut Moth (Whole Moth Bean)', '44444444-4444-4444-8444-444444444402', '250 g', 'moth', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '15-rajasthani-sabut-moth', 3500, 30),
  (30, '77777777-7777-4777-8777-000000000030', 'ZAF-LSE-015-500G', 'loose-15-rajasthani-sabut-moth-500g', 'Rajasthani Sabut Moth (Whole Moth Bean)', '44444444-4444-4444-8444-444444444402', '500 g', 'moth', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '15-rajasthani-sabut-moth', 6500, 20),
  (31, '77777777-7777-4777-8777-000000000031', 'ZAF-LSE-015-1KG', 'loose-15-rajasthani-sabut-moth-1kg', 'Rajasthani Sabut Moth (Whole Moth Bean)', '44444444-4444-4444-8444-444444444402', '1 kg', 'moth', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '15-rajasthani-sabut-moth', 12500, 12),
  (32, '77777777-7777-4777-8777-000000000032', 'ZAF-LSE-016-250G', 'loose-16-chana-dal-250g', 'Desi Chana Dal (Split Bengal Gram)', '44444444-4444-4444-8444-444444444402', '250 g', 'chana dal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '16-chana-dal', 3200, 35),
  (33, '77777777-7777-4777-8777-000000000033', 'ZAF-LSE-016-500G', 'loose-16-chana-dal-500g', 'Desi Chana Dal (Split Bengal Gram)', '44444444-4444-4444-8444-444444444402', '500 g', 'chana dal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '16-chana-dal', 6000, 25),
  (34, '77777777-7777-4777-8777-000000000034', 'ZAF-LSE-016-1KG', 'loose-16-chana-dal-1kg', 'Desi Chana Dal (Split Bengal Gram)', '44444444-4444-4444-8444-444444444402', '1 kg', 'chana dal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '16-chana-dal', 11500, 15),
  (35, '77777777-7777-4777-8777-000000000035', 'ZAF-LSE-017-500G', 'loose-17-aged-basmati-rice-loose-500g', 'Aged Long-Grain Basmati Rice (Loose)', '44444444-4444-4444-8444-444444444402', '500 g', 'basmati chawal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '17-aged-basmati-rice-loose', 9000, 30),
  (36, '77777777-7777-4777-8777-000000000036', 'ZAF-LSE-017-1KG', 'loose-17-aged-basmati-rice-loose-1kg', 'Aged Long-Grain Basmati Rice (Loose)', '44444444-4444-4444-8444-444444444402', '1 kg', 'basmati chawal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '17-aged-basmati-rice-loose', 17500, 20),
  (37, '77777777-7777-4777-8777-000000000037', 'ZAF-LSE-017-5KG', 'loose-17-aged-basmati-rice-loose-5kg', 'Aged Long-Grain Basmati Rice (Loose)', '44444444-4444-4444-8444-444444444402', '5 kg', 'basmati chawal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '17-aged-basmati-rice-loose', 85000, 8),
  (38, '77777777-7777-4777-8777-000000000038', 'ZAF-LSE-018-1KG', 'loose-18-parmal-kolam-daily-rice-1kg', 'Daily Parmal / Kolam Rice (Loose)', '44444444-4444-4444-8444-444444444402', '1 kg', 'parmal chawal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '18-parmal-kolam-daily-rice', 6200, 40),
  (39, '77777777-7777-4777-8777-000000000039', 'ZAF-LSE-018-5KG', 'loose-18-parmal-kolam-daily-rice-5kg', 'Daily Parmal / Kolam Rice (Loose)', '44444444-4444-4444-8444-444444444402', '5 kg', 'parmal chawal', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '18-parmal-kolam-daily-rice', 29500, 15),
  (40, '77777777-7777-4777-8777-000000000040', 'ZAF-LSE-019-500G', 'loose-19-crystal-sugar-cheeni-500g', 'Loose Crystal Sugar (Cheeni)', '44444444-4444-4444-8444-444444444402', '500 g', 'cheeni', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '19-crystal-sugar-cheeni', 2800, 50),
  (41, '77777777-7777-4777-8777-000000000041', 'ZAF-LSE-019-1KG', 'loose-19-crystal-sugar-cheeni-1kg', 'Loose Crystal Sugar (Cheeni)', '44444444-4444-4444-8444-444444444402', '1 kg', 'cheeni', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '19-crystal-sugar-cheeni', 5500, 35),
  (42, '77777777-7777-4777-8777-000000000042', 'ZAF-LSE-019-2KG', 'loose-19-crystal-sugar-cheeni-2kg', 'Loose Crystal Sugar (Cheeni)', '44444444-4444-4444-8444-444444444402', '2 kg', 'cheeni', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '19-crystal-sugar-cheeni', 10800, 20),
  (43, '77777777-7777-4777-8777-000000000043', 'ZAF-LSE-020-250G', 'loose-20-desi-gud-jaggery-250g', 'Natural Desi Gud (Jaggery Blocks)', '44444444-4444-4444-8444-444444444402', '250 g', 'gud', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '20-desi-gud-jaggery', 2500, 30),
  (44, '77777777-7777-4777-8777-000000000044', 'ZAF-LSE-020-500G', 'loose-20-desi-gud-jaggery-500g', 'Natural Desi Gud (Jaggery Blocks)', '44444444-4444-4444-8444-444444444402', '500 g', 'gud', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '20-desi-gud-jaggery', 4800, 20),
  (45, '77777777-7777-4777-8777-000000000045', 'ZAF-LSE-020-1KG', 'loose-20-desi-gud-jaggery-1kg', 'Natural Desi Gud (Jaggery Blocks)', '44444444-4444-4444-8444-444444444402', '1 kg', 'gud', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '20-desi-gud-jaggery', 9000, 12),
  (46, '77777777-7777-4777-8777-000000000046', 'ZAF-LSE-021-50G', 'loose-21-jeera-cumin-seeds-50g', 'Rajasthani Jeera (Whole Cumin Seeds)', '44444444-4444-4444-8444-444444444403', '50 g', 'jeera', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '21-jeera-cumin-seeds', 4500, 40),
  (47, '77777777-7777-4777-8777-000000000047', 'ZAF-LSE-021-100G', 'loose-21-jeera-cumin-seeds-100g', 'Rajasthani Jeera (Whole Cumin Seeds)', '44444444-4444-4444-8444-444444444403', '100 g', 'jeera', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '21-jeera-cumin-seeds', 8500, 30),
  (48, '77777777-7777-4777-8777-000000000048', 'ZAF-LSE-021-200G', 'loose-21-jeera-cumin-seeds-200g', 'Rajasthani Jeera (Whole Cumin Seeds)', '44444444-4444-4444-8444-444444444403', '200 g', 'jeera', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '21-jeera-cumin-seeds', 16500, 20),
  (49, '77777777-7777-4777-8777-000000000049', 'ZAF-LSE-021-500G', 'loose-21-jeera-cumin-seeds-500g', 'Rajasthani Jeera (Whole Cumin Seeds)', '44444444-4444-4444-8444-444444444403', '500 g', 'jeera', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '21-jeera-cumin-seeds', 40000, 10),
  (50, '77777777-7777-4777-8777-000000000050', 'ZAF-LSE-022-50G', 'loose-22-saunf-fennel-seeds-50g', 'Sweet Green Saunf (Fennel Seeds)', '44444444-4444-4444-8444-444444444403', '50 g', 'saunf', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '22-saunf-fennel-seeds', 2500, 40),
  (51, '77777777-7777-4777-8777-000000000051', 'ZAF-LSE-022-100G', 'loose-22-saunf-fennel-seeds-100g', 'Sweet Green Saunf (Fennel Seeds)', '44444444-4444-4444-8444-444444444403', '100 g', 'saunf', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '22-saunf-fennel-seeds', 4500, 30),
  (52, '77777777-7777-4777-8777-000000000052', 'ZAF-LSE-022-200G', 'loose-22-saunf-fennel-seeds-200g', 'Sweet Green Saunf (Fennel Seeds)', '44444444-4444-4444-8444-444444444403', '200 g', 'saunf', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '22-saunf-fennel-seeds', 8500, 20),
  (53, '77777777-7777-4777-8777-000000000053', 'ZAF-LSE-023-50G', 'loose-23-mathania-sabut-lal-mirch-50g', 'Mathania Sabut Lal Mirch (Whole Red Chillies)', '44444444-4444-4444-8444-444444444403', '50 g', 'mathania mirch', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '23-mathania-sabut-lal-mirch', 4000, 35),
  (54, '77777777-7777-4777-8777-000000000054', 'ZAF-LSE-023-100G', 'loose-23-mathania-sabut-lal-mirch-100g', 'Mathania Sabut Lal Mirch (Whole Red Chillies)', '44444444-4444-4444-8444-444444444403', '100 g', 'mathania mirch', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '23-mathania-sabut-lal-mirch', 7500, 25),
  (55, '77777777-7777-4777-8777-000000000055', 'ZAF-LSE-023-250G', 'loose-23-mathania-sabut-lal-mirch-250g', 'Mathania Sabut Lal Mirch (Whole Red Chillies)', '44444444-4444-4444-8444-444444444403', '250 g', 'mathania mirch', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '23-mathania-sabut-lal-mirch', 17500, 15),
  (56, '77777777-7777-4777-8777-000000000056', 'ZAF-LSE-024-25G', 'loose-24-nagauri-kasuri-methi-25g', 'Nagauri Kasuri Methi (Dried Fenugreek Leaves)', '44444444-4444-4444-8444-444444444403', '25 g', 'kasuri methi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '24-nagauri-kasuri-methi', 2500, 40),
  (57, '77777777-7777-4777-8777-000000000057', 'ZAF-LSE-024-50G', 'loose-24-nagauri-kasuri-methi-50g', 'Nagauri Kasuri Methi (Dried Fenugreek Leaves)', '44444444-4444-4444-8444-444444444403', '50 g', 'kasuri methi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '24-nagauri-kasuri-methi', 4500, 30),
  (58, '77777777-7777-4777-8777-000000000058', 'ZAF-LSE-024-100G', 'loose-24-nagauri-kasuri-methi-100g', 'Nagauri Kasuri Methi (Dried Fenugreek Leaves)', '44444444-4444-4444-8444-444444444403', '100 g', 'kasuri methi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '24-nagauri-kasuri-methi', 8500, 20),
  (59, '77777777-7777-4777-8777-000000000059', 'ZAF-LSE-025-50G', 'loose-25-rai-mustard-seeds-50g', 'Small Black Rai (Mustard Seeds)', '44444444-4444-4444-8444-444444444403', '50 g', 'rai', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '25-rai-mustard-seeds', 1800, 40),
  (60, '77777777-7777-4777-8777-000000000060', 'ZAF-LSE-025-100G', 'loose-25-rai-mustard-seeds-100g', 'Small Black Rai (Mustard Seeds)', '44444444-4444-4444-8444-444444444403', '100 g', 'rai', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '25-rai-mustard-seeds', 3200, 30),
  (61, '77777777-7777-4777-8777-000000000061', 'ZAF-LSE-025-200G', 'loose-25-rai-mustard-seeds-200g', 'Small Black Rai (Mustard Seeds)', '44444444-4444-4444-8444-444444444403', '200 g', 'rai', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '25-rai-mustard-seeds', 6000, 20),
  (62, '77777777-7777-4777-8777-000000000062', 'ZAF-LSE-026-50G', 'loose-26-kali-mirch-laung-50g', 'Kali Mirch & Laung (Black Pepper & Cloves)', '44444444-4444-4444-8444-444444444403', '50 g', 'kali mirch laung', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '26-kali-mirch-laung', 7500, 25),
  (63, '77777777-7777-4777-8777-000000000063', 'ZAF-LSE-026-100G', 'loose-26-kali-mirch-laung-100g', 'Kali Mirch & Laung (Black Pepper & Cloves)', '44444444-4444-4444-8444-444444444403', '100 g', 'kali mirch laung', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '26-kali-mirch-laung', 14500, 15),
  (64, '77777777-7777-4777-8777-000000000064', 'ZAF-LSE-027-250G', 'loose-27-mungfali-dana-peanuts-250g', 'Raw Peanuts (Mungfali Dana)', '44444444-4444-4444-8444-444444444402', '250 g', 'mungfali dana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '27-mungfali-dana-peanuts', 4500, 30),
  (65, '77777777-7777-4777-8777-000000000065', 'ZAF-LSE-027-500G', 'loose-27-mungfali-dana-peanuts-500g', 'Raw Peanuts (Mungfali Dana)', '44444444-4444-4444-8444-444444444402', '500 g', 'mungfali dana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '27-mungfali-dana-peanuts', 8500, 20),
  (66, '77777777-7777-4777-8777-000000000066', 'ZAF-LSE-027-1KG', 'loose-27-mungfali-dana-peanuts-1kg', 'Raw Peanuts (Mungfali Dana)', '44444444-4444-4444-8444-444444444402', '1 kg', 'mungfali dana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '27-mungfali-dana-peanuts', 16500, 12),
  (67, '77777777-7777-4777-8777-000000000067', 'ZAF-LSE-028-100G', 'loose-28-phool-makhana-100g', 'Phool Makhana (Lotus Seeds / Fox Nuts)', '44444444-4444-4444-8444-444444444404', '100 g', 'makhana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '28-phool-makhana', 9500, 20),
  (68, '77777777-7777-4777-8777-000000000068', 'ZAF-LSE-028-200G', 'loose-28-phool-makhana-200g', 'Phool Makhana (Lotus Seeds / Fox Nuts)', '44444444-4444-4444-8444-444444444404', '200 g', 'makhana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '28-phool-makhana', 18000, 12),
  (69, '77777777-7777-4777-8777-000000000069', 'ZAF-LSE-028-250G', 'loose-28-phool-makhana-250g', 'Phool Makhana (Lotus Seeds / Fox Nuts)', '44444444-4444-4444-8444-444444444404', '250 g', 'makhana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '28-phool-makhana', 22500, 10),
  (70, '77777777-7777-4777-8777-000000000070', 'ZAF-LSE-029-100G', 'loose-29-kishmish-badam-mix-100g', 'Kishmish & Badam (Raisins & Almonds)', '44444444-4444-4444-8444-444444444404', '100 g', 'kishmish badam', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '29-kishmish-badam-mix', 9500, 20),
  (71, '77777777-7777-4777-8777-000000000071', 'ZAF-LSE-029-250G', 'loose-29-kishmish-badam-mix-250g', 'Kishmish & Badam (Raisins & Almonds)', '44444444-4444-4444-8444-444444444404', '250 g', 'kishmish badam', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '29-kishmish-badam-mix', 23000, 12),
  (72, '77777777-7777-4777-8777-000000000072', 'ZAF-LSE-029-500G', 'loose-29-kishmish-badam-mix-500g', 'Kishmish & Badam (Raisins & Almonds)', '44444444-4444-4444-8444-444444444404', '500 g', 'kishmish badam', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '29-kishmish-badam-mix', 45000, 8),
  (73, '77777777-7777-4777-8777-000000000073', 'ZAF-LSE-030-100G', 'loose-30-kaju-tukda-cashews-100g', 'Kaju Tukda (Broken Cashews)', '44444444-4444-4444-8444-444444444404', '100 g', 'kaju tukda', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '30-kaju-tukda-cashews', 11000, 15),
  (74, '77777777-7777-4777-8777-000000000074', 'ZAF-LSE-030-250G', 'loose-30-kaju-tukda-cashews-250g', 'Kaju Tukda (Broken Cashews)', '44444444-4444-4444-8444-444444444404', '250 g', 'kaju tukda', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '30-kaju-tukda-cashews', 26500, 10),
  (75, '77777777-7777-4777-8777-000000000075', 'ZAF-LSE-030-500G', 'loose-30-kaju-tukda-cashews-500g', 'Kaju Tukda (Broken Cashews)', '44444444-4444-4444-8444-444444444404', '500 g', 'kaju tukda', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '30-kaju-tukda-cashews', 52000, 6),
  (76, '77777777-7777-4777-8777-000000000076', 'ZAF-LSE-031-100G', 'loose-31-safed-til-sesame-100g', 'Safed Til (White Sesame Seeds)', '44444444-4444-4444-8444-444444444402', '100 g', 'til', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '31-safed-til-sesame', 3500, 25),
  (77, '77777777-7777-4777-8777-000000000077', 'ZAF-LSE-031-250G', 'loose-31-safed-til-sesame-250g', 'Safed Til (White Sesame Seeds)', '44444444-4444-4444-8444-444444444402', '250 g', 'til', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '31-safed-til-sesame', 8000, 15),
  (78, '77777777-7777-4777-8777-000000000078', 'ZAF-LSE-031-500G', 'loose-31-safed-til-sesame-500g', 'Safed Til (White Sesame Seeds)', '44444444-4444-4444-8444-444444444402', '500 g', 'til', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '31-safed-til-sesame', 15500, 10),
  (79, '77777777-7777-4777-8777-000000000079', 'ZAF-LSE-032-250G', 'loose-32-sabudana-tapioca-pearls-250g', 'Medium Sabudana (Tapioca Pearls)', '44444444-4444-4444-8444-444444444402', '250 g', 'sabudana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '32-sabudana-tapioca-pearls', 4500, 25),
  (80, '77777777-7777-4777-8777-000000000080', 'ZAF-LSE-032-500G', 'loose-32-sabudana-tapioca-pearls-500g', 'Medium Sabudana (Tapioca Pearls)', '44444444-4444-4444-8444-444444444402', '500 g', 'sabudana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '32-sabudana-tapioca-pearls', 8500, 15),
  (81, '77777777-7777-4777-8777-000000000081', 'ZAF-LSE-032-1KG', 'loose-32-sabudana-tapioca-pearls-1kg', 'Medium Sabudana (Tapioca Pearls)', '44444444-4444-4444-8444-444444444402', '1 kg', 'sabudana', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '32-sabudana-tapioca-pearls', 16500, 10),
  (82, '77777777-7777-4777-8777-000000000082', 'ZAF-LSE-033-100G', 'loose-33-rajasthani-moong-mangodi-100g', 'Rajasthani Moong Mangodi (Sun-Dried Nuggets)', '44444444-4444-4444-8444-444444444404', '100 g', 'mangodi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '33-rajasthani-moong-mangodi', 4500, 30),
  (83, '77777777-7777-4777-8777-000000000083', 'ZAF-LSE-033-250G', 'loose-33-rajasthani-moong-mangodi-250g', 'Rajasthani Moong Mangodi (Sun-Dried Nuggets)', '44444444-4444-4444-8444-444444444404', '250 g', 'mangodi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '33-rajasthani-moong-mangodi', 10500, 20),
  (84, '77777777-7777-4777-8777-000000000084', 'ZAF-LSE-033-500G', 'loose-33-rajasthani-moong-mangodi-500g', 'Rajasthani Moong Mangodi (Sun-Dried Nuggets)', '44444444-4444-4444-8444-444444444404', '500 g', 'mangodi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '33-rajasthani-moong-mangodi', 20000, 12),
  (85, '77777777-7777-4777-8777-000000000085', 'ZAF-LSE-034-200G', 'loose-34-handmade-moong-urad-papad-200g', 'Handmade Rajasthani Moong-Urad Papad', '44444444-4444-4444-8444-444444444404', '200 g', 'papad', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '34-handmade-moong-urad-papad', 7000, 25),
  (86, '77777777-7777-4777-8777-000000000086', 'ZAF-LSE-034-400G', 'loose-34-handmade-moong-urad-papad-400g', 'Handmade Rajasthani Moong-Urad Papad', '44444444-4444-4444-8444-444444444404', '400 g', 'papad', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '34-handmade-moong-urad-papad', 13500, 15),
  (87, '77777777-7777-4777-8777-000000000087', 'ZAF-LSE-035-200G', 'loose-35-bikaneri-bhujia-loose-200g', 'Loose Bikaneri Bhujia Sev', '44444444-4444-4444-8444-444444444404', '200 g', 'bhujia', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '35-bikaneri-bhujia-loose', 5500, 25),
  (88, '77777777-7777-4777-8777-000000000088', 'ZAF-LSE-035-400G', 'loose-35-bikaneri-bhujia-loose-400g', 'Loose Bikaneri Bhujia Sev', '44444444-4444-4444-8444-444444444404', '400 g', 'bhujia', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '35-bikaneri-bhujia-loose', 10500, 15),
  (89, '77777777-7777-4777-8777-000000000089', 'ZAF-LSE-035-500G', 'loose-35-bikaneri-bhujia-loose-500g', 'Loose Bikaneri Bhujia Sev', '44444444-4444-4444-8444-444444444404', '500 g', 'bhujia', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '35-bikaneri-bhujia-loose', 13000, 12),
  (90, '77777777-7777-4777-8777-000000000090', 'ZAF-LSE-036-100G', 'loose-36-raita-boondi-loose-100g', 'Crisp Besan Raita Boondi (Loose)', '44444444-4444-4444-8444-444444444404', '100 g', 'boondi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '36-raita-boondi-loose', 3500, 25),
  (91, '77777777-7777-4777-8777-000000000091', 'ZAF-LSE-036-200G', 'loose-36-raita-boondi-loose-200g', 'Crisp Besan Raita Boondi (Loose)', '44444444-4444-4444-8444-444444444404', '200 g', 'boondi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '36-raita-boondi-loose', 6500, 15),
  (92, '77777777-7777-4777-8777-000000000092', 'ZAF-LSE-036-500G', 'loose-36-raita-boondi-loose-500g', 'Crisp Besan Raita Boondi (Loose)', '44444444-4444-4444-8444-444444444404', '500 g', 'boondi', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '36-raita-boondi-loose', 15000, 10),
  (93, '77777777-7777-4777-8777-000000000093', 'ZAF-LSE-037-200G', 'loose-37-fresh-malai-paneer-200g', 'Fresh Loose Malai Paneer', '44444444-4444-4444-8444-444444444401', '200 g', 'paneer', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '37-fresh-malai-paneer', 8500, 20),
  (94, '77777777-7777-4777-8777-000000000094', 'ZAF-LSE-037-250G', 'loose-37-fresh-malai-paneer-250g', 'Fresh Loose Malai Paneer', '44444444-4444-4444-8444-444444444401', '250 g', 'paneer', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '37-fresh-malai-paneer', 10500, 15),
  (95, '77777777-7777-4777-8777-000000000095', 'ZAF-LSE-037-500G', 'loose-37-fresh-malai-paneer-500g', 'Fresh Loose Malai Paneer', '44444444-4444-4444-8444-444444444401', '500 g', 'paneer', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '37-fresh-malai-paneer', 20500, 10),
  (96, '77777777-7777-4777-8777-000000000096', 'ZAF-LSE-038-200ML', 'loose-38-desi-cow-ghee-200ml', 'Pure Desi Ghee (Local Dairy Pack)', '44444444-4444-4444-8444-444444444401', '200 ml', 'desi ghee', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '38-desi-cow-ghee', 18000, 15),
  (97, '77777777-7777-4777-8777-000000000097', 'ZAF-LSE-038-500ML', 'loose-38-desi-cow-ghee-500ml', 'Pure Desi Ghee (Local Dairy Pack)', '44444444-4444-4444-8444-444444444401', '500 ml', 'desi ghee', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '38-desi-cow-ghee', 44000, 10),
  (98, '77777777-7777-4777-8777-000000000098', 'ZAF-LSE-038-1L', 'loose-38-desi-cow-ghee-1l', 'Pure Desi Ghee (Local Dairy Pack)', '44444444-4444-4444-8444-444444444401', '1 L', 'desi ghee', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '38-desi-cow-ghee', 86000, 6),
  (99, '77777777-7777-4777-8777-000000000099', 'ZAF-LSE-039-50G50WICKS', 'loose-39-kapoor-rui-batti-pooja-50g50wicks', 'Pure Kapoor & Rui Batti Combo (Pooja)', '44444444-4444-4444-8444-444444444401', '50 g + 50 wicks', 'kapoor batti', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '39-kapoor-rui-batti-pooja', 4500, 25),
  (100, '77777777-7777-4777-8777-000000000100', 'ZAF-LSE-040-250G', 'loose-40-sendha-namak-rock-salt-250g', 'Himalayan Sendha Namak (Pink Rock Salt)', '44444444-4444-4444-8444-444444444401', '250 g', 'sendha namak', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '40-sendha-namak-rock-salt', 3500, 25),
  (101, '77777777-7777-4777-8777-000000000101', 'ZAF-LSE-040-500G', 'loose-40-sendha-namak-rock-salt-500g', 'Himalayan Sendha Namak (Pink Rock Salt)', '44444444-4444-4444-8444-444444444401', '500 g', 'sendha namak', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '40-sendha-namak-rock-salt', 6500, 15),
  (102, '77777777-7777-4777-8777-000000000102', 'ZAF-LSE-040-1KG', 'loose-40-sendha-namak-rock-salt-1kg', 'Himalayan Sendha Namak (Pink Rock Salt)', '44444444-4444-4444-8444-444444444401', '1 kg', 'sendha namak', 'Loose & unbranded — pre-weighed pouch, packed in the shop', 'makrana-super-kirana-station-road', '40-sendha-namak-rock-salt', 12000, 10);

-- ── products ────────────────────────────────────────────────────────────────
insert into public.products (
  id, category_id, sku, slug, name, brand, description, unit_label,
  hi_name, is_veg, is_active, verification_status
)
select
  i.id, i.category_id, i.sku, i.slug, i.name, 'Zaff Loose',
  i.description, i.unit_label, i.hi_name, true, true, 'verified'
from loose_intake i
on conflict (slug) do nothing;

-- ── store products: opening prices, no invented MRP ─────────────────────────
insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available)
select s.id, p.id, i.price_paise, i.price_paise, 10, true
from loose_intake i
join public.stores s on s.slug = i.store_slug
join public.products p on p.slug = i.slug
where not exists (
  select 1 from public.store_products sp where sp.store_id = s.id and sp.product_id = p.id
);

-- ── inventory: opening counts, not promises ─────────────────────────────────
-- `available_to_sell` is GENERATED (on_hand − reserved); only the inputs are written.
insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
select sp.id, sp.store_id, i.on_hand, 0, 6
from loose_intake i
join public.products p on p.slug = i.slug
join public.stores s on s.slug = i.store_slug
join public.store_products sp on sp.product_id = p.id and sp.store_id = s.id
where not exists (select 1 from public.inventory inv where inv.store_product_id = sp.id);

-- Nothing above survives the session except the rows that belong there.
drop table if exists loose_intake;
