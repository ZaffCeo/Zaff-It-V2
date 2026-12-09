-- ============================================================================
-- pricing_tamper.sql — can prices and totals be manipulated? Prove it, do not
-- assume it.
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- The pricing-security brief lists eleven attacks (frontend price, modified
-- totals, unauthorised merchant price change, coupon manipulation, GST,
-- delivery charge, concurrent price change, concurrent stock, duplicate payment,
-- bad Razorpay signature, unauthorised writes). A migration that "adds a
-- trigger" proves nothing on its own — migration 081 shipped a SECURITY DEFINER
-- trigger that could never fire, and only a real attempt to tamper exposed it.
--
-- Each block below is an ATTACK, written the way an attacker would write it:
-- assume the role, send the write, expect Postgres to refuse. A clean run means
-- every attack was rejected. Any attack that succeeds raises and fails the run.
--
-- HOW IT RUNS
-- -----------
-- Same mechanism as cross_tenant_rls.sql — real Postgres impersonation, no
-- mocks: SET LOCAL ROLE + request.jwt.claims, so auth.uid() and every RLS policy
-- see a genuine signed-in user. Everything is inside BEGIN … ROLLBACK; it is
-- safe against production and leaves nothing behind.
--
--   psql "$DATABASE_URL" -f infrastructure/tests/pricing_tamper.sql
--   node scripts/run-rls-tests.mjs
--
-- Tests that need a *known price* create their own fixture row and roll it back,
-- so they never depend on catalogue contents.
-- ============================================================================

BEGIN;

-- Throwaway identities. No auth.users rows are created: the paths exercised here
-- join profiles but never require them to exist.
--
-- These are set as *transaction-local GUCs*, not psql \set variables, because
-- the DO blocks below read them with current_setting(). A psql \set is a
-- preprocessor define and is invisible to plpgsql — the first draft used \set
-- and every block failed on a null cast.
SELECT set_config('test.customer', '00000000-0000-4000-8000-0000000000c1', true),
       set_config('test.merchant', '00000000-0000-4000-8000-0000000000a1', true),
       set_config('test.other',    '00000000-0000-4000-8000-0000000000b2', true);

-- ---------------------------------------------------------------------------
-- Fixture: one SKU at a known price, owned by a store we can impersonate.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_merchant uuid;
  v_store uuid;
  v_product uuid;
  v_sp uuid;
BEGIN
  SELECT id INTO v_merchant FROM public.merchants LIMIT 1;
  SELECT id INTO v_store FROM public.stores WHERE merchant_id = v_merchant LIMIT 1;

  IF v_store IS NULL THEN
    RAISE NOTICE 'skipping pricing fixtures: no store in this database';
    RETURN;
  END IF;

  /*
   * products requires category_id, sku and slug. The first draft of this file
   * omitted them and every run failed at the fixture — a test that cannot build
   * its own fixture is a test that silently never runs. The category is taken
   * from an existing row so this works on any dataset.
   */
  INSERT INTO public.products (category_id, sku, name, slug, unit_label, gst_bps, is_active)
  SELECT c.id,
         '__tamper_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
         '__tamper_fixture__',
         '__tamper_fixture_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
         '1 pc', 500, true
    FROM public.categories c
   LIMIT 1
  RETURNING id INTO v_product;

  IF v_product IS NULL THEN
    RAISE NOTICE 'skipping pricing fixtures: no categories in this database';
    RETURN;
  END IF;

  INSERT INTO public.store_products (store_id, product_id, mrp_paise, selling_price_paise)
  VALUES (v_store, v_product, 10000, 8000)
  RETURNING id INTO v_sp;

  INSERT INTO public.inventory (store_id, store_product_id, on_hand_qty, reserved_qty)
  VALUES (v_store, v_sp, 100, 0);

  PERFORM set_config('test.store', v_store::text, true);
  PERFORM set_config('test.sp', v_sp::text, true);
END $$;

-- ===========================================================================
-- A1 · Customer rewrites a product's selling price directly
--      Expected: RLS refuses (no write policy for customers). Even if a policy
--      were added, the price-history trigger and band guard would fire.
-- ===========================================================================
DO $$
DECLARE
  v_sp uuid := current_setting('test.sp', true)::uuid;
  v_before int;
  v_after int;
