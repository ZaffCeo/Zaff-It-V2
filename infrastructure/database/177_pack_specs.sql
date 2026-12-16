-- 177 — the rest of the back of the pack: how long it keeps, and who licensed it.
--
-- 176 added what a human transcribed off 16 packs. This adds the two facts those 16
-- packs did not all state, plus the bookkeeping that says where a fact came from —
-- because from here on a fact may arrive from a photograph rather than a person:
--
--   shelf_life_text  the pack's own words ("Best before 6 months from packaging").
--                    `shelf_life_days` (176) stays for when a number is all we have;
--                    the page prefers the words, because they are what the pack says.
--   fssai_license    the 14-digit FSSAI number under the veg mark. A regulatory
--                    claim: the reader accepts it only as exactly 14 digits.
--   enrichment_source  'PACK_COPY' (a human read the pack), 'PACK_PHOTO' (a photo was
--                    read and validated), or null (nobody has read it yet).
--   enriched_at      when that reading happened.
--
-- No defaults, and deliberately: this file does **not** set 'India' as anybody's
-- origin, nor "6 months" as anybody's shelf life. A default in a column that a product
-- page prints is a guess that reaches a customer as a fact, and the playbook this came
-- from suggested exactly that (dairy → 48 hours, staples → 6–12 months) to fill blank
-- photo reads. Missing stays missing; the page hides the row.

alter table public.products
  add column if not exists shelf_life_text text,
  add column if not exists fssai_license text,
  add column if not exists enrichment_source text,
  add column if not exists enriched_at timestamptz;

alter table public.catalogue_master
  add column if not exists shelf_life_text text,
  add column if not exists fssai_license text,
  add column if not exists enrichment_source text,
  add column if not exists enriched_at timestamptz;

-- A licence number is 14 digits or it is not a licence. Enforced in the database as
-- well as in the reader, because the reader can be replaced and the constraint cannot.
alter table public.products
  drop constraint if exists products_fssai_license_format;
alter table public.products
  add constraint products_fssai_license_format
  check (fssai_license is null or fssai_license ~ '^[0-9]{14}$');

alter table public.catalogue_master
  drop constraint if exists catalogue_master_fssai_license_format;
alter table public.catalogue_master
  add constraint catalogue_master_fssai_license_format
  check (fssai_license is null or fssai_license ~ '^[0-9]{14}$');

alter table public.products
  drop constraint if exists products_enrichment_source_check;
alter table public.products
  add constraint products_enrichment_source_check
  check (enrichment_source is null or enrichment_source in ('PACK_COPY', 'PACK_PHOTO'));

comment on column public.products.shelf_life_text is
  'The pack''s own shelf-life words. Preferred over shelf_life_days on the product page.';
comment on column public.products.fssai_license is
  'FSSAI licence as printed: exactly 14 digits, or null. A customer reads this as a licence, so nothing else may sit here.';
comment on column public.products.enrichment_source is
  'How the pack facts arrived: PACK_COPY (read by a person off the pack) or PACK_PHOTO (read by the pack reader and validated).';

-- The 16 SKUs transcribed in 176 are PACK_COPY, and their provenance is the source
-- column that migration already wrote. Saying so here means the two paths can be told
-- apart in a query rather than only in a commit message.
update public.products
set enrichment_source = 'PACK_COPY'
where facts_source is not null
  and enrichment_source is null;

update public.catalogue_master
set enrichment_source = 'PACK_COPY'
where facts_source is not null
  and enrichment_source is null;
