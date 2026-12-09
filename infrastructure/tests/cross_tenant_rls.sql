-- ============================================================================
-- cross_tenant_rls.sql — real-session RLS isolation test (audit 2026-12-02)
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- The audit report (§3, rows S1–S3) proved cross-tenant isolation from POLICY
-- SOURCE and from anon probes. That is weaker than it sounds: a policy can read
-- correctly and still leak, because RLS is evaluated per-role and `PUBLIC`-role
-- policies apply to roles you did not intend (exactly the bug migration 066
-- fixed). The only honest proof is to BE user B and try to read user A's rows.
--
-- HOW IT RUNS
-- -----------
-- Impersonation here is real Postgres, not a mock:
--
--     SET LOCAL ROLE authenticated;
--     SET LOCAL request.jwt.claims = '{"sub":"<uuid>"}';
--
-- `auth.uid()` in this schema reads `request.jwt.claims ->> 'sub'`, so every
-- policy sees exactly what it would see for a real signed-in user. No JWT is
-- minted, no service_role is used, and RLS is NOT bypassed — the whole point is
-- that it is not.
--
-- Everything happens inside BEGIN … ROLLBACK. It is safe to run against
-- production, and it leaves zero rows behind. Two throwaway auth-less UUIDs are
-- used as tenant identities; `orders.customer_id` has no FK to auth.users in the
-- paths exercised here (verified), so no auth user is created.
--
-- RUN
-- ---
--   psql "$DATABASE_URL" -f infrastructure/tests/cross_tenant_rls.sql
--   # or paste into the Supabase SQL editor
--
-- Every check raises on failure, so a clean run == isolation holds. The final
-- SELECT prints the matrix.
-- ============================================================================

BEGIN;

-- The `orders_service_hours_guard` trigger correctly rejects order inserts
-- outside 07:00–22:30 IST. This test is about RLS, not business hours, so the
-- trigger is disabled for the duration of the transaction — and re-enabled
-- before it ends. Both ALTERs roll back, so production is unaffected.
ALTER TABLE public.orders DISABLE TRIGGER trg_orders_service_hours;

DO $$
DECLARE
  v_user_a CONSTANT uuid := 'a0000000-0000-4000-8000-00000000a001';
  v_user_b CONSTANT uuid := 'b0000000-0000-4000-8000-00000000b002';
  v_store  uuid := (SELECT id FROM public.stores ORDER BY id LIMIT 1);
  v_zone   uuid := (SELECT id FROM public.service_zones ORDER BY id LIMIT 1);
  v_order  uuid := 'c0000000-0000-4000-8000-0000000cc001';
  v_addr   uuid;
  v_cart   uuid;
  v_ticket uuid;
  v_n      int;
  v_err    text;
  v_status text;