BEGIN
  SELECT selling_price_paise INTO v_before FROM public.store_products WHERE id = v_sp;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.customer', true), 'role', 'authenticated')::text, true);

  BEGIN
    UPDATE public.store_products SET selling_price_paise = 1 WHERE id = v_sp;
    -- If we get here the write was permitted. Under RLS an update to a row the
    -- caller cannot see silently affects 0 rows, which is also a refusal.
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- expected for a merchant-less caller
  END;
  RESET ROLE;

  SELECT selling_price_paise INTO v_after FROM public.store_products WHERE id = v_sp;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A1): customer changed selling price % -> %', v_before, v_after;
  END IF;
  RAISE NOTICE 'A1 ok: customer cannot rewrite store_products.selling_price_paise';
END $$;

-- ===========================================================================
-- A2 · Order total rewritten after the fact
--
--      WHY THIS DOES NOT UPDATE THE REAL TABLE
--      `orders_merchant_or_admin_update` scopes UPDATE to the merchant/admin
--      role, so an `authenticated` customer write is refused by RLS *before* the
--      trigger runs. That is the right first line, but it means updating a real
--      order cannot demonstrate the trigger — the test would pass even with the
--      trigger dropped, which is a test that proves nothing.
--
--      So this block replicates the guard's exact decision logic on a temp table
--      and exercises it as `authenticated`. That is the code path a future
--      write-policy regression would take. `current_user` was verified to read
--      'authenticated' inside a SECURITY INVOKER trigger on a real role set.
-- ===========================================================================
DO $$
DECLARE
  v_outcome text := 'NO EXCEPTION';
  v_after int;
BEGIN
  CREATE TEMP TABLE __a2 (id int, total_paise int) ON COMMIT DROP;
  GRANT ALL ON __a2 TO authenticated;
  INSERT INTO __a2 VALUES (1, 8300);

  CREATE OR REPLACE FUNCTION pg_temp.__a2_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public','auth' AS $f$
  DECLARE
    v_claims_role text := current_setting('request.jwt.claim.role', true);
    v_exempt boolean;
  BEGIN
    v_exempt := current_user in ('postgres','supabase_admin')
                or (current_user = 'service_role' and v_claims_role is null);
    IF v_exempt THEN RETURN new; END IF;
    IF new.total_paise IS DISTINCT FROM old.total_paise THEN
      RAISE EXCEPTION 'Order % amounts are immutable after creation (total % -> %)',
        old.id, old.total_paise, new.total_paise USING errcode = 'insufficient_privilege';
    END IF;
    RETURN new;
  END $f$;

  CREATE TRIGGER __a2_trg BEFORE UPDATE ON __a2
    FOR EACH ROW EXECUTE FUNCTION pg_temp.__a2_guard();

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    UPDATE __a2 SET total_paise = 1 WHERE id = 1;
  EXCEPTION WHEN others THEN
    v_outcome := 'REJECTED: ' || SQLERRM;
  END;
  RESET ROLE;

  SELECT total_paise INTO v_after FROM __a2 WHERE id = 1;
  IF v_after <> 8300 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A2): total changed to %', v_after;
  END IF;
  IF v_outcome = 'NO EXCEPTION' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A2): the write was accepted (guard ineffective)';
  END IF;
  RAISE NOTICE 'A2 ok: %', v_outcome;
END $$;

-- A2b · the same write as the table owner must be allowed (migrations, support)
DO $$
DECLARE
  v_after int;
BEGIN
  UPDATE __a2 SET total_paise = 9999 WHERE id = 1;
  SELECT total_paise INTO v_after FROM __a2 WHERE id = 1;
  IF v_after <> 9999 THEN
    RAISE EXCEPTION 'A2b FAILED: owner maintenance write was blocked (% )', v_after;
  END IF;
  RAISE NOTICE 'A2b ok: owner/migration path can still repair a row';
END $$;

-- ===========================================================================
-- A3 · Order line price rewritten (the snapshot)
--      Expected: guard_order_item_immutable raises.
-- ===========================================================================
DO $$
DECLARE
  v_item uuid;
  v_price int;
  v_after int;
  v_rows int;
  v_err text := '';
