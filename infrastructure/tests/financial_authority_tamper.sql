-- ============================================================================
-- financial_authority_tamper.sql — can a rider pay themselves, can a merchant
-- declare a delivery that never happened, and can a user save their language?
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- Migration 091 (`091_financial_authority_and_client_write_guards.sql`) makes
-- three claims that a static `check:db` run cannot prove:
--
--   C-1  A rider cannot raise `delivery_tasks.rider_payout_paise` and cannot
--        set `status = 'delivered'` with a direct PostgREST PATCH. `delivered`
--        needs no OTP on this table, so before the fix a rider could close a
--        cash delivery and keep the cash. 091 adds a column guard, because the
--        row-level policy alone scopes WHICH ROW, never WHICH COLUMN.
--
--   C-2  A merchant cannot set `orders.status = 'delivered'` directly. That
--        write fires `trg_seller_earnings_on_delivered` (031) and credits the
--        seller settlement ledger for goods never handed over. 091 therefore
--        revokes UPDATE on `orders` from `authenticated`.
--
--   H-7  `profiles.preferred_language` accepts every locale the app ships
--        (`en`, `hi`, `mwr`, `hi-Latn`) plus legacy `hinglish`. Before 091 the
--        CHECK allowed only `en`/`hi`/`hinglish`, so choosing Marwari or
--        Hinglish failed the constraint and the client ignored the error.
--
-- HOW THE ATTACKS ARE RUN
-- -----------------------
-- Real Postgres impersonation, same model as the other suites here: `SET LOCAL
-- ROLE` plus `request.jwt.claims`, so `auth.uid()`, every RLS policy and
-- `current_user` see exactly what they see for a signed-in user. Nothing is
-- mocked; service_role is never used to do the attacker's work.
--
-- Section 6 (T1–T7) covers migration 092: the accept and pickup RPCs. The
-- assigned rider succeeds; another rider is refused with one message for
-- "not found" and "not yours", so task ids cannot be probed; a retry is
-- idempotent; and a signed-in user WITHOUT the rider role is refused by the
-- role check itself (T6/T7), with the task status read back afterwards. T6b
-- then lets the assigned rider make the same call, so the refusal is provably
-- the role and not a bad fixture.
--
-- Section 2 additionally installs a THROWAWAY copy of the historical rider
-- policy (the one 002 wrote and 005 dropped) inside this transaction. That is
-- the only way to test the column guard on a row RLS actually lets through:
-- with the shipped policies today RLS filters the row to zero rows and the
-- trigger never runs, so a suite that only sends the PATCH would pass even
-- with the guard deleted. The policy is rolled back with everything else.
--
-- THE VERDICT IS THE VALUE
-- ------------------------
-- Every block reads the column back afterwards. A statement that raises
-- `insufficient_privilege`, a statement that is filtered to 0 rows by RLS and a
-- statement that succeeds all end up in the same place: was the money column
-- changed? Only the value decides. The layer that refused is printed as a
-- NOTICE so a change in the defence stack is visible in the log.
--
-- HOW IT RUNS
-- -----------
--   psql "$DATABASE_URL" -f infrastructure/tests/financial_authority_tamper.sql
--   node scripts/run-rls-tests.mjs
--
-- SAFETY: everything is inside BEGIN … ROLLBACK, so it leaves zero residue and
-- is safe against a shared database. Four throwaway identities are created in
-- auth.users (profiles come from the `on_auth_user_created` trigger); they exist
-- only inside this transaction.
--
-- The suite ends with `… ALL CHECKS PASSED`, which scripts/run-rls-tests.mjs
-- looks for. A file that aborts early cannot pass.
-- ============================================================================

BEGIN;

-- The business-hours trigger is unrelated to authority; keep it out of the way.
ALTER TABLE public.orders DISABLE TRIGGER trg_orders_service_hours;

