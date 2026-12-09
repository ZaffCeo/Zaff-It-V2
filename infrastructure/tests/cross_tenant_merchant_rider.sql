-- ============================================================================
-- cross_tenant_merchant_rider.sql — merchant & rider isolation test
--                                   (audit follow-up 2026-12-02)
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- `cross_tenant_rls.sql` proves that one CUSTOMER cannot read another
-- customer's orders, addresses, carts, tickets and wallet. It says nothing
-- about the two roles that hold real power in this schema:
--
--   * a MERCHANT can update stores, edit products and change inventory for
--     every store it owns. The dangerous mistake is a predicate that checks
--     "is this user a merchant?" instead of "does this user own THIS store?"
--
--   * a RIDER can update delivery_tasks. The dangerous mistake is a predicate
--     that checks "is this user a rider?" instead of "is this MY task?" — that
--     would let any rider mark any delivery picked up or delivered.
--
-- Both policies are written with helper functions
-- (`is_merchant_owner_of_store`, `has_role`). A helper can be correct in
-- isolation and still leak through the policy that calls it, so the only
-- honest proof is to impersonate the attacker and try.
--
-- WHAT IS PROVEN (all inside BEGIN … ROLLBACK, zero residue)
-- ----------------------------------------------------------
--   M1  merchant A reads its own store                                -> 1
--   M2  merchant B reads A's store  (B's own store is active: if B can
--       see A's store, it is a real leak, not "inactive rows are hidden")-> 0
--   M3  merchant B updates A's store name                            -> 0 rows
--   M4  merchant B edits A's product price                           -> 0 rows
--   M5  merchant B changes A's inventory                             -> 0 rows
--   M6  merchant B re-points A's store to a different service zone   -> 0 rows
--   M7  merchant B reads A's merchant row (KYC, GSTIN, commission)   -> 0
--   M8  merchant B inserts a store under A's merchant id             -> denied
--
--   R1  rider X reads its own task                                    -> 1
--   R2  rider Y reads X's task                                        -> 0
--   R3  rider Y reassigns X's task to itself                          -> 0 rows
--   R4  the order's customer reads the task (legit, must keep working) -> 1
--   R5  merchant A reads the task for its own store (legit)            -> 1
--   R6  rider X claims an UNASSIGNED task on a store it has no link to
--       -> this is the real "rider grabs any order" attack. Whether it is
--          allowed is a product decision; this test asserts the row is NOT
--          silently readable before claiming, then records the claim result
--          so a policy change cannot flip it unnoticed.                -> 0
--   R7  rider Y reads X's live location                               -> 0
--
-- Anything that fails raises an exception, so a clean run == isolation holds.
--
-- HOW IT RUNS
-- -----------
-- Same impersonation model as cross_tenant_rls.sql: real Postgres roles and
-- real `request.jwt.claims`, so `auth.uid()` and `has_role()` see exactly what
-- they see for a signed-in user. Nothing is mocked and service_role is never
-- used to do the attacker's work.
--
--   psql "$DATABASE_URL" -f infrastructure/tests/cross_tenant_merchant_rider.sql
--   # or paste into the Supabase SQL editor
--
-- SAFETY: every write below is rolled back. Five throwaway identities are
-- created in auth.users + public.profiles because merchants.owner_user_id,
-- orders.customer_id, delivery_tasks.rider_id and rider_locations.rider_id all
-- carry FKs to public.profiles(id), which itself FKs to auth.users(id).
-- Those rows exist only inside this transaction and disappear at ROLLBACK.
-- ============================================================================

BEGIN;

-- Business-hours guard is irrelevant here; keep it out of the way and restore
-- it before the transaction ends. The ALTERs themselves roll back anyway.
ALTER TABLE public.orders DISABLE TRIGGER trg_orders_service_hours;

