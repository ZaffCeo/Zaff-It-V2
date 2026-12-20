-- 202 — a source in one column is a claim; a provenance row is a record
--
-- THE GAP THIS CLOSES
--
-- `products.source_system` says where a row came from. Production says
-- 'openfoodfacts' for 211 of its 462 products, and `public.product_provenance` —
-- the table built to hold the licence, the attribution line and when the data was
-- fetched — is **empty**. So the platform is asserting a source it cannot show,
-- and there is no row anyone can point at to answer "under what licence are we
-- serving this?".
--
-- `public.sources` already holds the answer per source (`open_food_facts` →
-- licence slug `odbl`, attribution template, base URL). This migration is the
-- join that was never written: every product whose source is asserted gets one
-- provenance row, taken from the registry, so the licence trail stops being
-- implied by a text column and becomes a row with a date on it.
--
-- ── What this deliberately does NOT do ─────────────────────────────────────
--
-- It does not touch `catalogue_master.source_system`.
--
-- The master catalogue's 211 barcodes were backfilled by 193 from `products`, and
-- its names, brands and pack labels came from the seed files (169, 170, 171, 172,
-- 183) — an operator typed them. Calling those rows `openfoodfacts` because a
-- *different* table's row with the same SKU says so would print a credit line
-- above a name no third party supplied: a false statement in the direction of
-- being *more* cautious than necessary is still a false statement in a licence
-- notice, and it would make the 14 GTINs that really did arrive from Open Food
-- Facts (171) indistinguishable from the ones that did not.
--
-- Every image in `catalogue_master` is served from this project's own storage, so
-- no third-party image URL is rendered from it and the `attribution is not null`
-- half of `catalogue_master_external_provenance` has nothing to fire on. That
-- changes the day an import writes a `source_system` — and `catalogue_record_barcode()`
-- (193) and `attach_master_barcode()` (196) already set those columns together.
--
-- ── Re-runnable ────────────────────────────────────────────────────────────
--
-- The `not exists` guard makes a second run a no-op. There is no unique index on
-- (product_id, source_system) on purpose: the ingest may legitimately record a
-- second observation of the same product from the same source, and this migration
-- is not the place to decide that it may not.
--
-- Verification:
--
--   select count(*) from public.product_provenance;
--     -- 211 on production the first time, and unchanged on any re-run
--   select pp.source_system, pp.license, count(*)
--     from public.product_provenance pp group by 1, 2 order by 3 desc;

insert into public.product_provenance
  (product_id, source_system, source_id, license, attribution, fetched_at)
select
  p.id,
  p.source_system,
  coalesce(nullif(p.barcode, ''), p.sku),
  s.license_slug,
  coalesce(s.attribution_template, s.name || ' contributors'),
  now()
from public.products p
join public.sources s
  on s.slug = case p.source_system
                when 'openfoodfacts' then 'open_food_facts'
                else p.source_system
              end
where p.source_system is not null
  and p.source_system <> 'seller'
  and s.license_slug is not null
  and not exists (
    select 1
      from public.product_provenance pp
     where pp.product_id = p.id
       and pp.source_system = p.source_system
  );
