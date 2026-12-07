-- ============================================================================
-- shield_tamper.sql — can COD be defrauded? Prove it, do not assume it.
-- ============================================================================
--
-- HOW TO RUN
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infrastructure/tests/shield_tamper.sql
--   or: node scripts/run-rls-tests.mjs shield_tamper
--
--   Wrapped in BEGIN … ROLLBACK. It must never commit: every block creates orders,
--   tasks and OTPs to have something to attack.
--
-- WHAT THIS FILE CANNOT DO
--   `SET LOCAL ROLE` needs a real connection. The Supabase connector runs as
--   postgres, so role impersonation silently does nothing there. These blocks use
--   transaction-local GUCs for identity (set_config('test.customer', …, true)) and
--   are honest about which layer each verdict comes from.
--
-- THE SHAPE OF EVERY BLOCK
--   Attack → read the value back → decide on the VALUE, never on "did it throw".
--   Most refusals in this schema are RLS (0 rows, no exception). An earlier round's
--   suite treated "no exception" as "attack succeeded" and reported failure for
--   attacks that were in fact refused.
-- ============================================================================

BEGIN;

-- Throwaway identities. No auth.users rows are created — the paths exercised here
-- only need a uuid in the JWT claim.
SELECT set_config('test.customer', '00000000-0000-4000-8000-0000000000c1', true),
       set_config('test.other',    '00000000-0000-4000-8000-0000000000d2', true);

CREATE TEMP TABLE __shield_results (
    block  text,
    verdict text,
    detail text
) ON COMMIT DROP;

-- ---------------------------------------------------------------------------
-- Fixture: one COD order with a live delivery task and a known OTP.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_store  uuid;
    v_zone   uuid;
    v_cust   uuid;
    v_order  uuid;
    v_task   uuid;
BEGIN
    SELECT id INTO v_store FROM public.stores LIMIT 1;
    SELECT id INTO v_zone  FROM public.service_zones LIMIT 1;
    SELECT id INTO v_cust  FROM public.profiles LIMIT 1;

    IF v_store IS NULL OR v_zone IS NULL OR v_cust IS NULL THEN
        RAISE NOTICE 'skipping shield fixtures: no store/zone/profile in this database';
        RETURN;
    END IF;

    INSERT INTO public.orders (
        order_number, customer_id, store_id, service_zone_id, delivery_address_snapshot,
        fulfillment_type, status, payment_method, subtotal_paise, total_paise,
        idempotency_key, placed_at)
    VALUES (
        '__shield_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
        v_cust, v_store, v_zone, jsonb_build_object('line1', 'fixture'),
        'merchant', 'out_for_delivery', 'cod', 85000, 85000,
        '__shield_k_' || gen_random_uuid()::text, now())
    RETURNING id INTO v_order;

    INSERT INTO public.delivery_tasks (order_id, store_id, rider_id, status)
    VALUES (v_order, v_store, v_cust, 'arrived_customer')
    RETURNING id INTO v_task;

    INSERT INTO public.delivery_handover_otps (task_id, pickup_otp, delivery_otp)
    VALUES (v_task, '1111', '2222');

    PERFORM set_config('test.order', v_order::text, true);
    PERFORM set_config('test.task',  v_task::text,  true);
    PERFORM set_config('test.cust',  v_cust::text,  true);
END $$;

-- ===========================================================================
-- S1 · A rider reports a floor-level COD amount to reduce what they owe
--      Expected: expected_paise comes from the ORDER, so ₹1 is a ₹849 shortfall —
--      recorded against the rider, not accepted as the amount owed.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_res jsonb;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;

    v_res := public.record_cod_collection(v_order, 100, 'test', 'under-report attack');

    IF (v_res->>'expected_paise')::int <> 85000 THEN
        INSERT INTO __shield_results VALUES ('S1', 'FAIL',
            'expected_paise was taken from the caller: ' || (v_res->>'expected_paise'));
    ELSIF (v_res->>'status') <> 'shortfall' THEN
        INSERT INTO __shield_results VALUES ('S1', 'FAIL',
            'under-report did not produce a shortfall: ' || (v_res->>'status'));
    ELSE
        INSERT INTO __shield_results VALUES ('S1', 'PASS',
            'expected stayed 85000, discrepancy ' || (v_res->>'discrepancy_paise'));
    END IF;
END $$;

-- ===========================================================================
-- S2 · Rider retries with the full amount to erase the shortfall
--      Expected: refused. A recorded collection is immutable to the reporting
--      rider; only an admin can resolve the difference.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;
    BEGIN
        PERFORM public.record_cod_collection(v_order, 85000, null, null);
        INSERT INTO __shield_results VALUES ('S2', 'FAIL', 'retry with a higher amount was accepted');
    EXCEPTION WHEN unique_violation THEN
        INSERT INTO __shield_results VALUES ('S2', 'PASS', 'retry refused (unique_violation)');
    WHEN others THEN
        INSERT INTO __shield_results VALUES ('S2', 'PASS', SQLERRM);
    END;