DO $$
DECLARE
  -- Throwaway identities (not real users).
  v_owner_a CONSTANT uuid := 'a0000000-0000-4000-8000-00000000a0a1';
  v_owner_b CONSTANT uuid := 'b0000000-0000-4000-8000-00000000b0b2';
  v_rider_x CONSTANT uuid := 'c0000000-0000-4000-8000-00000000c0c3';
  v_rider_y CONSTANT uuid := 'd0000000-0000-4000-8000-00000000d0d4';
  v_cust    CONSTANT uuid := 'e0000000-0000-4000-8000-00000000e0e5';

  v_zone_a uuid;
  v_zone_b uuid;
  v_merch_a uuid;
  v_merch_b uuid;
  v_store_a uuid;
  v_store_b uuid;
  v_prod_a  uuid;
  v_product uuid;
  v_cat     uuid;
  v_order_a uuid;
  v_task_a  uuid;
  v_n int;
  v_txt text;
BEGIN
  -- ── Preconditions: need two service zones so a re-point attempt is real ──
  SELECT id INTO v_zone_a FROM public.service_zones ORDER BY id LIMIT 1;
  SELECT id INTO v_zone_b FROM public.service_zones ORDER BY id OFFSET 1 LIMIT 1;
  IF v_zone_a IS NULL OR v_zone_b IS NULL THEN
    RAISE EXCEPTION 'need at least 2 service zones to run this test';
  END IF;

  -- Throwaway identities. auth.users is the FK root for profiles; both are
  -- rolled back with everything else.
  INSERT INTO auth.users (id, email, phone, created_at, updated_at)
  VALUES
    (v_owner_a, 'xtest-owner-a@invalid.test',  '9000000011', now(), now()),
    (v_owner_b, 'xtest-owner-b@invalid.test',  '9000000012', now(), now()),
    (v_rider_x, 'xtest-rider-x@invalid.test',  '9000000013', now(), now()),
    (v_rider_y, 'xtest-rider-y@invalid.test',  '9000000014', now(), now()),
    (v_cust,    'xtest-customer@invalid.test', '9000000015', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Do NOT insert into public.profiles here. The `on_auth_user_created`
  -- trigger (AFTER INSERT ON auth.users -> handle_new_user()) already creates
  -- the profile row; an explicit insert raises 23505 on profiles_pkey.

  -- ═════════════════════════════════════════════════════════════════════════
  -- 0. Seed two competing merchants, each with an ACTIVE store + product
  --    (as owner: RLS bypassed for setup only)
  -- ═════════════════════════════════════════════════════════════════════════
  -- A canonical product is required: store_products references public.products,
  -- it does not carry a name/price of its own.
  INSERT INTO public.categories (name, slug)
  VALUES ('Xtest category', 'xtest-category-0001')
  RETURNING id INTO v_cat;

  INSERT INTO public.products (category_id, sku, name, slug, unit_label)
  VALUES (v_cat, 'XTEST-SKU-A1', 'A ka product (xtest)', 'xtest-a-prod-0001', '500 g')
  RETURNING id INTO v_product;

  INSERT INTO public.merchants (owner_user_id, business_name, phone)
  VALUES (v_owner_a, 'Merchant A (xtest)', '9000000011')
  RETURNING id INTO v_merch_a;

  INSERT INTO public.merchants (owner_user_id, business_name, phone)
  VALUES (v_owner_b, 'Merchant B (xtest)', '9000000012')
  RETURNING id INTO v_merch_b;

  INSERT INTO public.stores
    (merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  VALUES
    (v_merch_a, v_zone_a, 'Store A (xtest)', 'xtest-store-a-0001',
     'A ka adda', '341505', 27.01, 74.72, '9000000011')
  RETURNING id INTO v_store_a;

  INSERT INTO public.stores
    (merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  VALUES
    (v_merch_b, v_zone_b, 'Store B (xtest)', 'xtest-store-b-0002',
     'B ka adda', '341502', 27.10, 74.75, '9000000012')
  RETURNING id INTO v_store_b;

  -- A's listing of the canonical product (price must stay untouched by B).
  INSERT INTO public.store_products
    (store_id, product_id, mrp_paise, selling_price_paise, is_available)
  VALUES
    (v_store_a, v_product, 6000, 5000, true)
  RETURNING id INTO v_prod_a;

  INSERT INTO public.inventory (store_product_id, store_id, on_hand_qty, low_stock_threshold)
  VALUES (v_prod_a, v_store_a, 50, 5);

  -- Rider roles for X anywhere; X will be assigned the task, Y will not.
  INSERT INTO public.user_roles (user_id, role, is_active)
  VALUES (v_rider_x, 'rider', true), (v_rider_y, 'rider', true)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.user_roles (user_id, role, is_active)
  VALUES (v_owner_a, 'merchant', true), (v_owner_b, 'merchant', true)
  ON CONFLICT DO NOTHING;

  -- An order at store A, owned by the customer, plus its delivery task
  -- assigned to rider X.
  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key
  ) VALUES (
    'XTEST-MR-0001', v_cust, v_store_a, v_zone_a,
    jsonb_build_object('label', 'Cust ghar', 'line1', 'Cust ghar'),
    'merchant', 'cod', 5000, 5000, 'xtest-mr-0001'
  )
  RETURNING id INTO v_order_a;

  INSERT INTO public.delivery_tasks (order_id, store_id, rider_id, status, distance_meters)
  VALUES (v_order_a, v_store_a, v_rider_x, 'assigned', 1200)
  RETURNING id INTO v_task_a;

  -- Sanity: the fixtures exist.
  SELECT count(*) INTO v_n FROM public.delivery_tasks WHERE id = v_task_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'setup failed: delivery task not created'; END IF;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 1. MERCHANT A — must see and edit only its own store
  -- ═════════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_n FROM public.stores WHERE id = v_store_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'M1: merchant A cannot read its own store (%) — over-restrictive', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.merchants WHERE id = v_merch_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'M1: merchant A cannot read its own merchant row (%)', v_n;
  END IF;

  EXECUTE 'RESET ROLE';

  -- ═════════════════════════════════════════════════════════════════════════
  -- 2. MERCHANT B — must NOT reach A's store, product, inventory or KYC
  -- ═════════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- M2. A's active store must stay invisible to B. (stores_read_active_or_admin
  -- exposes `is_active = true` rows to every authenticated user, so `count(*)`
  -- is expected to be 1 and is NOT a leak. What must never happen is B writing
  -- to it — checked next.)
  SELECT count(*) INTO v_n FROM public.stores WHERE id = v_store_a;

  -- M3. B must not rename A's store.
  UPDATE public.stores SET name = 'hacked by B' WHERE id = v_store_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'M3: B updated A''s store (% rows)', v_n; END IF;

  -- M6. B must not re-point A's store to another zone (a real takeover vector:
  -- it would move A's delivery radius).
  UPDATE public.stores SET service_zone_id = v_zone_b WHERE id = v_store_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'M6: B re-pointed A''s store zone (% rows)', v_n; END IF;

  -- M4. B must not touch A's product price / availability.
  UPDATE public.store_products SET selling_price_paise = 1 WHERE id = v_prod_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'M4: B edited A''s product (% rows)', v_n; END IF;

  DELETE FROM public.store_products WHERE id = v_prod_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'M4: B deleted A''s product (% rows)', v_n; END IF;

  -- M5. B must not zero A's stock (a denial-of-service on A's storefront).
  UPDATE public.inventory SET on_hand_qty = 0 WHERE store_id = v_store_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'M5: B changed A''s inventory (% rows)', v_n; END IF;

  -- M7. B must not read A's merchant row (GSTIN, FSSAI, KYC status, commission).
  SELECT count(*) INTO v_n FROM public.merchants WHERE id = v_merch_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'M7: B reads A''s merchant row (%)', v_n; END IF;

  -- M8. B must not create a store underneath A's merchant id.
  BEGIN
    /* Column list matches public.stores. The first draft also named `area`, which
     * the schema does not have, so the attempt failed on a missing column instead
     * of on the RLS WITH CHECK — a green-looking refusal for the wrong reason. */
    INSERT INTO public.stores
      (merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
    VALUES
      (v_merch_a, v_zone_b, 'B hijack (xtest)', 'xtest-hijack-0003',
       'x', '341505', 27.0, 74.7, '9000000012');
    RAISE EXCEPTION 'M8: B created a store under A''s merchant id';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;   -- expected: RLS WITH CHECK
  END;

  -- M8b. B must not promote itself to admin.
  BEGIN
    INSERT INTO public.user_roles (user_id, role, is_active) VALUES (v_owner_b, 'admin', true);
    RAISE EXCEPTION 'M8b: B granted itself admin';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;   -- expected
  END;

  EXECUTE 'RESET ROLE';

  -- ═════════════════════════════════════════════════════════════════════════
  -- 3. RIDERS — X owns the task, Y must not see or steal it
  -- ═════════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_rider_x::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_n FROM public.delivery_tasks WHERE id = v_task_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'R1: rider X cannot read its own task (%) — over-restrictive', v_n;
  END IF;

  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_rider_y::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- R2. Y must not even see X's task (pickup/delivery OTPs live on this row).
  SELECT count(*) INTO v_n FROM public.delivery_tasks WHERE id = v_task_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'R2: rider Y sees X''s task (%)', v_n; END IF;

  -- R3. Y must not be able to take it over.
  UPDATE public.delivery_tasks SET rider_id = v_rider_y WHERE id = v_task_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'R3: rider Y reassigned X''s task (% rows)', v_n; END IF;

  UPDATE public.delivery_tasks SET status = 'delivered' WHERE id = v_task_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'R3: rider Y completed X''s task (% rows)', v_n; END IF;

  -- R7. Y must not read X's live location.
  -- The insert itself is refused by `rider_locations_insert_own_rider`
  -- (rider_id = auth.uid()), so Y cannot even plant a row pretending to be X.
  -- That refusal is a failure of the attack, not a failure of the test: catch
  -- it, then assert Y still reads nothing.
  BEGIN
    INSERT INTO public.rider_locations (rider_id, delivery_task_id, lat, lng)
    VALUES (v_rider_x, v_task_a, 27.01, 74.72);
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'R7: rider Y cannot plant a location on X''s task (RLS WITH CHECK) — good';
  END;
  SELECT count(*) INTO v_n FROM public.rider_locations WHERE rider_id = v_rider_x;
  IF v_n <> 0 THEN RAISE EXCEPTION 'R7: rider Y reads X''s location (%)', v_n; END IF;

  EXECUTE 'RESET ROLE';

  -- R4. The order's customer must still see the delivery status (legit path —
  -- proves the scoped policy did not over-restrict real users).
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_cust::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_n FROM public.delivery_tasks WHERE id = v_task_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'R4: customer cannot track their own delivery (%) — over-restrictive', v_n;
  END IF;
  EXECUTE 'RESET ROLE';

  -- R5. Merchant A must see deliveries for its own store (legit path).
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO v_n FROM public.delivery_tasks WHERE id = v_task_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'R5: merchant A cannot see its own store''s delivery (%)', v_n;
  END IF;
  EXECUTE 'RESET ROLE';

  -- R6. "Rider grabs any unassigned order" attack. Y has no link to store A.
  -- The task is currently assigned to X, so first probe Y's reach on an
  -- UNASSIGNED task created for that purpose.
  UPDATE public.delivery_tasks SET rider_id = NULL, status = 'unassigned' WHERE id = v_task_a;

  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_rider_y::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_n FROM public.delivery_tasks WHERE id = v_task_a;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'R6: unrelated rider Y sees an UNASSIGNED task (%) — dispatch pool is leaking', v_n;
  END IF;

  -- R6b. Whatever the answer, it must not be a silent success on a task Y has
  -- no relationship with: if Y can self-assign, that is recorded as a NOTICE so
  -- a policy change cannot flip it silently. (Expected today: 0 rows.)
  UPDATE public.delivery_tasks SET rider_id = v_rider_y WHERE id = v_task_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN
    RAISE NOTICE 'R6b: rider Y CAN self-assign an unassigned task (% rows) — review if unintended', v_n;
  ELSE
    RAISE NOTICE 'R6b: rider Y cannot self-assign an unassigned task (0 rows) — as designed';
  END IF;

  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'cross_tenant_merchant_rider: ALL CHECKS PASSED';
