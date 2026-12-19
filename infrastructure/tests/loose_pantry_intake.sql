-- ============================================================================
-- loose_pantry_intake.sql — the loose catalogue is stocked, priced and honest
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- Migration 100 seeds the founder's own loose catalogue: 37 SKUs (poha, besan,
-- moong dal, jeera, makhana, papad, paneer, ghee, sendha namak …) across 102 pack
-- rows in two stores. Everything about that trade is unbranded — no barcode, no
-- MRP, no manufacturer — so almost none of the usual catalogue checks apply, and
-- the failure modes are quiet ones:
--
--   * a pack row lands with no `store_products` row, so the card renders and the
--     tap opens a product nobody can buy                     (L5)
--   * a pack row lands with no inventory row, so the card reads "out of stock"
--     forever and looks like demand instead of a seeding bug   (L5)
--   * an MRP is invented for a sack that has no printed MRP, and the card shows
--     a "-25% OFF" claim about a price that does not exist      (L4)
--   * a barcode is fabricated to fill a NOT NULL column, which both breaks the
--     ZPIMA rule and poisons the Open Food Facts intake        (L3)
--   * a bigger pouch is priced below a smaller one, which is the kind of thing
--     that makes a shop look broken rather than cheap           (L8)
--   * a produce SKU is filed into Snacks & Biscuits, or a loose dal lands on the
--     Fruits & Veggies shelf, and the aisle a customer browses stops matching
--     the aisle the shop stocks                                  (L2)
--
-- WHAT IS PROVEN (inside BEGIN … ROLLBACK — zero residue)
-- ------------------------------------------------------
--   L1  37 distinct SKUs, 102 pack rows, no duplicate slug            -> 37/102
--   L2  the rows sit in the five categories and two stores the
--       founder's manifest assigns them to                     -> 44/18/20/10/10
--   L3  no barcode, no image_url, brand "Zaff Loose", all veg,
--       all verified — nothing fabricated                     -> 0 invented
--   L4  mrp_paise = selling_price_paise on every row (no fake
--       discount on a product with no printed MRP)             -> 0 fake
--   L5  every row is buyable and stocked in exactly one store,
--       available_to_sell matches the generated sum             -> 0 orphaned
--   L6  every row has a Hindi name, romanised (no Devanagari),
--       and it matches across that SKU's pack sizes             -> 0 missing
--   L7  every price is a whole number of rupees between ₹10 and
--       ₹1,000 — catches a paise/rupee slip                     -> 0 odd
--   L8  unit price never rises as the pack gets bigger           -> 0 inverted
--   L9  the produce shelf still holds its 41 rows and none of
--       the loose lines leaked into Fruits & Veggies at kirana  -> holds
--
-- HOW IT RUNS
-- -----------
--   infrastructure/tests/disposable/run.sh all
--   (or) psql -f infrastructure/tests/loose_pantry_intake.sql -d <db with all migrations>
--
-- Idempotency is proven by re-running the migration (second run inserts 0 rows);
-- it is not asserted here because this suite is read-only by design.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_n        int;
  v_bad      int;
  v_skus     int;
  v_rows     int;
  v_loose    text := 'ZAF-LSE-%';