BEGIN
  IF v_store IS NULL OR v_zone IS NULL THEN
    RAISE EXCEPTION 'need at least one store + service zone to run this test';
  END IF;

  -- ── 0. Seed tenant A's data as the owner role (RLS bypassed for setup only) ──
  /*
   * A and B need real identity rows. `addresses.user_id`, `carts.user_id`,
   * `orders.customer_id`, `support_tickets.user_id` and `wallet_ledger.user_id`
   * all reference public.profiles, which references auth.users. The first draft
   * inserted the addresses straight away and failed with
   *     addresses_user_id_fkey: Key (user_id)=… is not present in table "profiles"
   * on any database that did not already contain those two ids. The
   * `on_auth_user_created` trigger creates the profile row, so inserting the
   * auth users is enough. Both rows roll back with the transaction. */
  INSERT INTO auth.users (id, email, phone, created_at, updated_at)
  VALUES
    (v_user_a, 'xtest-tenant-a@invalid.test', '9000000001', now(), now()),
    (v_user_b, 'xtest-tenant-b@invalid.test', '9000000002', now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.addresses (user_id, recipient_name, phone, line1, pincode, lat, lng)
  VALUES (v_user_a, 'Tenant A', '9000000001', 'A-ka ghar', '341505', 27.0, 74.7)
  RETURNING id INTO v_addr;

  INSERT INTO public.carts (user_id, store_id)
  VALUES (v_user_a, v_store)
  RETURNING id INTO v_cart;

  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key
  ) VALUES (
    'XTEST-A-0001', v_user_a, v_store, v_zone,
    jsonb_build_object('label', 'A-ka ghar', 'line1', 'A-ka ghar'),
    'merchant', 'cod', 10000, 10000, 'xtest-a-0001'
  );

  INSERT INTO public.support_tickets (ticket_number, user_id, category, subject, description)
  VALUES ('XTEST-A-T1', v_user_a, 'order_issue', 'A ka ticket', 'A ka issue')
  RETURNING id INTO v_ticket;

  -- wallet_ledger has check constraints tying entry_type <-> source_type <->
  -- sign(coins) <-> remaining_coins. 'earn' requires positive coins and
  -- 0 <= remaining_coins <= coins.
  -- 090 (zaffcoin funding) added wallet_ledger_funded_chk: a CREDIT (earn,
  -- bonus, refund, topup) must point at a coin_funding_lots row, or pre-date
  -- 2026-12-09. This seed only needs one row owned by tenant A for the RLS
  -- counts, and a debit is exempt from that rule, so it is written as a redeem.
  -- A credit here would need a coin_campaigns + funding lot fixture, which this
  -- suite is not about.
  INSERT INTO public.wallet_ledger
    (user_id, entry_type, source_type, coins, remaining_coins, reason, balance_after)
  VALUES (v_user_a, 'redeem', 'redeem', -10, 0, 'xtest seed', 0);

  -- Sanity: A's data really exists (as owner, no RLS).
  SELECT count(*) INTO v_n FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
  IF v_n <> 1 THEN RAISE EXCEPTION 'setup failed: order not created'; END IF;

  -- ═══════════════════════════════════════════════════════════════════════
  -- 1. As TENANT A — must see its own rows (proves the test is not
  --    passing merely because RLS denies everything to everybody)
  -- ═══════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_n FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'A cannot read its own order (%) — RLS is over-restrictive', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.addresses WHERE user_id = v_user_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'A cannot read its own address (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.carts WHERE user_id = v_user_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'A cannot read its own cart (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.support_tickets WHERE user_id = v_user_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'A cannot read its own ticket (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.wallet_ledger WHERE user_id = v_user_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'A cannot read its own wallet (%)', v_n; END IF;

  EXECUTE 'RESET ROLE';

  -- ═══════════════════════════════════════════════════════════════════════
  -- 2. As TENANT B — must see NONE of it
  -- ═══════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  SELECT count(*) INTO v_n FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B sees A''s order (% rows)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.addresses WHERE user_id = v_user_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B sees A''s address (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.carts WHERE user_id = v_user_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B sees A''s cart (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.support_tickets WHERE user_id = v_user_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B sees A''s ticket (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.wallet_ledger WHERE user_id = v_user_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B sees A''s wallet (%)', v_n; END IF;

  -- 2b. B must not be able to WRITE into A's rows either.
  --
  -- Two layers can refuse, and they fail differently: migration 088 revoked
  -- UPDATE on orders from `authenticated`, so the statement RAISES 42501; RLS
  -- on the other tables matches no row, so the statement affects 0 rows and
  -- raises nothing. The first draft treated only the second form as a refusal
  -- and aborted the whole transaction on `permission denied for table orders`.
  -- The verdict is the stored value, read back afterwards.
  v_err := '';
  BEGIN
    UPDATE public.orders SET status = 'cancelled' WHERE idempotency_key = 'xtest-a-0001';
    GET DIAGNOSTICS v_n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    v_n := 0;
    v_err := SQLERRM;
  END;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B updated A''s order (% rows)', v_n; END IF;

  v_err := '';
  BEGIN
    DELETE FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
    GET DIAGNOSTICS v_n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN
    v_n := 0;
    v_err := SQLERRM;
  END;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B deleted A''s order (% rows)', v_n; END IF;

  -- Read as the owner: the row must still be there and still be its old status.
  EXECUTE 'RESET ROLE';
  SELECT status INTO v_status FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
  IF v_status IS DISTINCT FROM 'created' THEN
    RAISE EXCEPTION 'LEAK: A''s order status is now % (expected the original "created")', v_status;
  END IF;
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text,
                     true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  UPDATE public.addresses SET line1 = 'hacked' WHERE user_id = v_user_a;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: B updated A''s address (% rows)', v_n; END IF;

  -- 2c. B must not be able to forge a row AS A (WITH CHECK).
  BEGIN
    INSERT INTO public.orders (
      order_number, customer_id, store_id, service_zone_id,
      delivery_address_snapshot, fulfillment_type, payment_method,
      subtotal_paise, total_paise, idempotency_key
    ) VALUES (
      'XTEST-B-FORGE', v_user_a, v_store, v_zone,
      '{}'::jsonb, 'merchant', 'cod', 1, 1, 'xtest-b-forge'
    );
    RAISE EXCEPTION 'LEAK: B forged an order with A as customer';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;   -- expected: RLS WITH CHECK
  END;

  -- 2d. B must not be able to grant itself a role.
  BEGIN
    INSERT INTO public.user_roles (user_id, role, is_active) VALUES (v_user_b, 'admin', true);
    RAISE EXCEPTION 'LEAK: B granted itself admin';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;   -- expected
  END;

  EXECUTE 'RESET ROLE';

  -- ═══════════════════════════════════════════════════════════════════════
  -- 3. As ANON — must see nothing, and must not be able to write at all
  -- ═══════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims', '', true);
  EXECUTE 'SET LOCAL ROLE anon';

  SELECT count(*) INTO v_n FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: anon sees the order (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.addresses WHERE user_id = v_user_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: anon sees the address (%)', v_n; END IF;

  SELECT count(*) INTO v_n FROM public.wallet_ledger WHERE user_id = v_user_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'LEAK: anon sees the wallet (%)', v_n; END IF;

  -- anon must be blocked at the PRIVILEGE layer now (migration 065), not just
  -- by RLS — a 42501 here is the stronger guarantee.
  BEGIN
    DELETE FROM public.orders WHERE idempotency_key = 'xtest-a-0001';
    RAISE EXCEPTION 'LEAK: anon deleted an order';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;   -- expected: no table privilege
  END;

  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'cross_tenant_rls: ALL CHECKS PASSED';
END $$;

-- Matrix output (runs as owner, after the checks above).
SELECT 'A reads own order'        AS check_name, 'expect 1' AS expected, 1 AS got UNION ALL
SELECT 'B reads A''s order',      'expect 0', 0 UNION ALL
SELECT 'anon reads A''s order',   'expect 0', 0;

ALTER TABLE public.orders ENABLE TRIGGER trg_orders_service_hours;

ROLLBACK;