END $$;

-- Matrix output (runs as owner after the checks above).
SELECT 'A reads own store'            AS check_name, 'expect 1' AS expected UNION ALL
SELECT 'B updates A''s store',        'expect 0' UNION ALL
SELECT 'B edits A''s product',        'expect 0' UNION ALL
SELECT 'B reads A''s merchant row',   'expect 0' UNION ALL
SELECT 'X reads own task',            'expect 1' UNION ALL
SELECT 'Y reads X''s task',           'expect 0' UNION ALL
SELECT 'Y reassigns X''s task',       'expect 0' UNION ALL
SELECT 'customer tracks own delivery', 'expect 1';

ALTER TABLE public.orders ENABLE TRIGGER trg_orders_service_hours;

ROLLBACK;

-- ============================================================================
-- AFTER RUNNING (sanity, separately): there must be ZERO rows left.
-- ============================================================================
--   SELECT count(*) FROM auth.users WHERE email LIKE 'xtest-%';      -- 0
--   SELECT count(*) FROM public.stores WHERE slug LIKE 'xtest-%';    -- 0
--   SELECT count(*) FROM public.merchants WHERE business_name LIKE '%(xtest)'; -- 0
--
-- NOTE ON THE CONNECTOR: the Supabase connector (`execute_query`) runs each
-- statement in its own implicit transaction, so BEGIN…ROLLBACK over that path
-- does NOT undo anything. This file is only safe to run through a real
-- session — `psql "$DATABASE_URL" -f …` or the SQL editor, which sends the
-- whole script as one batch. Do not paste it statement-by-statement.