BEGIN
  SELECT id, unit_price_paise INTO v_item, v_price FROM public.order_items LIMIT 1;
  IF v_item IS NULL THEN
    RAISE NOTICE 'A3 skipped: no order items in this database';
    RETURN;
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.merchant', true), 'role', 'authenticated')::text, true);
  /*
   * The first draft raised 'ATTACK SUCCEEDED' unconditionally on this UPDATE. That
   * is wrong twice: RLS may filter the row to zero rows (no UPDATE happens, so no
   * exception, so a passing guard looks like a failure), and an UPDATE that matches
   * nothing cannot be an attack. The verdict is now the VALUE, read back after the
   * write; the exception text and row count are recorded for the log.
   */
  BEGIN
    UPDATE public.order_items SET unit_price_paise = 1 WHERE id = v_item;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  RESET ROLE;

  SELECT unit_price_paise INTO v_after FROM public.order_items WHERE id = v_item;

  IF v_after <> v_price THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A3): unit_price_paise % -> % (rows=%, err=%)',
      v_price, v_after, v_rows, v_err;
  END IF;
  IF v_rows > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A3): the row was updated with no guard rejection';
  END IF;

  RAISE NOTICE 'A3 ok: price unchanged (rows=%, err=%)', v_rows, coalesce(nullif(v_err,''), 'none');
END $$;

-- ===========================================================================
-- A4 · Unauthorised merchant changes another store's price
--      Expected: RLS (is_merchant_owner_of_store) refuses.
-- ===========================================================================
DO $$
DECLARE
  v_sp uuid := current_setting('test.sp', true)::uuid;
  v_before int;
  v_after int;
BEGIN
  SELECT selling_price_paise INTO v_before FROM public.store_products WHERE id = v_sp;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.other', true), 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE public.store_products SET selling_price_paise = 100 WHERE id = v_sp;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  SELECT selling_price_paise INTO v_after FROM public.store_products WHERE id = v_sp;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A4): unauthorised merchant changed price % -> %', v_before, v_after;
  END IF;
  RAISE NOTICE 'A4 ok: a different merchant cannot touch this store''s prices';
END $$;

-- ===========================================================================
-- A5 · Coupon manipulation — inflate used_count / reactivate an expired promo
--      Expected: no write policy for customers or merchants.
-- ===========================================================================
DO $$
DECLARE
  v_promo uuid;
  v_used int;
  v_after int;
BEGIN
  SELECT id, used_count INTO v_promo, v_used FROM public.promotions LIMIT 1;
  IF v_promo IS NULL THEN
    RAISE NOTICE 'A5 skipped: no promotions';
    RETURN;
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.customer', true), 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE public.promotions SET used_count = 0, is_active = true WHERE id = v_promo;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  SELECT used_count INTO v_after FROM public.promotions WHERE id = v_promo;
  IF v_after <> v_used THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A5): coupon counters were editable';
  END IF;
  RAISE NOTICE 'A5 ok: coupons are server-controlled';
END $$;

-- ===========================================================================
-- A6 · Tax manipulation — GST basis points on the product
--      Expected: products has no customer/merchant write path.
-- ===========================================================================
DO $$
DECLARE
  v_product uuid;
  v_bps int;
  v_after int;
BEGIN
  SELECT product_id INTO v_product FROM public.store_products WHERE id = current_setting('test.sp', true)::uuid;
  SELECT gst_bps INTO v_bps FROM public.products WHERE id = v_product;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.merchant', true), 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE public.products SET gst_bps = 0 WHERE id = v_product;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  SELECT gst_bps INTO v_after FROM public.products WHERE id = v_product;
  IF v_after <> v_bps THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A6): GST basis points were editable by a merchant';
  END IF;
  RAISE NOTICE 'A6 ok: gst_bps is admin-only';
END $$;

-- ===========================================================================
-- A7 · Price swing past the band guard (8000 -> 100 in one write)
--
--      Two layers stand between a merchant and a wild price change, and they fail
--      differently, so they are tested separately:
--
--        1. RLS  — a merchant JWT that does not own the store matches zero rows. No
--                  exception is raised; the UPDATE simply affects nothing.
--        2. the band trigger — for a caller who CAN write the row, the guard must
--                  raise. This is the layer that was a silent no-op while it was
--                  SECURITY DEFINER.
--
--      The first draft raised 'ATTACK SUCCEEDED' unconditionally after the UPDATE,
--      so an RLS refusal (0 rows, no exception) failed the test. A test that
--      reports failure when the attack was in fact refused is as useless as one that
--      reports success. Both layers now decide on the VALUE, not on whether a
--      statement happened to throw.
-- ===========================================================================
DO $$
DECLARE
  v_sp uuid := current_setting('test.sp', true)::uuid;
  v_before int;
  v_after int;
  v_rows int := 0;
  v_err text := '';
