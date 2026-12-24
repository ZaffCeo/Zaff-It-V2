-- feed_from_catalogue.sql — regenerate the pipeline feed from the live catalogue.
--
-- The pipeline's own CSV (`zaff_it_sku_feed.csv`) is a twelve-row sample: one
-- real SKU per category, real barcodes, real source URLs. The actual feed is the
-- master catalogue itself, which in production is 295 SKUs and grows every week.
-- Copying that by hand is how a feed drifts from the shelf it claims to describe,
-- so the export is a query, not a file edit.
--
-- Run against the project (psql, or the Supabase SQL editor's "Download CSV"):
--
--   \copy (SELECT ...) TO 'zaff_it_sku_feed.csv' WITH (FORMAT csv, HEADER true)
--
-- Column names are the pipeline's, not the database's, so the output drops
-- straight into `orchestrate_sku_images.py --csv`.
--
-- `is_fresh_produce` is the row that decides *where* an image may come from: a
-- branded pack may only be photographed from the brand's own packshot or a
-- barcode registry, while a loose onion may take a stock photo. Guessing it
-- wrong is how a stock photo ends up under a branded pack, so it is derived from
-- the category rather than typed per row.

SELECT
  m.sku                                              AS sku_id,
  coalesce(p.barcode, '')                            AS barcode_ean,
  m.name                                             AS title,
  coalesce(m.brand, '')                              AS brand,
  m.unit_label                                       AS net_weight,
  c.name                                             AS category,
  CASE WHEN c.slug = 'fruits-veggies' THEN 'true' ELSE 'false' END AS is_fresh_produce,
  coalesce(m.image_url, '')                          AS image_url,
  '1'                                                AS image_version
FROM public.catalogue_master m
JOIN public.products p   ON p.sku = m.sku
JOIN public.categories c ON c.slug = m.category_slug
WHERE m.is_active
  AND p.is_active
  -- A SKU whose image already lives in our own bucket is finished, and must not
  -- be fed back in: the pipeline would download our WebP and re-cut it, so every
  -- run would lose a generation of quality and every run would look like work.
  -- Excluding it also makes the whole thing idempotent — dispatch it again
  -- tomorrow and it does tomorrow's gaps, not yesterday's.
  -- The bucket is `sku-images`; an older URL shape pointed at a bucket named
  -- `skus`, which never existed. Both shapes mean "already ours".
  AND (m.image_url IS NULL
       OR (m.image_url NOT LIKE '%/storage/v1/object/public/skus/%'
           AND m.image_url NOT LIKE '%/storage/v1/object/public/sku-images/skus/%'))
ORDER BY c.sort_order NULLS LAST, m.name;

-- ── What the pipeline does with the result ──────────────────────────────────
--
-- 1. Rows with an `image_url` are downloaded and re-cut to 300/600/1200 WebP, so
--    the app stops depending on a third-party CDN.
-- 2. Rows without one (111 in the current catalogue: the ReSha own-brand items,
--    the loose staples, the eight grocery SKUs, most of the fruit) go to
--    `PENDING_ASSET` unless `--auto-lookup` is passed, in which case the barcode
--    is looked up in Open Food / Beauty / Products Facts first — and a hit whose
--    `quantity` disagrees with `net_weight` is refused, not used.
-- 3. `upload_ready_skus.py --sql-out` rewrites `catalogue_master.image_url` to the
--    uploaded 600 px variant, which is what actually changes the app.
