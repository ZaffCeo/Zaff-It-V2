-- 247 — put the Same-Day shelves into the master catalogue.
--
-- 184 gave the eight Same-Day shelves real, orderable stock. This turns those
-- same SKUs into rows in `catalogue_master`, which is the surface a seller picks
-- from: `get_master_catalogue` returns them, so "all sellers use the master
-- catalogue" now covers Same-Day too — not only the grocery and beverage shelves.
--
-- It is a projection, not new data: every column comes from rows 184 already
-- created (`products` + the godown's `store_products` + `inventory`). Re-running
-- is safe (upsert on the `sku` primary key) and stock_default follows the live
-- godown stock at the moment of apply; a later stock change is left alone.
--
-- No image: these SKUs have no photograph yet, so `art_source = 'none'` and the
-- app falls back to its glyph plate (the same fallback every un-photographed
-- product already uses). Add real cutouts and set `art_source = 'cutout'` to
-- upgrade them; nothing else here changes.

set timezone = 'UTC';

INSERT INTO public.catalogue_master
  (sku, name, category_slug, brand, unit_label,
   mrp_paise, selling_price_paise, is_veg, image_url, art_source,
   stock_default, is_active)
SELECT p.sku,
       p.name,
       c.slug,
       p.brand,
       p.unit_label,
       sp.mrp_paise,
       sp.selling_price_paise,
       coalesce(p.is_veg, true),
       null,
       'none',
       greatest(0, coalesce(inv.on_hand_qty, 24)),
       true
  FROM public.products p
  JOIN public.categories c       ON c.id = p.category_id
  JOIN public.store_products sp  ON sp.product_id = p.id
  JOIN public.stores s           ON s.id = sp.store_id AND s.slug = 'zaff-fresh-godown'
  LEFT JOIN public.inventory inv ON inv.store_product_id = sp.id
 WHERE p.sku LIKE 'ZAF-SD-%'
ON CONFLICT (sku) DO UPDATE SET
  name                = excluded.name,
  category_slug       = excluded.category_slug,
  brand               = excluded.brand,
  unit_label          = excluded.unit_label,
  mrp_paise           = excluded.mrp_paise,
  selling_price_paise = excluded.selling_price_paise,
  is_veg              = excluded.is_veg,
  art_source          = excluded.art_source,
  is_active           = excluded.is_active,
  updated_at           = now();