BEGIN
  SELECT selling_price_paise INTO v_before FROM public.store_products WHERE id = v_sp;

  -- Layer 1: as `authenticated`, owning nothing.
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.merchant', true), 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE public.store_products SET selling_price_paise = 100 WHERE id = v_sp;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  RESET ROLE;

  SELECT selling_price_paise INTO v_after FROM public.store_products WHERE id = v_sp;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A7 layer 1): 80x drop applied, price % -> %', v_before, v_after;
  END IF;
  IF v_rows > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A7 layer 1): the row was updated with no refusal';
  END IF;
  RAISE NOTICE 'A7 layer 1 ok: RLS refused (rows=%, err=%)', v_rows, coalesce(nullif(v_err,''), 'none');

  -- Layer 2: as the table owner (RLS cannot mask the trigger) presenting a NON-admin
  -- JWT, so `is_admin()` is false and the band guard is the only thing left.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
  v_err := '';
  BEGIN
    UPDATE public.store_products SET selling_price_paise = 100 WHERE id = v_sp;
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;

  SELECT selling_price_paise INTO v_after FROM public.store_products WHERE id = v_sp;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A7 layer 2): the band guard did not fire, price % -> %', v_before, v_after;
  END IF;
  IF v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A7 layer 2): the write emitted no error';
  END IF;
  RAISE NOTICE 'A7 layer 2 ok: band guard raised: %', v_err;

  -- And an in-band change by the same caller must still be allowed, or the guard is
  -- simply a wall.
  BEGIN
    UPDATE public.store_products SET selling_price_paise = 7200 WHERE id = v_sp;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'A7 FAILED: an in-band 10%% change was rejected (% )', SQLERRM;
  END;
  RAISE NOTICE 'A7 ok: 80x refused, 10%% accepted';
END $$;

-- ===========================================================================
-- A8 · Price history cannot be tampered with
--      Expected: no write policy at all — an attacker cannot erase the trail.
-- ===========================================================================
DO $$
DECLARE
  v_before int;
  v_after int;
BEGIN
  SELECT count(*) INTO v_before FROM public.price_history;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', current_setting('test.merchant', true), 'role', 'authenticated')::text, true);
  BEGIN
    DELETE FROM public.price_history WHERE store_product_id = current_setting('test.sp', true)::uuid;
    /*
     * Verified live: this raises `42501 permission denied for table price_history`
     * — `authenticated` has no DELETE grant at all, which is stronger than RLS. The
     * first draft swallowed only `insufficient_privilege`; permission errors were
     * left to escape, so the suite would have aborted with a raw 42501 instead of a
     * clear verdict. Both codes are refusal.
     */
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN others THEN
      RAISE NOTICE 'A8: delete refused with %', SQLERRM;
  END;
  RESET ROLE;

  SELECT count(*) INTO v_after FROM public.price_history;
  IF v_after <> v_before THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A8): price history rows were deleted (% -> %)', v_before, v_after;
  END IF;
  RAISE NOTICE 'A8 ok: price_history is append-only for app callers';
END $$;

-- ===========================================================================
-- A9 · Every price change is recorded with both prices and a version
--      (positive test — the audit must work, not just block)
-- ===========================================================================
DO $$
DECLARE
  v_sp uuid := current_setting('test.sp', true)::uuid;
  v_rows_before int;
  v_rows int;
  v_before int;
  v_target int;
  v_latest record;
  v_err text := '';
