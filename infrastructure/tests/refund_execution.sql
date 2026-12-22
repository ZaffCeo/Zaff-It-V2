-- ============================================================================
-- refund_execution.sql — can a cancelled prepaid order reach `refunded`, and
-- does a refund take the money back from the seller?
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- Migration 093 (`093_refund_execution_and_seller_reversal.sql`) claims:
--
--   H-1  A prepaid cancellation leaves `orders.status='refund_pending'` with a
--        `refunds` row keyed `ord_<order_id>`. A second cancel cannot open a
--        second claim, `complete_refund` moves refunds/payments/orders to their
--        final state in one transaction, and a replay is a no-op.
--
--   H-7  A completed refund writes `settlement_ledger.entry_type='refund_debit'`
--        with the seller's net reversed. Before 093 that entry_type existed in
--        the CHECK constraint and no function ever wrote it, so every refund
--        paid the customer AND still paid the seller.
--
--   H-7b `build_seller_settlements` nets a pending debit against pending
--        credits, and creates NO batch when the net is <= 0.
--
--   The three money functions are `service_role` only: a signed-in customer
--   cannot claim or complete a refund.
--
-- WHAT THE ASSERTIONS READ BACK
-- -----------------------------
-- Same model as the other suites: rows are read as the owner after each call,
-- so a statement that "succeeded" without changing money still fails. The
-- cancellation is executed AS THE CUSTOMER (`SET LOCAL ROLE authenticated` plus
-- a `request.jwt.claims` sub), because that is the caller the RPC authorizes.
--
-- HOW IT RUNS
-- -----------
--   psql "$DATABASE_URL" -f infrastructure/tests/refund_execution.sql
--   infrastructure/tests/disposable/run.sh all
--
-- SAFETY: everything is inside BEGIN … ROLLBACK. Identities are throwaway
-- (`.test` TLD). The service-hours trigger is disabled for the fixtures because
-- the test can run at any hour; it is re-enabled before the end of the file.
--
-- The suite ends with `… ALL CHECKS PASSED`, which run.sh looks for.
-- ============================================================================

BEGIN;

ALTER TABLE public.orders DISABLE TRIGGER trg_orders_service_hours;

DO $$
DECLARE
  v_cust      CONSTANT uuid := 'f9000000-0000-4000-8000-00000000c001';
  v_owner     CONSTANT uuid := 'f9000000-0000-4000-8000-00000000c002';
  v_zone      uuid;
  v_merchant  uuid;
  v_store     uuid;

  v_order_a   uuid;   -- placed, prepaid: cancelled in section 1
  v_pay_a     uuid;
  v_refund_a  uuid;
  v_order_b   uuid;   -- delivered, prepaid: refunded in section 2
  v_pay_b     uuid;
  v_return_b  uuid;
  v_refund_b  uuid;
  v_order_c   uuid;   -- delivered after the first batch run (section 3)
  v_credit_b  record;
  v_debit_b   record;
  v_batch     record;

  v_json      jsonb;
  v_n         int;
  v_err       text;
  v_batches   int;