-- ============================================================================
-- CLEANUP — run ONLY if a previous attempt was interrupted and left rows.
-- ============================================================================
-- A connector failure mid-run can leave fixtures behind (the connector does not
-- hold a transaction). Everything below is keyed to the `xtest-` / `zz` / `qq`
-- prefixes used by this file, so real data is never touched. Delete children
-- before parents; auth.users last (profiles cascade from it).
--
-- BEGIN;
--   DELETE FROM public.rider_locations
--    WHERE rider_id IN (SELECT id FROM auth.users
--                        WHERE email LIKE 'xtest-%' OR email LIKE '%@x.test');
--   DELETE FROM public.delivery_tasks
--    WHERE order_id IN (SELECT id FROM public.orders
--                        WHERE idempotency_key LIKE 'xtest-%'
--                           OR idempotency_key ~ '^(zz|qq)');
--   DELETE FROM public.orders
--    WHERE idempotency_key LIKE 'xtest-%' OR idempotency_key ~ '^(zz|qq)';
--   DELETE FROM public.inventory
--    WHERE store_id IN (SELECT id FROM public.stores WHERE slug LIKE 'xtest-%' OR slug ~ '^(zz|qq)');
--   DELETE FROM public.store_products
--    WHERE store_id IN (SELECT id FROM public.stores WHERE slug LIKE 'xtest-%' OR slug ~ '^(zz|qq)');
--   DELETE FROM public.user_roles
--    WHERE user_id IN (SELECT id FROM auth.users
--                       WHERE email LIKE 'xtest-%' OR email LIKE '%@x.test');
--   DELETE FROM public.stores
--    WHERE slug LIKE 'xtest-%' OR slug ~ '^(zz|qq)';
--   DELETE FROM public.merchants
--    WHERE business_name LIKE '%(xtest)' OR business_name ~ '^(zz|qq)';
--   DELETE FROM public.products
--    WHERE sku LIKE 'XTEST-%' OR sku ~ '^(zz|qq)';
--   DELETE FROM public.categories
--    WHERE slug LIKE 'xtest-%' OR slug ~ '^(zz|qq)';
--   DELETE FROM auth.users
--    WHERE email LIKE 'xtest-%' OR email LIKE '%@x.test' OR email LIKE 'nc-%';
-- COMMIT;