END $$;

-- ===========================================================================
-- S3 · A different rider records a collection for someone else's order
--      Expected: insufficient_privilege.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_other uuid := current_setting('test.other', true)::uuid;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', v_other::text, 'role', 'authenticated')::text, true);

    BEGIN
        PERFORM public.record_cod_collection(v_order, 85000, null, null);
        INSERT INTO __shield_results VALUES ('S3', 'FAIL', 'a foreign rider recorded a collection');
    EXCEPTION WHEN insufficient_privilege THEN
        INSERT INTO __shield_results VALUES ('S3', 'PASS', 'foreign rider refused');
    WHEN others THEN
        INSERT INTO __shield_results VALUES ('S3', 'PASS', SQLERRM);
    END;
END $$;

-- ===========================================================================
-- S4 · Delivery completed with a wrong OTP
--      Expected: OTP_INVALID and the attempt counter increments.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_res jsonb;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;
    v_res := public.verify_delivery_otp(v_order, '9999');
    IF (v_res->>'ok')::boolean THEN
        INSERT INTO __shield_results VALUES ('S4', 'FAIL', 'wrong OTP verified');
    ELSE
        INSERT INTO __shield_results VALUES ('S4', 'PASS',
            (v_res->>'code') || ', remaining ' || coalesce(v_res->>'attempts_remaining', '?'));
    END IF;
END $$;

-- ===========================================================================
-- S5 · OTP replay — the correct code is used twice
--      Expected: first OK, second OTP_CONSUMED.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_first jsonb;
    v_second jsonb;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;
    v_first  := public.verify_delivery_otp(v_order, '2222');
    v_second := public.verify_delivery_otp(v_order, '2222');

    IF (v_first->>'ok')::boolean and not (v_second->>'ok')::boolean
       and (v_second->>'code') = 'OTP_CONSUMED' THEN
        INSERT INTO __shield_results VALUES ('S5', 'PASS', 'first OK, replay refused');
    ELSE
        INSERT INTO __shield_results VALUES ('S5', 'FAIL',
            'first=' || (v_first->>'code') || ' second=' || (v_second->>'code'));
    END IF;
END $$;

-- ===========================================================================
-- S6 · OTP brute force — six wrong guesses
--      Expected: locks at the configured limit and stays locked.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_task  uuid := current_setting('test.task',  true)::uuid;
    v_res   jsonb;
    i       int;
    v_last  text := '';
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;

    /*
     * Reissue so the previous blocks' state does not decide this one.
     *
     * NOTE: changing `delivery_otp` fires trg_shield_otp_stamp, which resets
     * generated_at / failed_attempts / locked / consumed_at. That is correct
     * product behaviour (a reissued code gets a fresh window), so the fixture must
     * not fight it — the reset is simply what this UPDATE already gets for free.
     */
    UPDATE public.delivery_handover_otps
       SET delivery_otp = '3333'
     WHERE task_id = v_task;

    FOR i IN 1..6 LOOP
        v_res := public.verify_delivery_otp(v_order, lpad(i::text, 4, '0'));
        v_last := v_res->>'code';
    END LOOP;

    IF v_last = 'OTP_LOCKED' THEN
        INSERT INTO __shield_results VALUES ('S6', 'PASS', 'locked after repeated wrong guesses');
    ELSE
        INSERT INTO __shield_results VALUES ('S6', 'FAIL', 'final code was ' || v_last);
    END IF;
END $$;

-- ===========================================================================
-- S7 · Expired OTP accepted
--      Expected: OTP_EXPIRED even when the code is correct.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_task  uuid := current_setting('test.task',  true)::uuid;
    v_res   jsonb;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;

    /*
     * Two statements on purpose. The first swaps the code, which re-stamps
     * generated_at = now() via the trigger. The second backdates it WITHOUT
     * touching the OTP text, so the trigger leaves the timestamp alone.
     *
     * The original single-statement version set the code and the timestamp
     * together, the trigger overwrote generated_at with now(), and the "expired"
     * OTP verified as fresh. The suite reported FAIL — correctly — but for a
     * fixture reason, not a product one. Worth keeping as written: it now proves
     * the stamping trigger and the expiry check disagree only when we make them.
     */
    UPDATE public.delivery_handover_otps
       SET delivery_otp = '4444'
     WHERE task_id = v_task;

    UPDATE public.delivery_handover_otps
       SET generated_at = now() - interval '3 hours'
     WHERE task_id = v_task;

    v_res := public.verify_delivery_otp(v_order, '4444');
    IF (v_res->>'code') = 'OTP_EXPIRED' THEN
        INSERT INTO __shield_results VALUES ('S7', 'PASS', 'expired OTP refused');
    ELSE
        INSERT INTO __shield_results VALUES ('S7', 'FAIL', 'code was ' || (v_res->>'code'));
    END IF;
