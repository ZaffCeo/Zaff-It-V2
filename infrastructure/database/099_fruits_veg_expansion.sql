-- ============================================================================
-- 099_fruits_veg_expansion.sql — the produce shelf, actually stocked
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- 018 opened the Zaff Fresh godown with eight fruits. The category then had one
-- tile on the home grid, eight items behind it, and no vegetables at all — while
-- every kirana in Makrana sells tomatoes, potatoes and onions before anything
-- else. A "Fruits & Veggies" shelf without vegetables is the same class of lie as
-- a "Breakfast" rail full of fruit.
--
-- So this seeds the shelf properly: 33 real produce lines, split the way a shop in
-- this district actually splits them —
--
--   * the everyday vegetables (tamatar, pyaz, aalu, gobhi, bhindi, baingan …)
--   * the leafy greens sold by the bunch (palak, dhaniya, methi)
--   * the arid-zone specialities this district genuinely sells — sangri, kachri,
--     guar phali — which a generic catalogue never has and a local one must.
--     Sangri is named "Khejri Phali" rather than "Dried Sangri" on purpose: it is
--     sun-dried by nature, and the word "dried" makes the produce matcher treat it
--     as a dry-grocery item (correctly — a dried mango is not a mango) and drop its
--     card to the emoji fallback.
--   * six more fruits (chikoo, sitaphal, nashpati, amla, nariyal, mosambi)
--
-- ── WHAT IS NOT HERE, AND WHY ──────────────────────────────────────────────
-- No barcodes, no brands, no MRP "printed on pack". Loose produce has none of
-- those things; the honest fields are a name, a Hindi name, a unit and a shelf.
-- Nothing in this file invents a nutrition panel, a manufacturer or a barcode —
-- `products.barcode` stays null, which is also what tells the intake worker these
-- are not packaged FMCG rows to enrich from Open Food Facts.
--
-- ── PRICES ─────────────────────────────────────────────────────────────────
-- `mrp_paise`/`selling_price_paise` are **opening prices** for the founder's own
-- godown — the same convention as 018 — and the merchant inventory screen is the
-- place they are corrected as the mandi moves. They are deliberately round and
-- conservative; a wrong price on produce is visible to every customer walking past
-- the mandi, so the safe error is low, not high.
--
-- Product photography: the bundled produce art covers mango, banana, apple,
-- pomegranate, orange, grapes, papaya, guava, pineapple, watermelon, tomato, onion,
-- potato and cauliflower. The rest fall back to the emoji glyph from
-- `pickProductArt` until real photographs exist — deliberately, because a generated
-- picture of a tomato is a picture of *a* tomato, and on a shelf where the customer
-- can see the actual crate that is worse than an honest glyph.
--
-- Idempotent: every insert is guarded by id/slug, and prices are only inserted for
-- store products that do not exist yet.
-- ============================================================================

insert into public.categories (id, name, slug)
values ('44444444-4444-4444-8444-444444444406', 'Fruits & Veggies', 'fruits-veggies')
on conflict (id) do nothing;

-- ── products ────────────────────────────────────────────────────────────────
insert into public.products (
  id, category_id, sku, slug, name, brand, description, unit_label,
  hi_name, is_veg, is_active, verification_status
)
select
  ('66666666-6666-4666-8666-' || lpad(v.n::text, 12, '0'))::uuid,
  '44444444-4444-4444-8444-444444444406',
  v.sku,
  v.slug,
  v.name,
  'Zaff Fresh',
  'Zaff Fresh godown direct supply — mandi se seedha, daily fresh stock',
  v.unit_label,
  v.hi_name,
  true,
  true,
  'verified'