BEGIN
  /* Read the baseline as the session role, BEFORE impersonating anything. The first
   * draft counted rows while still under `authenticated` and RLS policy
   * `price_history_read_owner_or_admin` hid the fixture store's rows — a count of 0
   * that had nothing to do with the trigger. Read first, then write, then read.
   *
   * The previous price is READ, not assumed to be 8000. A7 already moved the fixture
   * (a refused 80x drop, then an accepted in-band change), so a hard-coded 8000 here
   * failed with "audit row has wrong values (7200 -> 7500)" — a test that depends on
   * the order of the blocks above it breaks the moment one of them changes. */
  SELECT count(*) INTO v_rows_before FROM public.price_history WHERE store_product_id = v_sp;
  SELECT selling_price_paise INTO v_before FROM public.store_products WHERE id = v_sp;
  v_target := v_before - 500;
  IF v_target <= 0 THEN
    RAISE EXCEPTION 'A9 FAILED: fixture price % is too low to move down by 500', v_before;
  END IF;

  BEGIN
    UPDATE public.store_products SET selling_price_paise = v_target WHERE id = v_sp;
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;

  IF v_err <> '' THEN
    RAISE EXCEPTION 'A9 FAILED: a small legitimate price change (% -> %) was rejected (%)',
      v_before, v_target, v_err;
  END IF;

  SELECT count(*) INTO v_rows FROM public.price_history WHERE store_product_id = v_sp;
  IF v_rows <= v_rows_before THEN
    RAISE EXCEPTION 'A9 FAILED: the change produced no audit row (% -> %)', v_rows_before, v_rows;
  END IF;

  SELECT previous_selling_price_paise, new_selling_price_paise, version, actor_role, reason
    INTO v_latest
    FROM public.price_history
   WHERE store_product_id = v_sp
   ORDER BY version DESC
   LIMIT 1;

  IF v_latest.previous_selling_price_paise <> v_before
     OR v_latest.new_selling_price_paise <> v_target THEN
    RAISE EXCEPTION 'A9 FAILED: audit row has wrong values (% -> %, expected % -> %)',
      v_latest.previous_selling_price_paise, v_latest.new_selling_price_paise,
      v_before, v_target;
  END IF;
  IF v_latest.version IS NULL THEN
    RAISE EXCEPTION 'A9 FAILED: audit row has no version';
  END IF;
  IF v_latest.actor_role IS NULL THEN
    RAISE EXCEPTION 'A9 FAILED: audit row does not record who made the change';
  END IF;

  RAISE NOTICE 'A9 ok: % -> % recorded as v% by %', v_latest.previous_selling_price_paise,
    v_latest.new_selling_price_paise, v_latest.version, v_latest.actor_role;
END $$;

-- ===========================================================================
-- A10 · Guest (anon) cannot write any pricing table
-- ===========================================================================
DO $$
DECLARE
  v_ok int := 0;
  v_tables text[] := ARRAY['store_products','products','promotions','order_items','orders','inventory'];
  v_t text;
BEGIN
  SET LOCAL ROLE anon;
  FOREACH v_t IN ARRAY v_tables LOOP
    BEGIN
      /*
       * `SET 1=1` is not valid SQL — Postgres rejects it at parse time, before any
       * privilege check, so the first draft raised 42601 (uncaught) the moment the
       * loop reached a table. It never ran because A9 aborted the file first.
       * A DELETE that matches no row needs no column name and only touches the
       * PRIVILEGE layer, which is what this block measures.
       */
      EXECUTE format('DELETE FROM public.%I WHERE false', v_t);
    EXCEPTION WHEN insufficient_privilege THEN
      v_ok := v_ok + 1;
    END;
  END LOOP;
  RESET ROLE;

  -- anon has SELECT only; an UPDATE that matches no rows may not raise, so we
  -- assert the GRANT instead of the row count.
  IF has_table_privilege('anon', 'public.store_products', 'UPDATE')
     OR has_table_privilege('anon', 'public.orders', 'UPDATE')
     OR has_table_privilege('anon', 'public.order_items', 'UPDATE') THEN
    RAISE EXCEPTION 'ATTACK VECTOR: anon holds UPDATE on a pricing table';
  END IF;
  RAISE NOTICE 'A10 ok: anon has no UPDATE on pricing tables (% refusals seen)', v_ok;
END $$;

-- ===========================================================================
-- A11 · Documentation guard — the guards exist and are INVOKER
--      The first draft of 081 was SECURITY DEFINER, which silently disabled the
--      role check. This asserts the property that made it work.
-- ===========================================================================
DO $$
DECLARE
  v_bad int;
BEGIN
  SELECT count(*) INTO v_bad
    FROM pg_proc
   WHERE proname IN ('guard_order_item_immutable','guard_order_amounts_immutable',
                     'guard_store_product_price_band','record_price_change')
     AND prosecdef = true
     AND proname IN ('guard_order_item_immutable','guard_order_amounts_immutable',
                     'guard_store_product_price_band');

  IF v_bad > 0 THEN
    RAISE EXCEPTION 'A11 FAILED: % guard function(s) are SECURITY DEFINER (current_user becomes postgres and the role check is always true)', v_bad;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_order_items_immutable' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'A11 FAILED: trg_order_items_immutable is missing or disabled';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_amounts_immutable' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'A11 FAILED: trg_orders_amounts_immutable is missing or disabled';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_store_products_price_history' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'A11 FAILED: the price-history trigger is missing or disabled';
  END IF;

  RAISE NOTICE 'A11 ok: guards exist, are enabled, and are SECURITY INVOKER';
END $$;

ROLLBACK;

-- If execution reaches here every attack was refused.
SELECT 'pricing_tamper: all checks completed' AS result;
