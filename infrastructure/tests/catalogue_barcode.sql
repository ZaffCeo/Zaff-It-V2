-- ============================================================================
-- catalogue_barcode.sql — a scan reaches one row, and an imported row says so
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `193_catalogue_barcode_provenance.sql` turns the master catalogue into
-- something a barcode can address. Two failures matter, and neither looks
-- broken on a screen:
--
--   1. **The scan reaches the wrong row, or no row.** A packet printed
--      8901719101007 (EAN-13), a case label printed 08901719101007 (GTIN-14) and
--      a US import printed 012345678905 (UPC-A) are one article. If the lookup
--      compares strings instead of GTINs, the app says "not in the catalogue"
--      about a product we stock — and the merchant re-adds it, and now there are
--      two.
--   2. **An imported row is indistinguishable from a curated one.** Open Food
--      Facts is ODbL: the credit is not a courtesy, it is the licence. A row with
--      no `source_system`, no `data_license` and no `attribution` cannot honour
--      it, and — worse — an import that can *overwrite* a curated row can replace
--      a correct local name or the operator's price with a crowd-sourced guess.
--
-- WHAT IS PROVEN (all inside BEGIN … ROLLBACK, zero residue)
-- ---------------------------------------------------------
--   B1  EAN-13, GTIN-14 and UPC-A spell the same GTIN                  -> equal
--   B2  a barcode with a wrong check digit is not a barcode            -> null
--   B3  a scan finds the row by any of its forms                       -> 1 / 1 / 1
--   B4  an unknown packet is a miss, not an error                      -> 0
--   B5  recording a new packet inserts exactly one row                 -> true
--   B6  recording it again is idempotent                               -> false, 1 row
--   B7  the second record does NOT re-price the row                    -> price kept
--   B8  a curated row is never overwritten by an import                -> name kept
--   B9  an imported row without a licence is refused                   -> 23514
--   B10 two SKUs cannot claim one packet                               -> 23505
--   B11 an invalid GTIN is refused with a reason                       -> 22023
--   B12 a selling price above MRP is refused                           -> 22023
--   B13 the writer is service-role only; the reader is public          -> grants
--
-- HOW IT RUNS
-- -----------
--   psql "$DATABASE_URL" -f infrastructure/tests/catalogue_barcode.sql
--
-- SAFETY: everything is rolled back. Four throwaway SKUs and their barcodes
-- vanish at ROLLBACK.
-- ============================================================================

begin;

do $$
declare
  -- One invented article, written three legal ways: UPC-A (12 digits), the
  -- GTIN-13 that a zero prefixes it to, and the GTIN-14 that a case label carries.
  v_upca     constant text := '012345678905';
  v_gtin13   constant text := '0012345678905';
  v_gtin14   constant text := '00012345678905';
  v_canon    constant text := '00012345678905';
  v_wrong    constant text := '0012345678906';   -- one digit changed, fails the check
  v_sku      text;
  v_created  boolean;
  v_name     text;
  v_mrp      integer;
  v_count    integer;