from (values
  /* ── everyday vegetables ───────────────────────────────────────────────── */
  (1,  'ZAF-VEG-001', 'zaff-fresh-tomato-500g',        'Zaff Fresh Tomato (Tamatar)',          '500 g',  'tamatar'),
  (2,  'ZAF-VEG-002', 'zaff-fresh-onion-1kg',          'Zaff Fresh Onion (Pyaz)',              '1 kg',   'pyaz'),
  (3,  'ZAF-VEG-003', 'zaff-fresh-potato-1kg',         'Zaff Fresh Potato (Aalu)',             '1 kg',   'aalu'),
  (4,  'ZAF-VEG-004', 'zaff-fresh-cauliflower-1pc',    'Zaff Fresh Cauliflower (Gobhi)',       '1 pc',   'phoolgobhi'),
  (5,  'ZAF-VEG-005', 'zaff-fresh-cabbage-1pc',        'Zaff Fresh Cabbage (Patta Gobhi)',     '1 pc',   'patta gobhi'),
  (6,  'ZAF-VEG-006', 'zaff-fresh-okra-250g',          'Zaff Fresh Okra (Bhindi)',             '250 g',  'bhindi'),
  (7,  'ZAF-VEG-007', 'zaff-fresh-brinjal-500g',       'Zaff Fresh Brinjal (Baingan)',         '500 g',  'baingan'),
  (8,  'ZAF-VEG-008', 'zaff-fresh-bottle-gourd-1pc',   'Zaff Fresh Bottle Gourd (Lauki)',      '1 pc',   'lauki'),
  (9,  'ZAF-VEG-009', 'zaff-fresh-bitter-gourd-250g',  'Zaff Fresh Bitter Gourd (Karela)',     '250 g',  'karela'),
  (10, 'ZAF-VEG-010', 'zaff-fresh-green-chilli-100g',  'Zaff Fresh Green Chilli (Hari Mirch)', '100 g',  'hari mirch'),
  (11, 'ZAF-VEG-011', 'zaff-fresh-capsicum-250g',      'Zaff Fresh Capsicum (Shimla Mirch)',   '250 g',  'shimla mirch'),
  (12, 'ZAF-VEG-012', 'zaff-fresh-carrot-500g',        'Zaff Fresh Carrot (Gajar)',            '500 g',  'gajar'),
  (13, 'ZAF-VEG-013', 'zaff-fresh-radish-500g',        'Zaff Fresh Radish (Mooli)',            '500 g',  'mooli'),
  (14, 'ZAF-VEG-014', 'zaff-fresh-cucumber-500g',      'Zaff Fresh Cucumber (Kheera)',         '500 g',  'kheera'),
  (15, 'ZAF-VEG-015', 'zaff-fresh-pumpkin-500g',       'Zaff Fresh Pumpkin (Kaddu)',           '500 g',  'kaddu'),
  (16, 'ZAF-VEG-016', 'zaff-fresh-green-peas-500g',    'Zaff Fresh Green Peas (Matar)',        '500 g',  'matar'),
  (17, 'ZAF-VEG-017', 'zaff-fresh-taro-500g',          'Zaff Fresh Taro (Arbi)',               '500 g',  'arbi'),
  (18, 'ZAF-VEG-018', 'zaff-fresh-beetroot-500g',      'Zaff Fresh Beetroot (Chukandar)',      '500 g',  'chukandar'),
  (19, 'ZAF-VEG-019', 'zaff-fresh-sweet-potato-500g',  'Zaff Fresh Sweet Potato (Shakarkandi)', '500 g', 'shakarkandi'),
  /* ── leafy greens, sold by the bunch ───────────────────────────────────── */
  (20, 'ZAF-GRN-001', 'zaff-fresh-spinach-bunch',      'Zaff Fresh Spinach (Palak)',           '1 bunch', 'palak'),
  (21, 'ZAF-GRN-002', 'zaff-fresh-coriander-bunch',    'Zaff Fresh Coriander (Dhaniya)',       '1 bunch', 'dhaniya'),
  (22, 'ZAF-GRN-003', 'zaff-fresh-fenugreek-bunch',    'Zaff Fresh Fenugreek (Methi)',         '1 bunch', 'methi'),
  /* ── aromatics ─────────────────────────────────────────────────────────── */
  (23, 'ZAF-ARO-001', 'zaff-fresh-ginger-250g',        'Zaff Fresh Ginger (Adrak)',            '250 g',  'adrak'),
  (24, 'ZAF-ARO-002', 'zaff-fresh-garlic-250g',        'Zaff Fresh Garlic (Lehsun)',           '250 g',  'lehsun'),
  /* ── arid-zone specialities this district actually sells ───────────────── */
  (25, 'ZAF-LOC-001', 'zaff-fresh-sangri-100g',        'Zaff Fresh Sangri (Khejri Phali)',    '100 g',  'sangri'),
  (26, 'ZAF-LOC-002', 'zaff-fresh-kachri-250g',        'Zaff Fresh Kachri',                    '250 g',  'kachri'),
  (27, 'ZAF-LOC-003', 'zaff-fresh-guar-phali-500g',    'Zaff Fresh Guar Phali (Cluster Beans)', '500 g', 'guar phali'),
  /* ── fruits ────────────────────────────────────────────────────────────── */
  (28, 'ZAF-FRUIT-101', 'zaff-fresh-chikoo-500g',      'Zaff Fresh Chikoo (Sapota)',           '500 g',  'chikoo'),
  (29, 'ZAF-FRUIT-102', 'zaff-fresh-sitaphal-500g',    'Zaff Fresh Custard Apple (Sitaphal)',  '500 g',  'sitaphal'),
  (30, 'ZAF-FRUIT-103', 'zaff-fresh-pear-500g',        'Zaff Fresh Pear (Nashpati)',           '500 g',  'nashpati'),
  (31, 'ZAF-FRUIT-104', 'zaff-fresh-amla-500g',        'Zaff Fresh Amla (Indian Gooseberry)',  '500 g',  'amla'),
  (32, 'ZAF-FRUIT-105', 'zaff-fresh-coconut-1pc',      'Zaff Fresh Coconut (Nariyal)',         '1 pc',   'nariyal'),
  (33, 'ZAF-FRUIT-106', 'zaff-fresh-sweet-lime-500g',  'Zaff Fresh Sweet Lime (Mosambi)',      '500 g',  'mosambi')
) as v(n, sku, slug, name, unit_label, hi_name)
on conflict (slug) do nothing;

