-- 203_off_attribution_licence.sql
--
-- Why this file exists: the app and the database were making two different
-- licence claims about the same rows, and the database was the one that was wrong.
--
-- `013_catalog_platform_p1.sql` seeds the Open Food Facts source with
--
--   'Data and images © Open Food Facts contributors (CC BY-SA 4.0)'
--
-- while every other place in the repository that names the licence — the Deno
-- shared block, the app's `catalogueLicences.ts`, the import script, 193's column
-- comment, the SQL tamper tests — says **CC-BY-SA-3.0** for Open Food Facts
-- photographs, and ODbL-1.0 for the data. `202_product_provenance_backfill.sql`
-- then copied that 4.0 template into 211 `product_provenance` rows, and
-- `catalogueBarcode.ts` prefers a row's own `attribution` over its constant — so a
-- scanned product was showing 4.0 while the same product's fallback path showed
-- 3.0. Two claims about one licence in one screen is the kind of detail a licence
-- audit finds, and it makes the credit line unverifiable either way.
--
-- Which version is right: Open Food Facts' published terms of use say their photos
-- are "available under the Creative Commons Attribution ShareAlike licence
-- (CC-BY-SA)" and name no version; their own wiki and re-use guidance say 3.0, and
-- that is what this repository has documented since the first import. So 3.0 is
-- the claim the product already makes everywhere else, and this migration makes the
-- database say the same thing rather than inventing a fourth answer.
--
-- ── What it changes ────────────────────────────────────────────────────────
--
--   1. `sources.attribution_template` for `open_food_facts` — the registry row that
--      every future provenance insert copies from.
--   2. The 211 existing `product_provenance.attribution` values for that source, so
--      the trail already written and the template that will be written tomorrow
--      agree. Rows whose attribution an operator edited by hand are left alone:
--      the update matches the old template exactly.
--   3. Adds the `cc-by-sa-3` licence to `source_licenses`, because the registry
--      could name `odbl` (the data) and `cc-by-sa-4` but not the licence its own
--      attribution text cites. A registry that cannot name the licence it promises
--      is a registry nobody can audit.
--
-- ── Re-runnable ────────────────────────────────────────────────────────────
--
-- Every statement is an idempotent update or an `on conflict do nothing` insert, so
-- the deploy job's second pass is a no-op.
--
-- Verification:
--
--   select slug, license_slug, attribution_template
--     from public.sources where slug = 'open_food_facts';
--   select license, attribution, count(*)
--     from public.product_provenance group by 1, 2;
--     -- one row: odbl | Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0) | 211

begin;

-- ---------------------------------------------------------------------------
-- 1. The licence the attribution cites now exists in the registry
-- ---------------------------------------------------------------------------

insert into public.source_licenses
  (slug, name, commercial_use, attribution_required, share_alike, summary, reference_url)
values
  (
    'cc-by-sa-3',
    'CC BY-SA 3.0',
    true,
    true,
    true,
    'Attribution + share-alike. The licence Open Food Facts photographs are credited under.',
    'https://creativecommons.org/licenses/by-sa/3.0/'
  )
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- 2. The registry template, in the words the app already uses
-- ---------------------------------------------------------------------------

update public.sources
   set attribution_template = 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)'
 where slug = 'open_food_facts'
   and attribution_template is distinct from
       'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)';

-- ---------------------------------------------------------------------------
-- 3. The rows already written from the old template
-- ---------------------------------------------------------------------------
--
-- Matched on the exact old string, not on `source_system`, so an attribution
-- somebody edited on purpose keeps its wording. The old value is spelled out here
-- rather than read from `sources`, which by this point already holds the new one.

update public.product_provenance
   set attribution = 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)'
 where attribution in (
   'Data and images © Open Food Facts contributors (CC BY-SA 4.0)',
   'Data and images (c) Open Food Facts contributors (CC BY-SA 4.0)'
 );

commit;