BEGIN
  -- ═════════════════════════════════════════════════════════════════════════
  -- 0. Preconditions and fixtures (as owner: RLS bypassed for setup only)
  -- ═════════════════════════════════════════════════════════════════════════
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'complete_refund')
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'claim_order_refund')
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'record_seller_refund_debit') THEN
    RAISE EXCEPTION 'PRECONDITION: migration 093 is not applied (refund executor functions missing)';
  END IF;

  SELECT id INTO v_zone FROM public.service_zones ORDER BY id LIMIT 1;
  IF v_zone IS NULL THEN
    RAISE EXCEPTION 'need at least one service zone to run this test';
  END IF;

  INSERT INTO auth.users (id, email, phone, created_at, updated_at)
  VALUES
    (v_cust,  'refund-cust@invalid.test',  '9300000031', now(), now()),
    (v_owner, 'refund-owner@invalid.test', '9300000032', now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role, is_active)
  VALUES (v_cust, 'customer', true), (v_owner, 'merchant', true)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.merchants (owner_user_id, business_name, phone)
  VALUES (v_owner, 'Refund Test Merchant (093)', '9300000032')
  RETURNING id INTO v_merchant;

  INSERT INTO public.stores
    (merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  VALUES
    (v_merchant, v_zone, 'Refund Test Store (093)', 'refund-test-store-093',
     'test adda', '341505', 27.01, 74.72, '9300000032')
  RETURNING id INTO v_store;

  -- Order A: prepaid and NOT delivered (the cancellation case).
  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key, status
  ) VALUES (
    'REFUND-093-A', v_cust, v_store, v_zone,
    jsonb_build_object('label', 'test', 'line1', 'test ghar'),
    'merchant', 'razorpay', 5000, 5000, 'refund-093-a', 'placed'
  )
  RETURNING id INTO v_order_a;

  INSERT INTO public.payments (
    order_id, customer_id, idempotency_key, provider,
    razorpay_order_id, razorpay_payment_id, amount_paise, status
  ) VALUES (
    v_order_a, v_cust, 'refund-093-a-pay', 'razorpay',
    'order_TEST090A', 'pay_TEST090A', 5000, 'captured'
  )
  RETURNING id INTO v_pay_a;

  -- Order B: delivered, so the seller already holds an order_credit for it.
  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key, status, delivered_at
  ) VALUES (
    'REFUND-093-B', v_cust, v_store, v_zone,
    jsonb_build_object('label', 'test', 'line1', 'test ghar b'),
    'merchant', 'razorpay', 5000, 5000, 'refund-093-b', 'delivered', now()
  )
  RETURNING id INTO v_order_b;

  INSERT INTO public.payments (
    order_id, customer_id, idempotency_key, provider,
    razorpay_order_id, razorpay_payment_id, amount_paise, status
  ) VALUES (
    v_order_b, v_cust, 'refund-093-b-pay', 'razorpay',
    'order_TEST090B', 'pay_TEST090B', 5000, 'captured'
  )
  RETURNING id INTO v_pay_b;

  SELECT * INTO v_credit_b FROM public.settlement_ledger
   WHERE order_id = v_order_b AND entry_type = 'order_credit';
  IF v_credit_b.id IS NULL THEN
    RAISE EXCEPTION 'PRECONDITION: trg_seller_earnings did not credit the delivered order B';
  END IF;
  IF v_credit_b.net_amount_paise <= 0 THEN
    RAISE EXCEPTION 'PRECONDITION: order B credit net is % — fee config missing?', v_credit_b.net_amount_paise;
  END IF;
  RAISE NOTICE 'fixtures ready: order A %, order B %, credit B gross % commission % net %',
    v_order_a, v_order_b, v_credit_b.gross_amount_paise, v_credit_b.commission_paise,
    v_credit_b.net_amount_paise;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 1. CANCELLATION — the customer cancels; the refund must be claimed, and the
  --    second cancel must not create a second claim.
  -- ═════════════════════════════════════════════════════════════════════════
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT public.cancel_order_and_release_stock(v_order_a, 'customer_cancelled') INTO v_json;
  EXECUTE 'RESET ROLE';

  IF (v_json->>'status') <> 'refund_pending' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: cancel returned status %, expected refund_pending', v_json->>'status';
  END IF;
  IF (SELECT status FROM public.orders WHERE id = v_order_a) <> 'refund_pending' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: order A is not in refund_pending after cancel';
  END IF;
  IF (SELECT status FROM public.payments WHERE id = v_pay_a) <> 'refund_pending' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: payment A is not in refund_pending after cancel';
  END IF;

  SELECT count(*) INTO v_n FROM public.refunds WHERE order_id = v_order_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'H-1 STILL BROKEN: cancel left % refunds row(s); the money has no record', v_n;
  END IF;
  SELECT id INTO v_refund_a FROM public.refunds
   WHERE order_id = v_order_a AND idempotency_key = 'ord_' || v_order_a::text;
  IF v_refund_a IS NULL THEN
    RAISE EXCEPTION 'H-1 REGRESSION: refunds row has the wrong idempotency_key (expected ord_<order>)';
  END IF;
  IF (SELECT status FROM public.refunds WHERE id = v_refund_a) <> 'pending' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: a claim must start pending';
  END IF;
  IF (SELECT amount_paise FROM public.refunds WHERE id = v_refund_a) <> 5000 THEN
    RAISE EXCEPTION 'H-1 REGRESSION: claim amount % is not the captured payment 5000',
      (SELECT amount_paise FROM public.refunds WHERE id = v_refund_a);
  END IF;
  RAISE NOTICE 'H-1 ok: cancellation claimed refund % for order A', v_refund_a;

  -- Second cancel: refused by the status check, no second claim.
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := '';
  BEGIN
    PERFORM public.cancel_order_and_release_stock(v_order_a, 'customer_cancelled');
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  IF v_err = '' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: the same order could be cancelled twice';
  END IF;
  SELECT count(*) INTO v_n FROM public.refunds WHERE order_id = v_order_a;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'H-1 REGRESSION: a second cancel created % claims (err=%)', v_n, v_err;
  END IF;
  RAISE NOTICE 'H-1 ok: a second cancel is refused (%) and claims stay at 1', v_err;

  -- Claim replay is idempotent.
  SELECT public.claim_order_refund(v_order_a) INTO v_json;
  IF (v_json->>'deduplicated')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'H-1 REGRESSION: claim replay did not report deduplicated';
  END IF;
  IF (v_json->>'refund_id')::uuid <> v_refund_a THEN
    RAISE EXCEPTION 'H-1 REGRESSION: claim replay returned a different refund id';
  END IF;

  -- Execute. One transaction must land every state.
  SELECT public.complete_refund(v_refund_a, 'rfnd_TEST090A') INTO v_json;
  IF (SELECT status FROM public.refunds WHERE id = v_refund_a) <> 'processed' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: refund is not processed after complete_refund';
  END IF;
  IF (SELECT razorpay_refund_id FROM public.refunds WHERE id = v_refund_a) <> 'rfnd_TEST090A' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: the Razorpay refund id was not stored';
  END IF;
  IF (SELECT status FROM public.payments WHERE id = v_pay_a) <> 'refunded' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: payment A did not reach refunded';
  END IF;
  IF (SELECT status FROM public.orders WHERE id = v_order_a) <> 'refunded' THEN
    RAISE EXCEPTION 'H-1 STILL BROKEN: order A stuck at % after the refund completed',
      (SELECT status FROM public.orders WHERE id = v_order_a);
  END IF;
  RAISE NOTICE 'H-1 ok: order A refund_pending -> refunded, payment refunded, refund processed';

  -- A cancelled order was never delivered, so the seller has nothing to give back.
  SELECT count(*) INTO v_n FROM public.settlement_ledger
   WHERE order_id = v_order_a AND entry_type = 'refund_debit';
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'H-7 REGRESSION: an undelivered cancelled order produced % seller debit(s)', v_n;
  END IF;

  -- Replay: no second state change, no second debit, still processed.
  SELECT public.complete_refund(v_refund_a, 'rfnd_TEST090A') INTO v_json;
  IF (v_json->>'deduplicated')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'H-1 REGRESSION: complete_refund replay did not report deduplicated';
  END IF;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 2. SELLER REVERSAL — a delivered order is refunded through a return; the
  --    seller's net must be taken back exactly once.
  -- ═════════════════════════════════════════════════════════════════════════
  INSERT INTO public.return_requests (
    order_id, customer_id, store_id, reason, status, refund_mode, refund_amount_paise
  ) VALUES (
    v_order_b, v_cust, v_store, 'damaged', 'refund_initiated', 'razorpay_refund', 5000
  )
  RETURNING id INTO v_return_b;

  INSERT INTO public.refunds (
    payment_id, order_id, amount_paise, reason, status, idempotency_key
  ) VALUES (
    v_pay_b, v_order_b, 5000, 'Return ' || v_return_b || ' — approved refund',
    'pending', 'ret_' || v_return_b::text
  )
  RETURNING id INTO v_refund_b;

  SELECT public.complete_refund(v_refund_b, 'rfnd_TEST090B') INTO v_json;

  IF (SELECT status FROM public.return_requests WHERE id = v_return_b) <> 'completed' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: the return did not close (status=%)',
      (SELECT status FROM public.return_requests WHERE id = v_return_b);
  END IF;
  IF (SELECT status FROM public.orders WHERE id = v_order_b) <> 'refunded' THEN
    RAISE EXCEPTION 'H-1 REGRESSION: the refunded delivered order is not refunded';
  END IF;

  SELECT count(*) INTO v_n FROM public.settlement_ledger
   WHERE order_id = v_order_b AND entry_type = 'refund_debit';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'H-7 STILL BROKEN: % refund_debit row(s) for order B, expected 1', v_n;
  END IF;

  SELECT * INTO v_debit_b FROM public.settlement_ledger
   WHERE order_id = v_order_b AND entry_type = 'refund_debit';
  IF v_debit_b.net_amount_paise <> -v_credit_b.net_amount_paise THEN
    RAISE EXCEPTION 'H-7 REGRESSION: debit net % does not reverse credit net %',
      v_debit_b.net_amount_paise, v_credit_b.net_amount_paise;
  END IF;
  IF v_debit_b.gross_amount_paise <> -v_credit_b.net_amount_paise THEN
    RAISE EXCEPTION 'H-7 REGRESSION: debit gross % is not the reversed net %',
      v_debit_b.gross_amount_paise, v_credit_b.net_amount_paise;
  END IF;
  IF v_debit_b.commission_paise <> 0 THEN
    RAISE EXCEPTION 'H-7 REGRESSION: debit commission % is not 0', v_debit_b.commission_paise;
  END IF;
  IF v_debit_b.gross_amount_paise - v_debit_b.commission_paise <> v_debit_b.net_amount_paise THEN
    RAISE EXCEPTION 'H-7 REGRESSION: debit breaks gross - commission = net';
  END IF;
  RAISE NOTICE 'H-7 ok: order B debit reverses net % -> %', v_credit_b.net_amount_paise,
    v_debit_b.net_amount_paise;

  -- Webhook replay must not debit twice.
  SELECT public.complete_refund(v_refund_b, 'rfnd_TEST090B') INTO v_json;
  SELECT count(*) INTO v_n FROM public.settlement_ledger
   WHERE order_id = v_order_b AND entry_type = 'refund_debit';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'H-7 STILL BROKEN: a replayed completion produced % debits', v_n;
  END IF;
  RAISE NOTICE 'H-7 ok: a replayed completion keeps one debit';

  -- ═════════════════════════════════════════════════════════════════════════
  -- 3. BATCHING — credits net against the debit; a non-positive net pays nothing.
  -- ═════════════════════════════════════════════════════════════════════════
  -- '{}' rather than '': auth.uid() casts this setting to jsonb, and an empty
  -- string is not valid JSON.
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('request.jwt.claim.role', '', true);

  /* 145 puts every credit behind a payout hold (`payout_hold_hours`, default 72)
   * so a return window closes first. That rule is tested where it lives; this
   * section is about whether a debit *nets* against a credit, and a hold that has
   * not elapsed would leave every row below fresh and unbatchable — the test would
   * then be asserting the hold, not the netting. Zero is a legal value
   * (CHECK 0..720) and the whole block rolls back.
   */
  UPDATE public.ops_seller_fee_config SET payout_hold_hours = 0 WHERE singleton = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund_execution: ops_seller_fee_config has no singleton row';
  END IF;

  SELECT public.build_seller_settlements() INTO v_json;
  v_batches := (v_json->>'batches_created')::int;
  IF v_batches <> 0 THEN
    RAISE EXCEPTION 'H-7 REGRESSION: % batch(es) created when credit % and debit % net to 0',
      v_batches, v_credit_b.net_amount_paise, v_debit_b.net_amount_paise;
  END IF;
  SELECT count(*) INTO v_n FROM public.seller_settlements WHERE store_id = v_store;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'H-7 STILL BROKEN: a settlement was created for a store that nets to 0';
  END IF;
  RAISE NOTICE 'H-7b ok: a zero net creates no batch and pays nothing';

  -- A later delivery gives the store a positive balance; the debit is consumed
  -- by that batch, not paid out on top.
  INSERT INTO public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, payment_method,
    subtotal_paise, total_paise, idempotency_key, status, delivered_at
  ) VALUES (
    'REFUND-093-C', v_cust, v_store, v_zone,
    jsonb_build_object('label', 'test', 'line1', 'test ghar c'),
    'merchant', 'cod', 2000, 2000, 'refund-093-c', 'delivered', now()
  )
  RETURNING id INTO v_order_c;

  SELECT public.build_seller_settlements() INTO v_json;
  v_batches := (v_json->>'batches_created')::int;
  IF v_batches <> 1 THEN
    RAISE EXCEPTION 'H-7b REGRESSION: expected 1 batch, got %', v_batches;
  END IF;

  SELECT * INTO v_batch FROM public.seller_settlements WHERE store_id = v_store ORDER BY created_at DESC LIMIT 1;
  IF v_batch.net_paise <> v_credit_b.net_amount_paise + (SELECT net_amount_paise FROM public.settlement_ledger WHERE order_id = v_order_c AND entry_type = 'order_credit') + v_debit_b.net_amount_paise THEN
    RAISE EXCEPTION 'H-7b REGRESSION: batch net % is not credits + debit', v_batch.net_paise;
  END IF;
  IF v_batch.net_paise <= 0 THEN
    RAISE EXCEPTION 'H-7b REGRESSION: batch net % is not positive', v_batch.net_paise;
  END IF;
  IF v_batch.gross_paise - v_batch.commission_paise <> v_batch.net_paise THEN
    RAISE EXCEPTION 'H-7b REGRESSION: batch breaks gross - commission = net (% - % <> %)',
      v_batch.gross_paise, v_batch.commission_paise, v_batch.net_paise;
  END IF;
  IF v_batch.order_count <> 2 THEN
    RAISE EXCEPTION 'H-7b REGRESSION: batch order_count %, expected 2 credits', v_batch.order_count;
  END IF;

  SELECT count(*) INTO v_n FROM public.settlement_ledger
   WHERE store_id = v_store AND status = 'pending' AND settlement_id IS NULL;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'H-7b REGRESSION: % pending ledger row(s) left out of the batch', v_n;
  END IF;
  RAISE NOTICE 'H-7b ok: batch net % = credits % + debit %, all rows linked',
    v_batch.net_paise, v_credit_b.net_amount_paise, v_debit_b.net_amount_paise;

  -- ═════════════════════════════════════════════════════════════════════════
  -- 4. AUTHORITY — the money functions are service_role only.
  -- ═════════════════════════════════════════════════════════════════════════
  IF has_function_privilege('authenticated', 'public.complete_refund(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'AUTHORITY: authenticated can EXECUTE complete_refund';
  END IF;
  IF has_function_privilege('authenticated', 'public.claim_order_refund(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'AUTHORITY: authenticated can EXECUTE claim_order_refund';
  END IF;
  IF has_function_privilege('anon', 'public.complete_refund(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'AUTHORITY: anon can EXECUTE complete_refund';
  END IF;

  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_err := '';
  BEGIN
    PERFORM public.complete_refund(v_refund_a, 'rfnd_FORGED');
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  IF v_err = '' THEN
    RAISE EXCEPTION 'AUTHORITY: a signed-in customer completed a refund';
  END IF;
  IF v_err NOT LIKE '%permission denied%' THEN
    RAISE EXCEPTION 'AUTHORITY: complete_refund refused for the wrong reason: %', v_err;
  END IF;
  RAISE NOTICE 'AUTHORITY ok: a customer cannot complete a refund (%)', v_err;

  RAISE NOTICE 'refund_execution: ALL CHECKS PASSED';
END $$;

ALTER TABLE public.orders ENABLE TRIGGER trg_orders_service_hours;

ROLLBACK;