-- ── store products: the godown's opening prices ─────────────────────────────
insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, max_qty_per_order, is_available)
select s.id, p.id, v.mrp, v.sell, 10, true
from public.stores s
join (values
  ('zaff-fresh-tomato-500g',        3000, 2500),
  ('zaff-fresh-onion-1kg',          4000, 3500),
  ('zaff-fresh-potato-1kg',         3500, 3000),
  ('zaff-fresh-cauliflower-1pc',    4500, 4000),
  ('zaff-fresh-cabbage-1pc',        3000, 2500),
  ('zaff-fresh-okra-250g',          3000, 2500),
  ('zaff-fresh-brinjal-500g',       2500, 2000),
  ('zaff-fresh-bottle-gourd-1pc',   3000, 2500),
  ('zaff-fresh-bitter-gourd-250g',  2500, 2000),
  ('zaff-fresh-green-chilli-100g',  1500, 1200),
  ('zaff-fresh-capsicum-250g',      3500, 3000),
  ('zaff-fresh-carrot-500g',        3000, 2500),
  ('zaff-fresh-radish-500g',        2000, 1500),
  ('zaff-fresh-cucumber-500g',      2500, 2000),
  ('zaff-fresh-pumpkin-500g',       2000, 1500),
  ('zaff-fresh-green-peas-500g',    4500, 4000),
  ('zaff-fresh-taro-500g',          4000, 3500),
  ('zaff-fresh-beetroot-500g',      3000, 2500),
  ('zaff-fresh-sweet-potato-500g',  3000, 2500),
  ('zaff-fresh-spinach-bunch',      2000, 1500),
  ('zaff-fresh-coriander-bunch',    1500, 1000),
  ('zaff-fresh-fenugreek-bunch',    2000, 1500),
  ('zaff-fresh-ginger-250g',        4000, 3500),
  ('zaff-fresh-garlic-250g',        5000, 4500),
  ('zaff-fresh-sangri-100g',        6000, 5000),
  ('zaff-fresh-kachri-250g',        4000, 3500),
  ('zaff-fresh-guar-phali-500g',    3500, 3000),
  ('zaff-fresh-chikoo-500g',        4000, 3500),
  ('zaff-fresh-sitaphal-500g',      6000, 5000),
  ('zaff-fresh-pear-500g',          5000, 4000),
  ('zaff-fresh-amla-500g',          4000, 3000),
  ('zaff-fresh-coconut-1pc',        5000, 4000),
  ('zaff-fresh-sweet-lime-500g',    4000, 3000)
) as v(slug, mrp, sell) on true
join public.products p on p.slug = v.slug
where s.slug = 'zaff-fresh-godown'
  and not exists (
    select 1 from public.store_products sp where sp.store_id = s.id and sp.product_id = p.id
  );

-- ── inventory: opening counts, not promises ────────────────────────────────
-- `available_to_sell` is GENERATED (on_hand − reserved), so only the two inputs
-- are written here. Low-stock threshold 8 matches the rest of the godown.
insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
select sp.id, sp.store_id, v.qty, 0, 8
from public.store_products sp
join public.stores s on s.id = sp.store_id
join (values
  ('zaff-fresh-tomato-500g', 60), ('zaff-fresh-onion-1kg', 120), ('zaff-fresh-potato-1kg', 150),
  ('zaff-fresh-cauliflower-1pc', 40), ('zaff-fresh-cabbage-1pc', 40), ('zaff-fresh-okra-250g', 35),
  ('zaff-fresh-brinjal-500g', 45), ('zaff-fresh-bottle-gourd-1pc', 30), ('zaff-fresh-bitter-gourd-250g', 25),
  ('zaff-fresh-green-chilli-100g', 50), ('zaff-fresh-capsicum-250g', 30), ('zaff-fresh-carrot-500g', 45),
  ('zaff-fresh-radish-500g', 35), ('zaff-fresh-cucumber-500g', 40), ('zaff-fresh-pumpkin-500g', 25),
  ('zaff-fresh-green-peas-500g', 30), ('zaff-fresh-taro-500g', 25), ('zaff-fresh-beetroot-500g', 25),
  ('zaff-fresh-sweet-potato-500g', 25), ('zaff-fresh-spinach-bunch', 40), ('zaff-fresh-coriander-bunch', 50),
  ('zaff-fresh-fenugreek-bunch', 30), ('zaff-fresh-ginger-250g', 30), ('zaff-fresh-garlic-250g', 30),
  ('zaff-fresh-sangri-100g', 20), ('zaff-fresh-kachri-250g', 15), ('zaff-fresh-guar-phali-500g', 20),
  ('zaff-fresh-chikoo-500g', 25), ('zaff-fresh-sitaphal-500g', 20), ('zaff-fresh-pear-500g', 25),
  ('zaff-fresh-amla-500g', 25), ('zaff-fresh-coconut-1pc', 30), ('zaff-fresh-sweet-lime-500g', 35)
) as v(slug, qty) on true
join public.products p on p.id = sp.product_id and p.slug = v.slug
where s.slug = 'zaff-fresh-godown'
  and not exists (select 1 from public.inventory inv where inv.store_product_id = sp.id);