begin
  -- B1 · one article, three spellings ---------------------------------------
  if public.gtin14(v_gtin13) is distinct from v_canon then
    raise exception 'B1 FAILED: EAN-13 did not canonicalise -> %', public.gtin14(v_gtin13);
  end if;
  if public.gtin14(v_gtin14) is distinct from public.gtin14(v_gtin13) then
    raise exception 'B1 FAILED: the GTIN-14 and the EAN-13 disagree';
  end if;
  if public.gtin14(v_upca) is distinct from public.gtin14(v_gtin13) then
    raise exception 'B1 FAILED: UPC-A % is not the same article as % (%)', v_upca, v_gtin13,
      public.gtin14(v_upca);
  end if;
  raise notice 'B1 ok: EAN-13, GTIN-14 and UPC-A are one GTIN';

  -- B2 · a wrong check digit is not a barcode -------------------------------
  if public.gtin14(v_wrong) is not null then
    raise exception 'B2 FAILED: % passed the check digit', v_wrong;
  end if;
  if public.gtin14('123') is not null or public.gtin14('') is not null
     or public.gtin14('890123456789012345') is not null then
    raise exception 'B2 FAILED: a wrong length was accepted';
  end if;
  raise notice 'B2 ok: length and check digit are both enforced';

  -- B5 · a new packet lands once -------------------------------------------
  select r.master_sku, r.created into v_sku, v_created
    from public.catalogue_record_barcode(
      v_gtin13, 'Sharma Ji Soap 75 g', 'Sharma Ji', '75 g', 'personal-care',
      4500, 4000, true, 'https://images.example.in/0012345678905.jpg',
      'openfoodfacts', 'https://world.openfoodfacts.org/product/0012345678905',
      'ODbL-1.0', 'CC-BY-SA-3.0', 'Open Food Facts contributors') r;

  if v_created is not true then
    raise exception 'B5 FAILED: a new packet was not recorded as new';
  end if;
  raise notice 'B5 ok: recorded as %', v_sku;

  -- B3 · the same packet, three spellings, one row --------------------------
  select count(*) into v_count from public.catalogue_lookup_barcode(v_gtin13);
  if v_count <> 1 then
    raise exception 'B3 FAILED: EAN-13 scan reached % rows', v_count;
  end if;
  select count(*) into v_count from public.catalogue_lookup_barcode(v_gtin14);
  if v_count <> 1 then
    raise exception 'B3 FAILED: GTIN-14 scan reached % rows', v_count;
  end if;
  select count(*) into v_count from public.catalogue_lookup_barcode(v_upca);
  if v_count <> 1 then
    raise exception 'B3 FAILED: UPC-A scan reached % rows', v_count;
  end if;
  raise notice 'B3 ok: every spelling reaches one row';

  -- B4 · an unknown packet is a miss ---------------------------------------
  /* 9999999999994 is a valid GTIN that no real packet carries — a miss we can
   * name without depending on what the rest of the catalogue happens to hold. */
  select count(*) into v_count from public.catalogue_lookup_barcode('9999999999994');
  if v_count <> 0 then
    raise exception 'B4 FAILED: an unknown packet matched % rows', v_count;
  end if;
  raise notice 'B4 ok: a miss is zero rows, not an error';

  -- B6/B7 · re-recording is idempotent, and does not re-price ---------------
  select r.master_sku, r.created into v_sku, v_created
    from public.catalogue_record_barcode(
      v_gtin14, 'Sharma Ji Soap 75 g', 'Sharma Ji', '75 g', 'personal-care',
      99900, 88800, true, 'https://images.example.in/0012345678905.jpg',
      'openfoodfacts', 'https://world.openfoodfacts.org/product/0012345678905',
      'ODbL-1.0', 'CC-BY-SA-3.0', 'Open Food Facts contributors') r;

  if v_created is not false then
    raise exception 'B6 FAILED: the second record claimed it created a new row';
  end if;
  select count(*) into v_count from public.catalogue_master m
   where m.barcode = public.gtin14(v_gtin13);
  if v_count <> 1 then
    raise exception 'B6 FAILED: % rows now claim the packet', v_count;
  end if;
  select m.mrp_paise into v_mrp from public.catalogue_master m
   where m.barcode = public.gtin14(v_gtin13);
  if v_mrp <> 4500 then
    raise exception 'B7 FAILED: the import re-priced the row to % paise', v_mrp;
  end if;
  raise notice 'B6/B7 ok: one row, and the price the operator set';

  -- B8 · a curated row is not the import''s to rename ----------------------
  insert into public.catalogue_master
    (sku, name, category_slug, brand, unit_label, mrp_paise, selling_price_paise, barcode)
  values ('TEST-CURATED-1', 'Makrana Atta (operator)', 'atta-rice-dal', 'Local mill',
          '5 kg', 31000, 28900, public.gtin14('8907654321012'));

  perform public.catalogue_record_barcode(
    '8907654321012', 'MAKRANA ATTA WHOLE WHEAT 5KG', 'Some Brand', '5 kg', 'atta-rice-dal',
    99900, 88800, true, 'https://images.example.in/8907654321012.jpg',
    'openfoodfacts', 'https://world.openfoodfacts.org/product/8907654321012',
    'ODbL-1.0', 'CC-BY-SA-3.0', 'Open Food Facts contributors');

  select m.name, m.mrp_paise into v_name, v_mrp
    from public.catalogue_master m where m.sku = 'TEST-CURATED-1';
  if v_name <> 'Makrana Atta (operator)' or v_mrp <> 31000 then
    raise exception 'B8 FAILED: the import rewrote a curated row (%, %)', v_name, v_mrp;
  end if;
  raise notice 'B8 ok: a curated row keeps its name and its price';

  -- B9 · an imported row without a licence cannot exist ---------------------
  begin
    insert into public.catalogue_master
      (sku, name, category_slug, unit_label, mrp_paise, selling_price_paise, source_system, image_url)
    values ('TEST-NOLICENCE', 'Unlicensed', 'snacks-drinks', '1 unit', 100, 90,
            'openfoodfacts', 'https://images.example.in/x.jpg');
    raise exception 'B9 FAILED: an imported row with no licence was accepted';
  exception when check_violation then
    null;  -- 23514, as intended
  end;
  raise notice 'B9 ok: provenance is a constraint, not a habit';

  -- B10 · two SKUs cannot claim one packet ---------------------------------
  begin
    insert into public.catalogue_master
      (sku, name, category_slug, unit_label, mrp_paise, selling_price_paise, barcode)
    values ('TEST-DUP-1', 'Second copy', 'snacks-drinks', '1 unit', 500, 400,
            public.gtin14(v_gtin13));
    raise exception 'B10 FAILED: a second SKU claimed the same packet';
  exception when unique_violation then
    null;  -- 23505, as intended
  end;
  raise notice 'B10 ok: one packet, one row';

  -- B11/B12 · the writer refuses what it cannot stand behind ---------------
  begin
    perform public.catalogue_record_barcode(
      v_wrong, 'Bad check digit', null, '1 unit', null, 100, 90, true, null,
      'openfoodfacts', null, 'ODbL-1.0', null, 'Open Food Facts contributors');
    raise exception 'B11 FAILED: an invalid GTIN was recorded';
  exception when invalid_parameter_value then
    null;  -- 22023
  end;

  begin
    perform public.catalogue_record_barcode(
      '9999999999994', 'Price above MRP', null, '1 unit', null, 100, 200, true, null,
      'openfoodfacts', null, 'ODbL-1.0', null, 'Open Food Facts contributors');
    raise exception 'B12 FAILED: a selling price above MRP was recorded';
  exception when invalid_parameter_value then
    null;  -- 22023
  end;
  raise notice 'B11/B12 ok: bad barcodes and bad prices are refused by name';

  -- B13 · the phone reads, only the server writes ---------------------------
  if not has_function_privilege('anon', 'public.catalogue_lookup_barcode(text)', 'execute') then
    raise exception 'B13 FAILED: anon cannot look a barcode up — the scan screen breaks';
  end if;
  if has_function_privilege('anon', 'public.catalogue_record_barcode(text,text,text,text,text,integer,integer,boolean,text,text,text,text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.catalogue_record_barcode(text,text,text,text,text,integer,integer,boolean,text,text,text,text,text,text)', 'execute') then
    raise exception 'B13 FAILED: a client can write the master catalogue';
  end if;
  if not has_function_privilege('service_role', 'public.catalogue_record_barcode(text,text,text,text,text,integer,integer,boolean,text,text,text,text,text,text)', 'execute') then
    raise exception 'B13 FAILED: the ingest cannot write — imports would fail silently';
  end if;
  raise notice 'B13 ok: read to anon, write to service_role';

  raise notice 'catalogue_barcode: all checks passed';
end $$;

rollback;

select 'catalogue_barcode: all checks completed' as result;