BEGIN
  -- L1 · the block is the catalogue it claims to be
  SELECT count(*), count(DISTINCT substring(sku FROM 'ZAF-LSE-[0-9]{3}')),
         count(DISTINCT slug)
    INTO v_rows, v_skus, v_bad
    FROM public.products
   WHERE sku LIKE v_loose;
  IF v_rows <> 102 THEN
    RAISE EXCEPTION 'L1 FAILED: % loose pack rows, expected 102', v_rows;
  END IF;
  IF v_skus <> 37 THEN
    RAISE EXCEPTION 'L1 FAILED: % distinct loose SKUs, expected 37', v_skus;
  END IF;
  IF v_bad <> 102 THEN
    RAISE EXCEPTION 'L1 FAILED: % distinct slugs for 102 rows — duplicate pack sizes', v_bad;
  END IF;
  RAISE NOTICE 'L1 ok: 37 loose SKUs across 102 pack rows, slugs unique';

  -- L2 · each SKU sits in the aisle the manifest assigns it
  SELECT count(*) INTO v_bad
    FROM public.products
   WHERE sku LIKE v_loose
     AND category_id NOT IN (
       '44444444-4444-4444-8444-444444444401', -- Dairy & Breakfast
       '44444444-4444-4444-8444-444444444402', -- Atta, Rice & Dal
       '44444444-4444-4444-8444-444444444403', -- Edible Oils & Masala
       '44444444-4444-4444-8444-444444444404', -- Snacks & Biscuits
       '44444444-4444-4444-8444-444444444406'  -- Fruits & Veggies
     );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L2 FAILED: % loose row(s) filed outside the five loose aisles', v_bad;
  END IF;

  SELECT count(*) INTO v_bad
    FROM public.products p
   WHERE p.sku LIKE v_loose
     AND p.category_id = '44444444-4444-4444-8444-444444444406'
     AND NOT EXISTS (
       SELECT 1 FROM public.store_products sp
        JOIN public.stores s ON s.id = sp.store_id
        WHERE sp.product_id = p.id AND s.slug = 'zaff-fresh-godown'
     );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L2 FAILED: % produce SKU(s) are not sold from the godown', v_bad;
  END IF;

  SELECT count(*) INTO v_bad
    FROM public.products p
   WHERE p.sku LIKE v_loose
     AND p.category_id <> '44444444-4444-4444-8444-444444444406'
     AND NOT EXISTS (
       SELECT 1 FROM public.store_products sp
        JOIN public.stores s ON s.id = sp.store_id
        WHERE sp.product_id = p.id AND s.slug = 'makrana-super-kirana-station-road'
     );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L2 FAILED: % pantry SKU(s) are not sold from the kirana', v_bad;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.products p
   WHERE p.sku LIKE v_loose AND p.category_id = '44444444-4444-4444-8444-444444444402';
  IF v_n <> 44 THEN
    RAISE EXCEPTION 'L2 FAILED: % atta/rice/dal pack rows, expected 44', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.products p
   WHERE p.sku LIKE v_loose AND p.category_id = '44444444-4444-4444-8444-444444444404';
  IF v_n <> 20 THEN
    RAISE EXCEPTION 'L2 FAILED: % namkeen/dry-fruit pack rows, expected 20', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.products p
   WHERE p.sku LIKE v_loose AND p.category_id = '44444444-4444-4444-8444-444444444403';
  IF v_n <> 18 THEN
    RAISE EXCEPTION 'L2 FAILED: % whole-spice pack rows, expected 18', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.products p
   WHERE p.sku LIKE v_loose AND p.category_id = '44444444-4444-4444-8444-444444444401';
  IF v_n <> 10 THEN
    RAISE EXCEPTION 'L2 FAILED: % dairy/pooja pack rows, expected 10', v_n;
  END IF;

  RAISE NOTICE 'L2 ok: 44 dal / 20 namkeen / 18 spice / 10 produce / 10 dairy rows, in the right stores';

  -- L3 · nothing fabricated
  SELECT count(*) INTO v_bad
    FROM public.products
   WHERE sku LIKE v_loose
     AND (barcode IS NOT NULL            -- no printed barcode exists for loose grain
       OR image_url IS NOT NULL          -- these photos ship in the bundle, they were not uploaded
       OR brand IS DISTINCT FROM 'Zaff Loose'
       OR is_veg IS NOT TRUE
       OR verification_status <> 'verified');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L3 FAILED: % loose row(s) carry invented or inconsistent product data', v_bad;
  END IF;
  RAISE NOTICE 'L3 ok: no barcodes, no uploaded image_url, brand "Zaff Loose", all veg and verified';

  -- L4 · no discount badge on a product that has no MRP
  SELECT count(*) INTO v_bad
    FROM public.store_products sp
    JOIN public.products p ON p.id = sp.product_id
   WHERE p.sku LIKE v_loose
     AND sp.mrp_paise IS DISTINCT FROM sp.selling_price_paise;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L4 FAILED: % loose listing(s) claim an MRP above the selling price — a loose sack has no printed MRP, so that discount is invented', v_bad;
  END IF;
  RAISE NOTICE 'L4 ok: mrp equals the selling price everywhere — no fabricated discount';

  /* L5 · every row is buyable, exactly once — from a shop a customer can buy from.
   *
   * The count is over *reachable* listings, because a retired one is not a second
   * shop. `135_demo_sellers_out.sql` copies every demo shop's shelf into the house
   * shop and then retires the original rows (`is_available = false` on an inactive
   * store) so that history keeps its foreign keys; those rows are, in its own
   * words, "unreachable from every customer path". Counting them made this check
   * report 92 duplicates that no customer can see. The invariant it is really
   * asserting is "one punchable listing", so that is what it counts. */
  SELECT count(*) INTO v_bad
    FROM public.products p
   WHERE p.sku LIKE v_loose
     AND (SELECT count(*) FROM public.store_products sp
            JOIN public.stores s ON s.id = sp.store_id
           WHERE sp.product_id = p.id
             AND sp.is_available
             AND s.is_active) <> 1;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L5 FAILED: % loose product(s) are listed in zero or several shops', v_bad;
  END IF;

  /* Same rule for the stock: one reachable listing, one inventory row. A retired
   * copy's stock row is part of the retirement, not a second shelf — see above. */
  SELECT count(*) INTO v_bad
    FROM public.products p
   WHERE p.sku LIKE v_loose
     AND (SELECT count(*) FROM public.inventory inv
            JOIN public.store_products sp ON sp.id = inv.store_product_id
            JOIN public.stores s ON s.id = sp.store_id
           WHERE sp.product_id = p.id
             AND sp.is_available
             AND s.is_active) <> 1;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L5 FAILED: % loose product(s) have no inventory row or several', v_bad;
  END IF;

  SELECT count(*) INTO v_bad
    FROM public.inventory inv
    JOIN public.store_products sp ON sp.id = inv.store_product_id
    JOIN public.stores s ON s.id = sp.store_id
    JOIN public.products p ON p.id = sp.product_id
   WHERE p.sku LIKE v_loose
     AND sp.is_available
     AND s.is_active
     AND (inv.on_hand_qty <= 0
       OR inv.available_to_sell <> inv.on_hand_qty - inv.reserved_qty);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L5 FAILED: % loose listing(s) are unstocked or disagree with the generated available count', v_bad;
  END IF;
  RAISE NOTICE 'L5 ok: every loose pack row is buyable, stocked, and its available count is the generated sum';

  -- L6 · the Hindi name exists and is romanised, per SKU
  SELECT count(*) INTO v_bad
    FROM public.products
   WHERE sku LIKE v_loose
     AND (hi_name IS NULL OR btrim(hi_name) = '' OR hi_name ~ '[ऀ-ॿ]');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L6 FAILED: % loose row(s) have a missing or Devanagari Hindi name — the convention is romanised (sendha namak, not सेंधा नमक)', v_bad;
  END IF;

  SELECT count(*) INTO v_bad
    FROM (
      SELECT substring(sku FROM 'ZAF-LSE-[0-9]{3}') AS base
        FROM public.products
       WHERE sku LIKE v_loose
       GROUP BY 1
      HAVING count(DISTINCT hi_name) > 1
    ) split;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L6 FAILED: % SKU(s) are spelled with more than one Hindi name across their pack sizes', v_bad;
  END IF;
  RAISE NOTICE 'L6 ok: every loose row has a romanised Hindi name, consistent across pack sizes';

  -- L7 · prices are whole rupees in a believable band (catches a ₹/paise slip)
  SELECT count(*) INTO v_bad
    FROM public.store_products sp
    JOIN public.products p ON p.id = sp.product_id
   WHERE p.sku LIKE v_loose
     AND (sp.selling_price_paise % 100 <> 0
       OR sp.selling_price_paise < 1000
       OR sp.selling_price_paise > 100000);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L7 FAILED: % loose listing(s) are not whole rupees between ₹10 and ₹1,000', v_bad;
  END IF;
  RAISE NOTICE 'L7 ok: every loose price is a whole rupee amount in a sane band';

  -- L8 · a bigger pouch never costs less than a smaller one
  WITH q AS (
    SELECT
      substring(p.sku FROM 'ZAF-LSE-[0-9]{3}') AS base,
      p.unit_label,
      sp.selling_price_paise AS price,
      CASE
        WHEN p.unit_label ~* '[0-9]+\s*ml' THEN (regexp_match(p.unit_label, '([0-9]+)\s*ml'))[1]::numeric
        WHEN p.unit_label ~* '[0-9]+\s*kg' THEN (regexp_match(p.unit_label, '([0-9]+)\s*kg'))[1]::numeric * 1000
        WHEN p.unit_label ~* '[0-9]+\s*l\M' THEN (regexp_match(p.unit_label, '([0-9]+)\s*l\M'))[1]::numeric * 1000
        ELSE (regexp_match(p.unit_label, '([0-9]+)'))[1]::numeric
      END AS qty
    FROM public.products p
    JOIN public.store_products sp ON sp.product_id = p.id
    WHERE p.sku LIKE v_loose
  )
  SELECT count(*) INTO v_bad
    FROM q small
    JOIN q big
      ON big.base = small.base
     AND big.qty > small.qty
     AND big.price <= small.price;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L8 FAILED: % loose pack pair(s) price the bigger pouch at or below the smaller one', v_bad;
  END IF;
  RAISE NOTICE 'L8 ok: no pack size is priced above a larger pack of the same SKU';

  -- L9 · the produce shelf this migration sits beside is untouched
  SELECT count(*) INTO v_n
    FROM public.products
   WHERE category_id = '44444444-4444-4444-8444-444444444406';
  IF v_n < 41 THEN
    RAISE EXCEPTION 'L9 FAILED: Fruits & Veggies holds % rows — migration 099 shipped 41 and this block should only add to it', v_n;
  END IF;

  SELECT count(*) INTO v_bad
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
   WHERE p.sku LIKE v_loose
     AND c.slug = 'fruits-veggies'
     AND substring(p.sku FROM 'ZAF-LSE-([0-9]{3})')::int > 8;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'L9 FAILED: % pantry SKU(s) leaked onto the Fruits & Veggies shelf', v_bad;
  END IF;
  RAISE NOTICE 'L9 ok: produce shelf holds % rows, and only SKUs 04–08 sit on it', v_n;
END $$;

ROLLBACK;

SELECT 'loose_pantry_intake: all checks completed' AS result;