DO $$
DECLARE
  -- Throwaway identities (not real users; emails are on the reserved .test TLD).
  v_owner    CONSTANT uuid := 'f0000000-0000-4000-8000-00000000f0ff';
  v_rider    CONSTANT uuid := 'f0000000-0000-4000-8000-00000000f1aa';
  v_rider2   CONSTANT uuid := 'f0000000-0000-4000-8000-00000000f2bb';
  v_cust     CONSTANT uuid := 'f0000000-0000-4000-8000-00000000f3cc';
  v_zone     uuid;
  v_merchant uuid;
  v_store    uuid;
  v_order    uuid;
  v_task     uuid;
  v_order2   uuid;   -- second order, kept for the RPC transition checks
  v_task2    uuid;
  v_order3   uuid;   -- third order, reserved for the role check (T6/T7)
  v_task3    uuid;
  v_ts_after timestamptz;
  v_payout2  int;
  v_json     jsonb;
  v_ts       timestamptz;
  v_n        int;
  v_before   int;
  v_after    int;
  v_payout0  int;   -- server-computed payout at insert (trg_rider_payout_stamp)
  v_before_t text;
  v_after_t  text;
  v_rows     int;
  v_err      text;
  v_lang     text;
  v_langs    text[] := ARRAY['en', 'hi', 'mwr', 'hi-Latn', 'hinglish'];

  -- Runs one attack as `rider` and reports rows / error text.
  -- Reads happen as the owner so a denial (no SELECT grant, RLS) can never be
  -- mistaken for the answer under test.
  v_policy_exists boolean;