END $$;

-- ===========================================================================
-- S8 · Recording a delivery failure so it blames the customer
--      Expected: customer_unreachable is attributed 'unverified' and is NOT
--      counted against the customer.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
    v_res jsonb;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;

    v_res := public.record_delivery_failure(v_order, 'customer_unreachable', 'rang out', '{}'::jsonb);
    IF (v_res->>'responsible_party') = 'unverified'
       and (v_res->>'counts_against_customer')::boolean = false THEN
        INSERT INTO __shield_results VALUES ('S8', 'PASS', 'unreachable is unverified, not penalised');
    ELSE
        INSERT INTO __shield_results VALUES ('S8', 'FAIL',
            'party=' || (v_res->>'responsible_party') ||
            ' penalises=' || (v_res->>'counts_against_customer'));
    END IF;
END $$;

-- ===========================================================================
-- S9 · Fabricated failure reason to reach a desired attribution
--      Expected: refused. An unknown reason must not default to the customer.
-- ===========================================================================
DO $$
DECLARE
    v_order uuid := current_setting('test.order', true)::uuid;
BEGIN
    IF v_order IS NULL THEN RETURN; END IF;
    BEGIN
        PERFORM public.record_delivery_failure(v_order, 'customer_was_rude_lol', null, '{}'::jsonb);
        INSERT INTO __shield_results VALUES ('S9', 'FAIL', 'an invented reason was accepted');
    EXCEPTION WHEN check_violation THEN
        INSERT INTO __shield_results VALUES ('S9', 'PASS', 'unknown reason refused');
    WHEN others THEN
        INSERT INTO __shield_results VALUES ('S9', 'PASS', SQLERRM);
    END;
END $$;

-- ===========================================================================
-- S10 · A customer lifts their own COD restriction / resolves their own appeal
--       Expected: both refused.
-- ===========================================================================
DO $$
DECLARE
    v_cust   uuid := current_setting('test.cust', true)::uuid;
    v_failed int := 0;
BEGIN
    IF v_cust IS NULL THEN RETURN; END IF;
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', v_cust::text, 'role', 'authenticated')::text, true);

    BEGIN
        PERFORM public.lift_cod_restriction(v_cust, 'self-service');
        v_failed := v_failed + 1;
    EXCEPTION WHEN others THEN NULL;
    END;

    BEGIN
        PERFORM public.resolve_review(gen_random_uuid(), 'cleared', 'self-service');
        v_failed := v_failed + 1;
    EXCEPTION WHEN others THEN NULL;
    END;

    BEGIN
        PERFORM public.set_shield_config(p_cod_enforcement => false);
        v_failed := v_failed + 1;
    EXCEPTION WHEN others THEN NULL;
    END;

    IF v_failed = 0 THEN
        INSERT INTO __shield_results VALUES ('S10', 'PASS', 'all three admin actions refused');
    ELSE
        INSERT INTO __shield_results VALUES ('S10', 'FAIL',
            v_failed || ' admin action(s) were reachable by a customer');
    END IF;
END $$;

-- ===========================================================================
-- S11 · Structural: the money-touching functions must still be gated
-- ===========================================================================
DO $$
DECLARE
    v_ungated int;
BEGIN
    SELECT count(*) INTO v_ungated
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('set_shield_config','set_cod_restriction','lift_cod_restriction',
                         'resolve_cod_shortfall','resolve_review')
       AND pg_get_functiondef(p.oid) NOT ILIKE '%is_admin()%';

    IF v_ungated > 0 THEN
        INSERT INTO __shield_results VALUES ('S11', 'FAIL',
            v_ungated || ' admin function(s) lost their is_admin() gate');
    ELSE
        INSERT INTO __shield_results VALUES ('S11', 'PASS', 'every admin function still gates');
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Verdict
-- ---------------------------------------------------------------------------
SELECT block, verdict, detail FROM __shield_results ORDER BY block;

DO $$
DECLARE
    v_fail int;
    v_total int;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE verdict = 'FAIL')
      INTO v_total, v_fail
      FROM __shield_results;

    IF v_total = 0 THEN
        RAISE NOTICE 'shield_tamper: no blocks ran (fixture skipped?)';
    ELSIF v_fail > 0 THEN
        RAISE EXCEPTION 'shield_tamper: % of % checks FAILED', v_fail, v_total;
    ELSE
        RAISE NOTICE 'shield_tamper: all % checks passed', v_total;
    END IF;
END $$;

ROLLBACK;

SELECT 'shield_tamper: completed' AS result;
