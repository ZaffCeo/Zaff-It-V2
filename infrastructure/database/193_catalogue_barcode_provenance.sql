-- 193 — a barcode is a key, and where a row came from is part of the row.
--
-- THE PROBLEM THIS SOLVES
--
-- `catalogue_master` (169) knows a SKU, a name, a pack and a picture. It does not
-- know a barcode, and it does not know who said the name. Both of those are the
-- same problem in two disguises:
--
--   * A merchant scanning a packet has a barcode and nothing else. The catalogue
--     that cannot answer "which row is this?" from a barcode makes every scan a
--     web request, and makes every web request a *second* copy of a product we
--     may already list.
--   * The rows that come from Open Food Facts are not ours. ODbL, the licence
--     that database is published under, requires attribution and forbids
--     presenting the data as if it were independently collected. A row with no
--     `source_system` cannot honour either obligation, and a row with no
--     `data_license` cannot even be audited later.
--
-- So: one canonical barcode per row, and the provenance columns that make an
-- imported row honest. The rule is enforced by a check constraint rather than a
-- paragraph — a row that came from outside must say where from and under what
-- licence, or it cannot exist.
--
-- WHAT IS DELIBERATELY NOT HERE
--
-- Prices from Open Food Facts. OFF has none, so an "imported price" is always an
-- estimate wearing a fact's clothes (174 says the same about `price_source`).
-- `catalogue_record_barcode()` therefore writes a price only when it inserts;
-- it never re-prices a row that already exists, because the operator's price is
-- the one the customer is charged.

-- ── 1. The columns ───────────────────────────────────────────────────────────

alter table public.catalogue_master add column if not exists barcode text;
alter table public.catalogue_master add column if not exists source_system text;
alter table public.catalogue_master add column if not exists source_url text;
alter table public.catalogue_master add column if not exists data_license text;
alter table public.catalogue_master add column if not exists image_license text;
alter table public.catalogue_master add column if not exists attribution text;
alter table public.catalogue_master add column if not exists fetched_at timestamptz;

comment on column public.catalogue_master.barcode is
  'Canonical GTIN-14 (14 digits, zero-padded) via gtin14(). Null when no packet claims this SKU.';
comment on column public.catalogue_master.source_system is
  'Where the row came from: null/''curated'' means an operator typed it, ''openfoodfacts'' means it was imported.';
comment on column public.catalogue_master.data_license is
  'Licence of the *data* (ODbL-1.0 for Open Food Facts). Required for imported rows.';
comment on column public.catalogue_master.image_license is
  'Licence of the *photograph* (CC-BY-SA-3.0 on Open Food Facts). Required for imported rows.';
comment on column public.catalogue_master.attribution is
  'The credit line the app must render wherever this row or its photo is shown.';

/* An imported row must carry its provenance. `source_system is null` is the
 * curated case: an operator typed the name, so there is nobody to credit. */
alter table public.catalogue_master
  drop constraint if exists catalogue_master_external_provenance;
alter table public.catalogue_master
  add constraint catalogue_master_external_provenance check (
    source_system is null
    or source_system = 'curated'
    or (
      data_license is not null
      and attribution is not null
      and (image_url is null or image_license is not null)
    )
  );

-- ── 2. One barcode, one row ──────────────────────────────────────────────────
--
-- Partial: a row without a barcode is legal (loose grain, a cut of vegetables),
-- two rows with the same barcode are not — that is the same packet listed twice,
-- and the second one would never be reachable by a scan.

create unique index if not exists catalogue_master_barcode_uidx
  on public.catalogue_master (barcode)
  where barcode is not null;

-- ── 3. gtin14 — the canonical form ───────────────────────────────────────────
--
-- A packet says 8901719101007 (EAN-13). A GS1-128 pallet label says
-- 08901719101007 (GTIN-14, same product). A US packet says 012345678905
-- (UPC-A, which is the GTIN-12 0012345678905). All three are the same article and
-- a scan must reach one row, so every barcode is stored in the 14-digit form.
--
-- The check digit is validated, not assumed: a mis-scanned barcode that passes
-- the digit-length test but fails the check is a wrong product with a right
-- shape, which is the failure 174 was written about.

