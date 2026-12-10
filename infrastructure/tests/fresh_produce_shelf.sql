-- ============================================================================
-- fresh_produce_shelf.sql — the produce shelf is stocked, priced and honest
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `018_zaff_fresh_godown.sql` gave the Fruits & Veggies category eight fruits and
-- no vegetables at all: a shelf that a customer opens once, sees "no sabzi today",
-- and never opens again. `099_fruits_veg_expansion.sql` is the fix — 33 more lines
-- — and this suite is what stops the fix from quietly undoing itself.
--
-- The failures this catches are the ones that render perfectly:
--
--   * a product row lands with no `store_products` row, so the card shows but the
--     tap opens a page that cannot be bought         (F4)
--   * a product row lands with no inventory row, so the card is "out of stock"
--     forever and nobody notices it is a seeding bug, not a sold-out item  (F5)
--   * a produce row is seeded with a barcode. Brandless loose produce has no
--     barcode, and inventing one breaks the ZPIMA rule against fabricated product
--     data — and poisons the Open Food Facts intake, which keys on the barcode (F3)
--   * an item is added without a Hindi name, so a Makrana customer who searches
--     "भिंडी" finds nothing and concludes the shop does not have it       (F2)
--   * a second run of the migration duplicates the shelf               (F6)
--
-- WHAT IS PROVEN (read-only; the transaction is opened and rolled back anyway)
-- ---------------------------------------------------------------------
--   F1  the category exists and holds the full seeded shelf             -> 41+
--   F2  every line carries a Hindi name                                 -> 0 missing
--   F3  no line carries a barcode                                       -> 0
--   F4  every line is buyable in the godown, with sane opening prices    -> 0 missing
--   F5  every line has stock, and available_to_sell is the generated sum -> 0 bad
--   F6  no duplicate slug and no duplicate (store, product) pair         -> 0
--   F7  the shelf actually contains vegetables, not only fruit           -> 10+
--   F8  every SKU in the block is unique                                -> 0
--
-- HOW IT RUNS
-- -----------
--   infrastructure/tests/disposable/run.sh all
--   (or) psql -f infrastructure/tests/fresh_produce_shelf.sql -d <db with all migrations>
--
-- Nothing here impersonates a role: these are data invariants, not policies. The
-- RLS and tamper suites cover the behaviour of the tables themselves.
--
-- The checks only read, but the whole block still runs inside BEGIN … ROLLBACK and
-- `check-db-invariants.mjs` requires that of every suite in this directory: a test
-- file that can reach a production database must be structurally incapable of
-- leaving anything behind, whether or not today's version writes.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_category constant uuid := '44444444-4444-4444-8444-444444444406';
  v_n        int;
  v_bad      int;
BEGIN
  -- F1 · the shelf exists and is stocked
  SELECT count(*) INTO v_n FROM public.products WHERE category_id = v_category;
  IF v_n < 41 THEN
    RAISE EXCEPTION 'F1 FAILED: Fruits & Veggies holds % product(s), expected at least 41 (8 from 018 + 33 from 099)', v_n;
  END IF;
  RAISE NOTICE 'F1 ok: % produce lines listed', v_n;

  -- F2 · Hindi names, without which the shelf is English-only
  SELECT count(*) INTO v_bad
    FROM public.products
   WHERE category_id = v_category AND (hi_name IS NULL OR btrim(hi_name) = '');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F2 FAILED: % produce line(s) have no hi_name — Hindi search cannot find them', v_bad;
  END IF;
  RAISE NOTICE 'F2 ok: every produce line has a Hindi name';

  -- F3 · no invented barcodes on loose produce
  SELECT count(*) INTO v_bad
    FROM public.products
   WHERE category_id = v_category AND barcode IS NOT NULL AND btrim(barcode) <> '';
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F3 FAILED: % produce line(s) carry a barcode — loose produce has none, and a fabricated one is fabricated product data', v_bad;
  END IF;
  RAISE NOTICE 'F3 ok: no produce line claims a barcode';

  -- F4 · every line is actually buyable in the godown, with a sane opening price
  SELECT count(*) INTO v_bad
    FROM public.products p
   WHERE p.category_id = v_category
     AND NOT EXISTS (
       SELECT 1
         FROM public.store_products sp
         JOIN public.stores s ON s.id = sp.store_id
        WHERE sp.product_id = p.id
          AND s.slug = 'zaff-fresh-godown'
          AND sp.selling_price_paise BETWEEN 500 AND 50000
          AND sp.mrp_paise >= sp.selling_price_paise
     );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F4 FAILED: % produce line(s) are listed but not buyable in zaff-fresh-godown (missing store_product, or price out of the 5–500 rupee band, or MRP below the selling price)', v_bad;
  END IF;
  RAISE NOTICE 'F4 ok: every produce line is priced and buyable in the godown';

  -- F5 · stock exists, and the generated column still matches its inputs
  SELECT count(*) INTO v_bad
    FROM public.products p
    JOIN public.store_products sp ON sp.product_id = p.id
    JOIN public.stores s ON s.id = sp.store_id AND s.slug = 'zaff-fresh-godown'
    LEFT JOIN public.inventory inv ON inv.store_product_id = sp.id
   WHERE p.category_id = v_category
     AND (inv.id IS NULL OR inv.on_hand_qty <= 0 OR inv.available_to_sell <> inv.on_hand_qty - inv.reserved_qty);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F5 FAILED: % produce line(s) have no stock row, zero stock, or an available_to_sell that no longer matches on_hand - reserved', v_bad;
  END IF;
  RAISE NOTICE 'F5 ok: every produce line has stock and a consistent available_to_sell';

  -- F6 · re-applying the migration cannot duplicate the shelf
  SELECT count(*) INTO v_bad
    FROM (
      SELECT slug FROM public.products WHERE category_id = v_category GROUP BY slug HAVING count(*) > 1
    ) dup;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F6 FAILED: % slug(s) appear twice in Fruits & Veggies — the migration is not idempotent', v_bad;
  END IF;
  SELECT count(*) INTO v_bad
    FROM (
      SELECT sp.store_id, sp.product_id
        FROM public.store_products sp
        JOIN public.products p ON p.id = sp.product_id
       WHERE p.category_id = v_category
       GROUP BY sp.store_id, sp.product_id HAVING count(*) > 1
    ) dup;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F6 FAILED: % store/product pair(s) are duplicated', v_bad;
  END IF;
  RAISE NOTICE 'F6 ok: no duplicate slugs or store listings';

  -- F7 · it is a sabzi shelf, not another fruit stand
  SELECT count(*) INTO v_n
    FROM public.products
   WHERE category_id = v_category AND sku LIKE 'ZAF-VEG-%';
  IF v_n < 10 THEN
    RAISE EXCEPTION 'F7 FAILED: only % vegetable line(s) — a Fruits & Veggies shelf with no vegetables is the bug 099 exists to fix', v_n;
  END IF;
  RAISE NOTICE 'F7 ok: % vegetable lines plus greens, aromatics and local specialities', v_n;

  -- F8 · SKUs are unique across the block
  SELECT count(*) INTO v_bad
    FROM (
      SELECT sku FROM public.products WHERE category_id = v_category GROUP BY sku HAVING count(*) > 1
    ) dup;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'F8 FAILED: % SKU(s) are duplicated', v_bad;
  END IF;
  RAISE NOTICE 'F8 ok: every SKU is unique';
END $$;

ROLLBACK;

SELECT 'fresh_produce_shelf: all checks completed' AS result;
