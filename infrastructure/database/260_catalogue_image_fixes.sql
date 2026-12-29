-- 255 — fix four wrong catalogue photos and fill the image gaps
--
-- THE FOUR WRONG ROWS
--
-- `get_master_catalogue()` returns `coalesce(m.image_url, p.image_url)`, so the
-- same wrong photograph sat in two places:
--
--   ZAF-STAPLE-002  India Gate Basmati Rice Rozana  — products.image_url was
--                   Open Food Facts 0690225300902, which is India Gate FLAXSEED;
--                   the bucket file came from that URL, so both showed flaxseed.
--   ZAF-OIL-001     Fortune Sunlite Sunflower Oil   — OFF 8906007280272 is named
--                   Sunlite but its photo is Fortune Soya Life.
--   ZAF-SALT-001    Tata Salt Vacuum Evaporated     — OFF 8904043907659 is a
--                   "Tata Salt Iodised Sea Salt" label (front_it), a different
--                   pack from the SKU.
--   ZAF-HOME-001    Surf Excel Easy Wash Detergent  — OFF 8901030483011 has no
--                   pack size and its photo is an unreadable shelf shot.
--
-- No exact-pack licensed photo exists for these four, and the app now ships own
-- unbranded pack art for each (255 pairs with the asset swap in the same branch:
-- assets/catalogue-drinks, assets/catalogue and assets/fresh). Clearing `image_url`
-- lets `thumbPlan()` draw that clean packaged tile instead of the wrong photo.
--
-- THE NULL ROWS (28 in `catalogue_master` at the time of writing)
--
--   1. Three rows had no bundled art and now get a pack-verified licensed photo
--      from Open Food Facts / Open Beauty Facts (ODbL-1.0 / CC-BY-SA-3.0,
--      attributed). The `image_license` and `attribution` columns (193) record it.
--   2. Fifteen rows already have the clean own-art tile in the bundle. Their
--      `image_url` stays null so that tile shows; `art_source` is set to `cutout`
--      to say the image comes from the bundle. (The OFF shelf photographs for
--      these SKUs are real but hand-held / shelf shots; putting them in `image_url`
--      would override the clean tile because `image_url` wins over bundled art.)
--   3. Ten rows have no exact-pack licensed photo at all (own-brand / local
--      packs, Dettol 125 g, and variants OFF only holds in another size or
--      brand). They stay null and keep the glyph/category plate until the
--      founder photographs them.
--
-- SAFE TO RE-RUN: every statement is guarded and lands on the same end state.
--
-- ROLLBACK
--   update public.catalogue_master
--      set image_url = null, image_license = null, attribution = null,
--          source_url = null, fetched_at = null, art_source = 'none'
--    where sku in ('GRO-CHO-001', 'GRO-CHO-002', 'GRO-CARE-001');
--   update public.products
--      set image_url = null
--    where sku in ('GRO-CHO-001', 'GRO-CHO-002', 'GRO-CARE-001');
--   update public.catalogue_master
--      set art_source = 'none'
--    where sku in (
--      'BEV-COKE-750', 'BEV-PEPSI-750', 'BEV-SPRITE-750', 'BEV-FANTA-750',
--      'BEV-MAAZA-600', 'BEV-BISLERI-1L', 'BEV-KINLEY-1L', 'BEV-STING-250',
--      'ZAF-MILK-004', 'ZAF-STA-004', 'ZAF-STA-008', 'ZAF-SNK-004',
--      'ZAF-HHD-003', 'ZAF-HHD-005', 'ZAF-FRT-011'
--    );
--   (The four wrong rows cannot be restored to their previous values from here;
--    re-seed them from their source files if ever needed.)

set timezone = 'UTC';

-- ── 1. The four wrong photographs: remove them from both tables ──────────────

update public.catalogue_master m
set image_url      = null,
    art_source     = 'cutout',
    image_license  = null,
    attribution    = null,
    source_url     = null,
    fetched_at     = null,
    updated_at     = now()
where m.sku in ('ZAF-STAPLE-002', 'ZAF-OIL-001', 'ZAF-SALT-001', 'ZAF-HOME-001')
  and (m.image_url is not null or m.art_source <> 'cutout');

update public.products p
set image_url = null
where p.sku in ('ZAF-STAPLE-002', 'ZAF-OIL-001', 'ZAF-SALT-001', 'ZAF-HOME-001')
  and p.image_url is not null;

-- If a stale provenance row claimed an Open Food Facts photo for one of these
-- products, drop it: the photo is gone, so the claim is false.
delete from public.product_provenance pp
using public.products p
where pp.product_id = p.id
  and p.sku in ('ZAF-STAPLE-002', 'ZAF-OIL-001', 'ZAF-SALT-001', 'ZAF-HOME-001')
  and pp.source_system = 'openfoodfacts';