create or replace function public.gtin14(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  digits text;
  body   text;
  sum    integer := 0;
  i      integer;
  digit  integer;
begin
  if raw is null then
    return null;
  end if;
  digits := regexp_replace(raw, '\D', '', 'g');
  -- GTIN-8 (a small packet), GTIN-12 (UPC-A), GTIN-13 (EAN-13), GTIN-14 (a case)
  if digits !~ '^(?:\d{8}|\d{12,14})$' then
    return null;
  end if;

  body := left(digits, length(digits) - 1);
  for i in 1..length(body) loop
    digit := substr(body, length(body) - i + 1, 1)::integer;  -- walk from the right
    sum := sum + digit * case when i % 2 = 1 then 3 else 1 end;
  end loop;

  if (10 - (sum % 10)) % 10 <> right(digits, 1)::integer then
    return null;  -- fails its own check digit
  end if;

  return lpad(digits, 14, '0');
end;
$$;

comment on function public.gtin14(text) is
  'EAN-8/EAN-13/UPC-A/GTIN-14 → the 14-digit canonical form, or null when the check digit fails.';

-- ── 4. Lookup: what is this packet? ──────────────────────────────────────────

create or replace function public.catalogue_lookup_barcode(p_barcode text)
returns table (
  sku              text,
  name             text,
  brand            text,
  unit_label       text,
  category_slug    text,
  mrp_paise        integer,
  selling_price_paise integer,
  is_veg           boolean,
  image_url        text,
  art_source       text,
  barcode          text,
  source_system    text,
  source_url       text,
  data_license     text,
  image_license    text,
  attribution      text
)
language sql
stable
security invoker
set search_path = public
as $$
  select m.sku, m.name, m.brand, m.unit_label, m.category_slug,
         m.mrp_paise, m.selling_price_paise, m.is_veg, m.image_url, m.art_source,
         m.barcode, m.source_system, m.source_url,
         m.data_license, m.image_license, m.attribution
    from public.catalogue_master m
   where m.barcode = public.gtin14(p_barcode)
     and m.is_active
   limit 1;
$$;

comment on function public.catalogue_lookup_barcode(text) is
  'Scan → catalogue row, in any GTIN form. Empty when the packet is not in the master catalogue yet.';

revoke all on function public.catalogue_lookup_barcode(text) from public, anon, authenticated;
grant execute on function public.catalogue_lookup_barcode(text) to anon, authenticated, service_role;

-- ── 5. Recording an external row ─────────────────────────────────────────────
--
-- The writer. Called by the ingest (service role), never by a phone: an app that
-- can write the master catalogue is an app that can rename a product for every
-- customer in the zone.
--
-- Two behaviours worth naming:
--
--   * **Insert-once prices.** A brand-new row takes the caller's price. A row
--     that already exists keeps its price, because the operator priced it and a
--     crowd-sourced dump has no price of its own to replace it with.
--   * **Refresh only what is ours to refresh.** Name, pack, picture, licence and
--     attribution are refreshed when the existing row is itself imported
--     (`source_system = 'openfoodfacts'`). A curated row is never overwritten by
--     an import — that is how a correct local name gets replaced by a wrong
--     crowd-sourced one.

/* Dropped, not replaced: `returns table` names its OUT parameters, and a replace
 * cannot change them (42P13). The drop is idempotent, and the revoke below runs
 * after it so the default PUBLIC grant never survives. */
drop function if exists public.catalogue_record_barcode(text, text, text, text, text, integer, integer, boolean, text, text, text, text, text, text);

create or replace function public.catalogue_record_barcode(
  p_barcode            text,
  p_name               text,
  p_brand              text,
  p_unit_label         text,
  p_category_slug      text,
  p_mrp_paise          integer,
  p_selling_price_paise integer,
  p_is_veg             boolean,
  p_image_url          text,
  p_source_system      text,
  p_source_url         text,
  p_data_license       text,
  p_image_license      text,
  p_attribution        text
)
returns table (master_sku text, created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gtin    text := public.gtin14(p_barcode);
  v_existing public.catalogue_master%rowtype;
  v_sku     text;
begin
  if v_gtin is null then
    raise exception 'catalogue_record_barcode: % is not a valid GTIN (length or check digit)', p_barcode
      using errcode = '22023';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception 'catalogue_record_barcode: a product needs a name' using errcode = '22023';
  end if;
  if p_mrp_paise is null or p_mrp_paise <= 0 or p_selling_price_paise is null
     or p_selling_price_paise <= 0 then
    raise exception 'catalogue_record_barcode: prices must be positive paise (mrp %, selling %)',
      p_mrp_paise, p_selling_price_paise using errcode = '22023';
  end if;
  if p_selling_price_paise > p_mrp_paise then
    raise exception 'catalogue_record_barcode: selling price % is above MRP %',
      p_selling_price_paise, p_mrp_paise using errcode = '22023';
  end if;
  if nullif(btrim(p_attribution), '') is null or nullif(btrim(p_data_license), '') is null then
    raise exception 'catalogue_record_barcode: an imported row must carry its licence and attribution'
      using errcode = '22023';
  end if;

  select * into v_existing from public.catalogue_master m where m.barcode = v_gtin;

  if found then
    if coalesce(v_existing.source_system, 'curated') = 'openfoodfacts' then
      update public.catalogue_master m
         set name          = coalesce(nullif(btrim(p_name), ''), m.name),
             brand         = coalesce(nullif(btrim(p_brand), ''), m.brand),
             unit_label    = coalesce(nullif(btrim(p_unit_label), ''), m.unit_label),
             image_url     = coalesce(p_image_url, m.image_url),
             source_url    = coalesce(p_source_url, m.source_url),
             data_license  = coalesce(p_data_license, m.data_license),
             image_license = coalesce(p_image_license, m.image_license),
             attribution   = coalesce(p_attribution, m.attribution),
             fetched_at    = now(),
             updated_at    = now()
       where m.sku = v_existing.sku;
    end if;
    return query select v_existing.sku, false;
    return;
  end if;

  v_sku := 'GTIN-' || v_gtin;

  insert into public.catalogue_master
    (sku, name, category_slug, brand, unit_label, mrp_paise, selling_price_paise,
     is_veg, image_url, art_source, stock_default, is_active, barcode,
     source_system, source_url, data_license, image_license, attribution, fetched_at)
  values
    (v_sku, btrim(p_name), coalesce(nullif(btrim(p_category_slug), ''), 'snacks-drinks'),
     nullif(btrim(p_brand), ''), coalesce(nullif(btrim(p_unit_label), ''), '1 unit'),
     p_mrp_paise, p_selling_price_paise, coalesce(p_is_veg, true),
     p_image_url,
     case when p_image_url is null then 'none' else 'photo' end,
     24, true, v_gtin,
     p_source_system, p_source_url, p_data_license, p_image_license, p_attribution, now())
  on conflict (sku) do nothing;

  return query select v_sku, true;
end;
$$;

comment on function public.catalogue_record_barcode(text, text, text, text, text, integer, integer, boolean, text, text, text, text, text, text) is
  'Insert an external (Open Food Facts) row into the master catalogue with its provenance. Never re-prices, never overwrites a curated row.';

revoke all on function public.catalogue_record_barcode(text, text, text, text, text, integer, integer, boolean, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.catalogue_record_barcode(text, text, text, text, text, integer, integer, boolean, text, text, text, text, text, text)
  to service_role;

-- ── 6. The curated rows we already have get their barcodes ───────────────────
--
-- `products.barcode` has been populated since 001, but the master catalogue was
-- built from `products` without carrying it (169 predates this file). Only
-- unambiguous barcodes are adopted: if two SKUs in `products` claim the same
-- packet, neither is copied, because picking one would be a quiet guess and the
-- unique index would refuse the second anyway.

with candidate as (
  select p.sku, public.gtin14(p.barcode) as gtin
    from public.products p
   where p.barcode is not null
     and public.gtin14(p.barcode) is not null
),
unambiguous as (
  select gtin from candidate group by gtin having count(*) = 1
)
update public.catalogue_master m
   set barcode = c.gtin
  from candidate c
  join unambiguous u on u.gtin = c.gtin
 where m.sku = c.sku
   and m.barcode is null;