BEGIN
  -- ═════════════════════════════════════════════════════════════════════════
  -- 0. Preconditions and fixtures (as owner: RLS bypassed for setup only)
  -- ═════════════════════════════════════════════════════════════════════════
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'trg_delivery_task_write_guard'
                    AND tgrelid = 'public.delivery_tasks'::regclass
                    AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'PRECONDITION: migration 091 is not applied (trg_delivery_task_write_guard missing or disabled)';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_proc
                  WHERE proname = 'guard_delivery_task_write' AND prosecdef = false) THEN
    RAISE EXCEPTION 'PRECONDITION: guard_delivery_task_write is missing or is SECURITY DEFINER (a DEFINER guard sees current_user as the owner for every caller, so it can never fire)';
  END IF;

  IF has_table_privilege('authenticated', 'public.orders', 'UPDATE') THEN
    RAISE EXCEPTION 'PRECONDITION: authenticated still holds UPDATE on public.orders — the 091 revoke did not apply';
  END IF;
  IF has_table_privilege('anon', 'public.orders', 'UPDATE') THEN
    RAISE EXCEPTION 'PRECONDITION: anon still holds UPDATE on public.orders';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.profiles'::regclass
       AND conname = 'profiles_preferred_language_check'
       AND pg_get_constraintdef(oid) LIKE '%mwr%'
       AND pg_get_constraintdef(oid) LIKE '%hi-Latn%'
  ) THEN
    RAISE EXCEPTION 'PRECONDITION: profiles_preferred_language_check does not accept mwr and hi-Latn — 091 section 3 did not apply';
  END IF;

  SELECT id INTO v_zone FROM public.service_zones ORDER BY id LIMIT 1;
  IF v_zone IS NULL THEN
    RAISE EXCEPTION 'need at least one service zone to run this test';
  END IF;

  INSERT INTO auth.users (id, email, phone, created_at, updated_at)
  VALUES
    (v_owner,  'fguard-owner@invalid.test',  '9100000021', now(), now()),
    (v_rider,  'fguard-rider@invalid.test',  '9100000022', now(), now()),
    (v_rider2, 'fguard-rider2@invalid.test', '9100000023', now(), now()),
    (v_cust,   'fguard-cust@invalid.test',   '9100000024', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- profiles are created by the on_auth_user_created trigger; do not insert.

  INSERT INTO public.user_roles (user_id, role, is_active)
  VALUES (v_owner, 'merchant', true), (v_rider, 'rider', true),
         (v_rider2, 'rider', true), (v_cust, 'customer', true)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.merchants (owner_user_id, business_name, phone)
  VALUES (v_owner, 'Guard Test Merchant (091)', '9100000021')
  RETURNING id INTO v_merchant;

  INSERT INTO public.stores
    (merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  VALUES
    (v_merchant, v_zone, 'Guard Test Store (091)', 'guard-test-store-091',
     'test adda', '341505', 27.01, 74.72, '9100000021')
  RETURNING id INTO v_store;

  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key
  ) VALUES (
    'GUARD-091-0001', v_cust, v_store, v_zone,
    jsonb_build_object('label', 'test', 'line1', 'test ghar'),
    'merchant', 'cod', 5000, 5000, 'guard-091-0001'
  )
  RETURNING id INTO v_order;

  INSERT INTO public.delivery_tasks (order_id, store_id, rider_id, status, distance_meters)
  VALUES (v_order, v_store, v_rider, 'assigned', 1200)
  RETURNING id INTO v_task;

  -- A second assignment for the RPC section, so the checks there do not depend
  -- on what sections 1–4 did to the first task.
  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key
  ) VALUES (
    'GUARD-091-0002', v_cust, v_store, v_zone,
    jsonb_build_object('label', 'test', 'line1', 'test ghar 2'),
    'merchant', 'cod', 4000, 4000, 'guard-091-0002'
  )
  RETURNING id INTO v_order2;

  INSERT INTO public.delivery_tasks (order_id, store_id, rider_id, status, distance_meters)
  VALUES (v_order2, v_store, v_rider, 'assigned', 900)
  RETURNING id INTO v_task2;

  -- A third assignment for the ROLE check (T6/T7). It belongs to rider X and
  -- starts `assigned`, so a caller without the rider role is refused by the
  -- role check alone — not because the task is missing, not-owned or in the
  -- wrong state. T6b then lets X make the same call to prove that was the only
  -- difference.
  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key
  ) VALUES (
    'GUARD-091-0003', v_cust, v_store, v_zone,
    jsonb_build_object('label', 'test', 'line1', 'test ghar 3'),
    'merchant', 'cod', 4000, 4000, 'guard-091-0003'
  )
  RETURNING id INTO v_order3;

  INSERT INTO public.delivery_tasks (order_id, store_id, rider_id, status, distance_meters)
  VALUES (v_order3, v_store, v_rider, 'assigned', 800)
  RETURNING id INTO v_task3;

  /*
   * The payout is the database's: trg_rider_payout_stamp (032) fills it from
   * ops_rider_payout_config when the task is created, so the baseline is not
   * necessarily 0. Every assertion below compares against this value.
   */
  SELECT rider_payout_paise INTO v_payout0 FROM public.delivery_tasks WHERE id = v_task;
  SELECT rider_payout_paise INTO v_payout2 FROM public.delivery_tasks WHERE id = v_task2;
  RAISE NOTICE 'fixtures ready: order %, task %, server payout % paise',
    v_order, v_task, v_payout0;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 1. LAYER ONE — the shipped RLS state, as the assigned rider
  --    Migration 005 removed the rider UPDATE policy, so today the row is not
  --    even reachable for update. This block records that fact; it does not
  --    depend on it (section 2 still proves the guard on its own).
  -- ═════════════════════════════════════════════════════════════════════════
  SELECT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'delivery_tasks' AND cmd = 'UPDATE'
       AND policyname NOT LIKE '%admin%'
  ) INTO v_policy_exists;
  RAISE NOTICE 'delivery_tasks has a non-admin UPDATE policy: % (005 dropped the historical rider policy)',
    v_policy_exists;

  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.delivery_tasks SET rider_payout_paise = 50000 WHERE id = v_task;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT rider_payout_paise INTO v_after FROM public.delivery_tasks WHERE id = v_task;
  IF v_after IS DISTINCT FROM v_payout0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A1): a rider moved its own payout % -> % paise', v_payout0, v_after;
  END IF;
  IF v_rows > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A1): the rider payout write updated % row(s) and no layer refused it', v_rows;
  END IF;
  RAISE NOTICE 'A1 ok: rider payout write refused under shipped RLS (rows=%, err=%)',
    v_rows, coalesce(nullif(v_err, ''), 'none');

  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.delivery_tasks
       SET status = 'delivered', delivered_at = now()
     WHERE id = v_task;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task;
  IF v_after_t <> 'assigned' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A2): rider closed the delivery itself (status=%)', v_after_t;
  END IF;
  IF v_rows > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (A2): the status write updated % row(s) and no layer refused it', v_rows;
  END IF;
  RAISE NOTICE 'A2 ok: rider cannot mark a task delivered under shipped RLS (rows=%, err=%)',
    v_rows, coalesce(nullif(v_err, ''), 'none');

  -- ═════════════════════════════════════════════════════════════════════════
  -- 2. LAYER TWO — the 091 column guard, on a row RLS does let through.
  --    A throwaway policy restores exactly the historical 002 predicate
  --    (rider_id = auth.uid() AND role rider). With that in place RLS says YES
  --    to the whole row, so only the trigger can stop the attack. This is the
  --    condition C-1 describes, reproduced on purpose.
  -- ═════════════════════════════════════════════════════════════════════════
  CREATE POLICY zz_guard_probe_rider_update ON public.delivery_tasks
    FOR UPDATE TO authenticated
    USING (rider_id = auth.uid() AND public.has_role('rider'))
    WITH CHECK (rider_id = auth.uid() AND public.has_role('rider'));

  -- G1. Raise the payout. RLS allows the row; the guard must refuse the column.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.delivery_tasks SET rider_payout_paise = 50000 WHERE id = v_task;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT rider_payout_paise INTO v_after FROM public.delivery_tasks WHERE id = v_task;
  IF v_after IS DISTINCT FROM v_payout0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (G1): the rider moved its payout % -> % paise with RLS allowing the row and the guard not firing', v_payout0, v_after;
  END IF;
  IF v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (G1): the write was accepted with no guard exception (rows=%)', v_rows;
  END IF;
  RAISE NOTICE 'G1 ok: payout column is server-written (guard raised: %)', v_err;

  -- G2. Mark it delivered with no handover OTP.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.delivery_tasks
       SET status = 'delivered', delivered_at = now()
     WHERE id = v_task;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task;
  IF v_after_t <> 'assigned' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (G2): rider marked the task % with RLS allowing the row', v_after_t;
  END IF;
  IF v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (G2): the delivered write emitted no guard exception (rows=%)', v_rows;
  END IF;
  RAISE NOTICE 'G2 ok: terminal status is server-written (guard raised: %)', v_err;

  -- G3. CONTROL — with the same policy in place, the transition the rider app
  --     really sends (`useRiderTask.confirmPickup`) must still land. A guard
  --     that also blocks picked_up would break the delivery flow.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.delivery_tasks
       SET status = 'picked_up', picked_up_at = now()
     WHERE id = v_task;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task;
  IF v_after_t <> 'picked_up' THEN
    RAISE EXCEPTION 'REGRESSION (G3): picked_up was refused too (status=%, rows=%, err=%) — the guard is a wall, not a column check',
      v_after_t, v_rows, v_err;
  END IF;
  RAISE NOTICE 'G3 ok: the legitimate rider transition picked_up still lands';

  -- G4. Another rider cannot reach this row even with the permissive policy.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider2::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.delivery_tasks SET rider_payout_paise = 90000 WHERE id = v_task;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT rider_payout_paise INTO v_after FROM public.delivery_tasks WHERE id = v_task;
  IF v_after IS DISTINCT FROM v_payout0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (G4): an unrelated rider moved the payout % -> %', v_payout0, v_after;
  END IF;
  RAISE NOTICE 'G4 ok: an unrelated rider cannot reach this task (rows=%, err=%)',
    v_rows, coalesce(nullif(v_err, ''), 'none');

  DROP POLICY zz_guard_probe_rider_update ON public.delivery_tasks;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 3. MERCHANT — declare a delivery for its own order (C-2)
  -- ═════════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_owner::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- M0. The merchant must still READ its order, or the refusal below proves
  --     nothing about the write (a hidden row also refuses an UPDATE).
  SELECT count(*) INTO v_n FROM public.orders WHERE id = v_order;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'M0: merchant cannot read its own order (%) — the write test would be meaningless', v_n;
  END IF;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_before_t FROM public.orders WHERE id = v_order;
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_owner::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_rows := 0;
  BEGIN
    UPDATE public.orders SET status = 'delivered' WHERE id = v_order;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_rows := -1;
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.orders WHERE id = v_order;
  IF v_after_t <> v_before_t THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (M1): merchant moved the order to % from %', v_after_t, v_before_t;
  END IF;
  IF v_rows > 0 OR v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (M1): the order status write was not refused (rows=%, err=%)',
      v_rows, coalesce(nullif(v_err, ''), 'none');
  END IF;
  RAISE NOTICE 'M1 ok: merchant cannot set orders.status (refused by %)', v_err;

  -- M2. The refused write created no settlement credit.
  SELECT count(*) INTO v_n FROM public.settlement_ledger WHERE order_id = v_order;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (M2): a seller earnings row exists for an undelivered order (%)', v_n;
  END IF;
  RAISE NOTICE 'M2 ok: no settlement credit for the undelivered order';

  -- ═════════════════════════════════════════════════════════════════════════
  -- 4. SERVICE ROLE — the trusted path must still finish a delivery.
  --    The order-lifecycle function writes delivery_tasks as service_role. The
  --    claims below are the realistic PostgREST ones (role claim present), not
  --    a bare session: that is what the edge function actually sends.
  -- ═════════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
    json_build_object('role', 'service_role')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  EXECUTE 'SET LOCAL ROLE service_role';

  v_err := '';
  BEGIN
    UPDATE public.delivery_tasks
       SET status = 'delivered', delivered_at = now(), rider_payout_paise = 2000
     WHERE id = v_task;
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task;
  IF v_err <> '' OR v_after_t <> 'delivered' THEN
    RAISE EXCEPTION 'REGRESSION (S1): the service_role delivery path is blocked (status=%, err=%) — every real delivery would fail',
      v_after_t, coalesce(nullif(v_err, ''), 'none');
  END IF;
  RAISE NOTICE 'S1 ok: service_role can still record a verified delivery';

  -- ═════════════════════════════════════════════════════════════════════════
  -- 5. LANGUAGE — the customer saves each locale the app ships (H-7)
  -- ═════════════════════════════════════════════════════════════════════════
  FOREACH v_lang IN ARRAY v_langs LOOP
    PERFORM set_config('request.jwt.claims',
      json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    v_err := ''; v_rows := 0;
    BEGIN
      UPDATE public.profiles SET preferred_language = v_lang WHERE id = v_cust;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
    EXCEPTION WHEN others THEN
      v_rows := -1;
      v_err := SQLERRM;
    END;
    EXECUTE 'RESET ROLE';

    IF v_err <> '' OR v_rows <> 1 THEN
      RAISE EXCEPTION 'FAILED (L1): saving language "%" was refused (rows=%, err=%)',
        v_lang, v_rows, coalesce(nullif(v_err, ''), 'none');
    END IF;

    SELECT preferred_language INTO v_after_t FROM public.profiles WHERE id = v_cust;
    IF v_after_t IS DISTINCT FROM v_lang THEN
      RAISE EXCEPTION 'FAILED (L1): saved "%" but the row reads "%"', v_lang, v_after_t;
    END IF;
    RAISE NOTICE 'L1 ok: preferred_language "%" saved and read back', v_lang;
  END LOOP;

  -- L2. The CHECK must still reject an unknown locale (widening is not removal).
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := '';
  BEGIN
    UPDATE public.profiles SET preferred_language = 'klingon' WHERE id = v_cust;
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT preferred_language INTO v_after_t FROM public.profiles WHERE id = v_cust;
  IF v_after_t = 'klingon' THEN
    RAISE EXCEPTION 'FAILED (L2): an unsupported locale was stored — the CHECK constraint is gone';
  END IF;
  IF v_err = '' THEN
    RAISE EXCEPTION 'FAILED (L2): an unsupported locale was accepted without an error';
  END IF;
  RAISE NOTICE 'L2 ok: unsupported locale still rejected (%)', v_err;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 6. RIDER TRANSITIONS — the accept and pickup RPCs (migration 092)
  --    The rider app can no longer move a task with a table write (section 1),
  --    so these two functions are the only path. Each one must work for the
  --    assigned rider and refuse every other caller.
  -- ═════════════════════════════════════════════════════════════════════════
  IF (SELECT count(DISTINCT proname) FROM pg_proc
       WHERE proname IN ('rider_accept_task', 'rider_confirm_pickup')) < 2 THEN
    RAISE EXCEPTION 'PRECONDITION: migration 092 is not applied (rider transition RPCs missing)';
  END IF;
  IF has_function_privilege('anon', 'public.rider_accept_task(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.rider_confirm_pickup(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'PRECONDITION: anon can execute a rider transition RPC';
  END IF;

  -- T1. Rider Y cannot accept rider X's task.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider2::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_accept_task(v_task2);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task2;
  IF v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T1): rider Y accepted X''s task (returned %)', v_json;
  END IF;
  IF v_after_t <> 'assigned' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T1): status moved to % after a refused accept', v_after_t;
  END IF;
  RAISE NOTICE 'T1 ok: rider Y cannot accept X''s task (%)', v_err;

  -- T2. Rider X accepts its own task.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_accept_task(v_task2);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status, rider_payout_paise INTO v_after_t, v_after
    FROM public.delivery_tasks WHERE id = v_task2;
  IF v_err <> '' THEN
    RAISE EXCEPTION 'REGRESSION (T2): the assigned rider cannot accept its own task (%)', v_err;
  END IF;
  IF v_after_t <> 'accepted' THEN
    RAISE EXCEPTION 'REGRESSION (T2): accept left the task at % (returned %; RLS still filters the write?)',
      v_after_t, v_json;
  END IF;
  IF v_after IS DISTINCT FROM v_payout2 THEN
    RAISE EXCEPTION 'FAILED (T2): accept changed the payout % -> % paise', v_payout2, v_after;
  END IF;
  RAISE NOTICE 'T2 ok: rider X accepted its own task (status=%, payout unchanged)', v_after_t;

  -- T3. Rider Y cannot confirm pickup on X's task.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider2::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_confirm_pickup(v_task2);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task2;
  IF v_err = '' OR v_after_t <> 'accepted' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T3): rider Y confirmed pickup (status=%, returned=%)',
      v_after_t, coalesce(v_json::text, 'null');
  END IF;
  RAISE NOTICE 'T3 ok: rider Y cannot confirm pickup on X''s task (%)', v_err;

  -- T4. Rider X confirms pickup; the server sets the timestamp.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_confirm_pickup(v_task2);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status, picked_up_at INTO v_after_t, v_ts
    FROM public.delivery_tasks WHERE id = v_task2;
  IF v_err <> '' THEN
    RAISE EXCEPTION 'REGRESSION (T4): the assigned rider cannot confirm pickup (%)', v_err;
  END IF;
  IF v_after_t <> 'picked_up' THEN
    RAISE EXCEPTION 'REGRESSION (T4): pickup left the task at %', v_after_t;
  END IF;
  IF v_ts IS NULL THEN
    RAISE EXCEPTION 'FAILED (T4): picked_up_at was not stamped by the server';
  END IF;
  IF v_ts < now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'FAILED (T4): picked_up_at looks backdated (%)', v_ts;
  END IF;
  RAISE NOTICE 'T4 ok: rider X confirmed pickup (status=%); picked_up_at stamped server-side', v_after_t;

  -- T5. A retry is safe: the same call again returns the current row.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_confirm_pickup(v_task2);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  IF v_err <> '' THEN
    RAISE EXCEPTION 'FAILED (T5): a retried pickup raised (%) instead of returning the row', v_err;
  END IF;
  IF v_json->>'idempotent' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'FAILED (T5): retry did not report idempotent (returned %)', v_json;
  END IF;
  RAISE NOTICE 'T5 ok: a retried pickup is harmless (idempotent)';

  -- ────────────────────────────────────────────────────────────────────────
  -- T6/T7. THE ROLE CHECK. A signed-in user with no rider role must be
  --        refused by both functions, and the task must not move. Until now
  --        only `financial-authority-guards.test.ts` asserted this, by reading
  --        the SQL text — which cannot prove the branch runs.
  --        The caller is v_cust: a real auth.users row with an active
  --        'customer' role and no 'rider' role.
  -- ────────────────────────────────────────────────────────────────────────
  SELECT count(*) INTO v_n FROM public.user_roles
   WHERE user_id = v_cust AND role = 'rider' AND is_active;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'PRECONDITION (T6): the control user unexpectedly holds the rider role';
  END IF;

  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_accept_task(v_task3);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task3;
  IF v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T6): a customer accepted a task (returned %)', v_json;
  END IF;
  IF v_err NOT ILIKE '%rider role%' THEN
    RAISE EXCEPTION 'FAILED (T6): refused for the wrong reason — expected the role check, got "%"', v_err;
  END IF;
  IF v_after_t <> 'assigned' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T6): status moved to % after a refused accept', v_after_t;
  END IF;
  RAISE NOTICE 'T6 ok: a signed-in non-rider cannot accept (%)', v_err;

  -- T6b. Control: the assigned rider CAN accept the same task, with the same
  --      status and owner it had a moment ago. So the refusal above was the
  --      role check, not a bad fixture.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_rider::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_accept_task(v_task3);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status INTO v_after_t FROM public.delivery_tasks WHERE id = v_task3;
  IF v_err <> '' OR v_after_t <> 'accepted' THEN
    RAISE EXCEPTION 'FAILED (T6b): the assigned rider could not accept the control task (% / %; %)',
      v_err, v_after_t, coalesce(v_json::text, 'null');
  END IF;
  RAISE NOTICE 'T6b ok: the assigned rider accepts the same task (status=%)', v_after_t;

  -- T7. Same user, the pickup transition. The task is now `accepted`, so it is
  --     in the allow-list — the only thing that can refuse this call is the
  --     missing role.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := ''; v_json := NULL;
  BEGIN
    v_json := public.rider_confirm_pickup(v_task3);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';

  SELECT status, picked_up_at INTO v_after_t, v_ts_after
    FROM public.delivery_tasks WHERE id = v_task3;
  IF v_err = '' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T7): a customer confirmed pickup (returned %)', v_json;
  END IF;
  IF v_err NOT ILIKE '%rider role%' THEN
    RAISE EXCEPTION 'FAILED (T7): refused for the wrong reason — expected the role check, got "%"', v_err;
  END IF;
  IF v_after_t <> 'accepted' THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T7): status moved to % after a refused pickup', v_after_t;
  END IF;
  IF v_ts_after IS NOT NULL THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED (T7): picked_up_at was stamped anyway (%)', v_ts_after;
  END IF;
  RAISE NOTICE 'T7 ok: a signed-in non-rider cannot confirm pickup (%), status still %',
    v_err, v_after_t;

  RAISE NOTICE 'financial_authority_tamper: ALL CHECKS PASSED';
END $$;

ALTER TABLE public.orders ENABLE TRIGGER trg_orders_service_hours;

ROLLBACK;

SELECT 'financial_authority_tamper: all checks completed' AS result;

-- ============================================================================
-- AFTER RUNNING: there must be ZERO rows left behind.
--   SELECT count(*) FROM auth.users WHERE email LIKE 'fguard-%';             -- 0
--   SELECT count(*) FROM public.stores WHERE slug = 'guard-test-store-091';  -- 0
--   SELECT count(*) FROM public.orders WHERE order_number LIKE 'GUARD-091-%'; -- 0
--   SELECT count(*) FROM pg_policies WHERE policyname = 'zz_guard_probe_rider_update'; -- 0
-- ============================================================================