-- ── 2. Three verified licensed photos (exact pack, barcode matched) ──────────
--
-- Every URL below answered 200 image/jpeg and its barcode record was read from
-- the OFF / OBF API on 2026-12-28:
--   7622202329494  Cadbury Dairy Milk 40 g        (Open Food Facts)
--   7622201150419  Cadbury 5 Star 40 g             (Open Food Facts, plain 5 Star;
--                                                   the older 7622202320330 row is
--                                                   the Oreo variant and was rejected)
--   8901030795589  Dove Cream Beauty Bar 100 g     (Open Beauty Facts)

update public.catalogue_master m
set image_url     = v.image_url,
    art_source    = 'photo',
    source_url    = v.source_url,
    image_license = 'ODbL-1.0 / CC-BY-SA-3.0',
    attribution   = 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)',
    fetched_at    = now(),
    updated_at    = now()
from (values
  (
    'GRO-CHO-001',
    'https://images.openfoodfacts.org/images/products/762/220/232/9494/front_en.12.full.jpg',
    'https://world.openfoodfacts.org/product/7622202329494'
  ),
  (
    'GRO-CHO-002',
    'https://images.openfoodfacts.org/images/products/762/220/115/0419/front_en.3.full.jpg',
    'https://world.openfoodfacts.org/product/7622201150419'
  ),
  (
    'GRO-CARE-001',
    'https://images.openbeautyfacts.org/images/products/890/103/079/5589/front_en.11.full.jpg',
    'https://world.openbeautyfacts.org/product/8901030795589'
  )
) as v(sku, image_url, source_url)
where m.sku = v.sku
  and m.image_url is distinct from v.image_url;

update public.products p
set image_url = v.image_url
from (values
  (
    'GRO-CHO-001',
    'https://images.openfoodfacts.org/images/products/762/220/232/9494/front_en.12.full.jpg'
  ),
  (
    'GRO-CHO-002',
    'https://images.openfoodfacts.org/images/products/762/220/115/0419/front_en.3.full.jpg'
  ),
  (
    'GRO-CARE-001',
    'https://images.openbeautyfacts.org/images/products/890/103/079/5589/front_en.11.full.jpg'
  )
) as v(sku, image_url)
where p.sku = v.sku
  and p.image_url is distinct from v.image_url;

-- ── 3. Bundled art rows: keep image_url null, mark the art source ────────────
--
-- These 15 rows have clean own-art tiles shipped in the bundle (the asset swap
-- in this branch). `image_url` must stay null: `image_url` wins over bundled art
-- in `thumbPlan()`. Exact-pack OFF photos exist for most of them but are shelf
-- or hand-held shots, so they are deliberately NOT written here. If the founder
-- later wants the real pack photos live, add them to the `sku-images` bucket and
-- set image_url + image_license + attribution; the barcodes are in
-- docs/catalogue-image-sources.md and out/master-catalogue/ready-images.csv.

update public.catalogue_master m
set art_source = 'cutout',
    updated_at = now()
where m.sku in (
    'BEV-COKE-750', 'BEV-PEPSI-750', 'BEV-SPRITE-750', 'BEV-FANTA-750',
    'BEV-MAAZA-600', 'BEV-BISLERI-1L', 'BEV-KINLEY-1L', 'BEV-STING-250',
    'ZAF-MILK-004', 'ZAF-STA-004', 'ZAF-STA-008', 'ZAF-SNK-004',
    'ZAF-HHD-003', 'ZAF-HHD-005', 'ZAF-FRT-011'
  )
  and m.image_url is null
  and m.art_source <> 'cutout';

-- ── 4. Rows that stay null (no exact-pack licensed photo exists) ─────────────
--
--   GRO-CARE-002  Dettol Original Soap 125 g       — OFF/OBF only have 75 g and
--                                                    100 g packs.
--   RSH-SAUF-010  Mouth Freshener — Saunf          — own/local pack, no licensed
--   ZAF-BREAD-001 Makrana Bakery Milk Bread           photo. The ReSha and local
--   RSH-BURQA-001 Black Embroidered Burqa            bakery rows are deliberately
--   RSH-ABAYA-001 Emerald Abaya                      blank until the founder
--   RSH-NAQAB-001 Silk Naqab                         photographs them (see
--   RSH-ETHNIC-001 Festive Ethnic Suit               docs/catalogue-image-sources.md).
--   RSH-NOOR-001  ReSha NOOR Daily Radiance Cream
--   RSH-SOAP-001  Handmade Soap — Rice Water & Sandal
--   RSH-SOAP-004  Handmade Soap — Rice Water & Sandal (4 Pack)
--
-- Nothing is written for them: image_url and art_source stay null/'none', and the
-- app draws the category glyph plate. Lays Classic Salted 52 g and Colgate Strong
-- Teeth 200 g are NOT in this list — both are in section 3 and already have
-- unbranded own art; OFF has only a 50 g Lay's and no Colgate Strong Teeth row.
