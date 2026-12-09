-- ============================================================================
-- 088 — Financial authority and client write guards
-- ============================================================================
-- Closes the confirmed findings from docs/AUDIT_REPORT.md (2026-12-09):
--
--   C-1  A rider could raise their own payout (or mark the task delivered)
--        with a direct PostgREST PATCH on delivery_tasks. The RLS policy
--        scopes WHICH ROW the rider may update, never WHICH COLUMNS.
--        Reproduced from the source of truth:
--          002_rls_policies.sql  delivery_tasks_rider_or_admin_update
--          032_w_rider_payouts_cod.sql  trg_rider_payout_stamp only fills
--            rider_payout_paise when the NEW value is <= 0, so a client-set
--            positive value is preserved; status='delivered' needs no OTP.
--
--   C-2  A merchant could write orders.status='delivered' directly, which
--        fires trg_seller_earnings_on_delivered (031) and credits the
--        settlement ledger for a delivery that never happened. The same
--        policy let a merchant cancel an order without releasing stock or
--        refunding wallet coins.
--
--   H-3  expire_stale_payment_pending_orders() cancelled an abandoned
--        Razorpay order but did not return the wallet coins redeemed at
--        checkout, and did not give back the coupon use. The customer lost
--        the coins; the campaign lost a use.
--
--   H-7  profiles.preferred_language allowed only en/hi/hinglish while the
--        shipped app writes en/hi/mwr/hi-Latn. Saving Marwari or Hinglish
--        failed the CHECK, and the client ignores the error.
--
-- NOT CHANGED HERE
--   * Rider direct UPDATE of delivery_tasks.status to accepted/picked_up is
--     the shipped flow (features/rider/hooks/useRiderTask.ts) and stays allowed
--     by this guard. Only assignment, payout, distance and the two terminal
--     statuses (delivered/failed) are guarded. Note that 005 already dropped
--     delivery_tasks_rider_or_admin_update, so those app writes are filtered to
--     zero rows by RLS today — a separate defect, recorded in AUDIT_REPORT.md
--     and deliberately not changed here.
--   * orders UPDATE is revoked from authenticated entirely: no client file
--     updates orders directly (grep: 0 hits), all transitions go through
--     SECURITY DEFINER RPCs or the service-role order-lifecycle function.
--   * service_role (edge functions, pg_cron) and the table owner are exempt,
--     so order-lifecycle, auto-assign, Shield and the sweepers keep working.
--
-- ROLLBACK
--   DROP TRIGGER IF EXISTS trg_delivery_task_write_guard ON public.delivery_tasks;
--   DROP FUNCTION IF EXISTS public.guard_delivery_task_write();
--   GRANT UPDATE ON public.orders TO authenticated;
--   -- restore 001/048 preferred_language CHECK; recreate
--   -- expire_stale_payment_pending_orders from 010.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. orders: no client-side UPDATE at all
-- ---------------------------------------------------------------------------
REVOKE UPDATE ON public.orders FROM authenticated;
REVOKE UPDATE ON public.orders FROM anon;

COMMENT ON TABLE public.orders IS
  'Order state and money are written only by SECURITY DEFINER RPCs and the '
  'service-role order-lifecycle function. The authenticated role has no UPDATE '
  'privilege (migration 088) — the RLS policy remains for documentation only.';

-- ---------------------------------------------------------------------------
-- 2. delivery_tasks: column-level guard for app roles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_delivery_task_write()
RETURNS TRIGGER
LANGUAGE plpgsql
/*
 * SECURITY INVOKER is required. Inside a SECURITY DEFINER function
 * current_user is the owner for every caller, so the exemption below would
 * always be true and the guard would never fire. Same failure mode migration
 * 081 documents for order_items.
 */
SECURITY INVOKER
SET search_path TO 'public', 'auth'
AS $$
DECLARE
    v_exempt BOOLEAN;
BEGIN
    /*
     * service_role is exempt by ROLE, not by the absence of a claim. PostgREST
     * sets request.jwt.claim.role = 'service_role' on a service-key request, so
     * the older `AND claim_role IS NULL` form exempts only raw psql sessions and
     * would raise on every order-lifecycle delivery write — breaking the real
     * handover path. A client JWT can never make current_user service_role:
     * the role comes from the key PostgREST authenticated with, not the caller.
     */
    v_exempt := current_user IN ('postgres', 'supabase_admin', 'service_role');
    IF v_exempt THEN
        RETURN NEW;
    END IF;

    /*
     * Only columns that exist on delivery_tasks. The plaintext OTP columns were
     * dropped by 005 (they live in delivery_handover_otps, RLS deny-all), so a
     * guard that named them raised
     *     record "new" has no field "pickup_otp"
     * on EVERY app-role write, including the rider's own picked_up. That is the
     * same class of failure as 081's SECURITY DEFINER guard: present, enabled,
     * and wrong. infrastructure/tests/financial_authority_tamper.sql G3 caught
     * it on a disposable database.
     */
    IF NEW.order_id IS DISTINCT FROM OLD.order_id
       OR NEW.store_id IS DISTINCT FROM OLD.store_id
       OR NEW.rider_id IS DISTINCT FROM OLD.rider_id
       OR NEW.rider_payout_paise IS DISTINCT FROM OLD.rider_payout_paise
       OR NEW.distance_meters IS DISTINCT FROM OLD.distance_meters THEN
        RAISE EXCEPTION
            'Delivery assignment, payout and distance fields are server-written only (task %)', OLD.id
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    /*
     * Terminal states are evidence, not buttons. `delivered` requires the
     * handover OTP (085) and the COD ledger row (083); `failed` requires a
     * validated reason (082). Both are written by the order-lifecycle
     * function as service_role.
     */
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NEW.status IN ('delivered', 'failed') THEN
        RAISE EXCEPTION
            'Delivery % must be recorded through the verified handover path, not a direct write',
            NEW.status
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_delivery_task_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_delivery_task_write_guard ON public.delivery_tasks;
CREATE TRIGGER trg_delivery_task_write_guard
    BEFORE UPDATE ON public.delivery_tasks
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_delivery_task_write();

-- ---------------------------------------------------------------------------
-- 3. preferred_language: accept every shipped locale
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_preferred_language_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_preferred_language_check
    CHECK (preferred_language IN ('en', 'hi', 'mwr', 'hi-Latn', 'hinglish'));

COMMENT ON COLUMN public.profiles.preferred_language IS
  'Shipped app locales: en, hi, mwr (Marwari), hi-Latn (Hinglish). hinglish '
  'is retained for rows written before the i18n key rename.';

-- ---------------------------------------------------------------------------
-- 4. stale payment_pending expiry: return wallet coins and coupon use
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_stale_payment_pending_orders(
  p_max_age_minutes integer DEFAULT 30
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_order record;
  v_item record;
  v_expired uuid[] := '{}';
  v_cutoff timestamptz;
  v_wallet_refunded integer := 0;
BEGIN
  IF p_max_age_minutes IS NULL OR p_max_age_minutes < 5 THEN
    p_max_age_minutes := 5; -- floor: never expire a payment window < 5 min
  END IF;
  v_cutoff := now() - make_interval(mins => p_max_age_minutes);

  FOR v_order IN
    SELECT id, customer_id, order_number, wallet_coins_used, coupon_code
    FROM public.orders
    WHERE status = 'payment_pending'
      AND created_at < v_cutoff
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_item IN
      SELECT store_product_id, qty
      FROM public.order_items
      WHERE order_id = v_order.id
      ORDER BY store_product_id
    LOOP
      BEGIN
        PERFORM public.release_inventory(
          v_item.store_product_id,
          v_item.qty,
          v_order.id,
          'payment_window_expired'
        );
      EXCEPTION WHEN OTHERS THEN
        -- Item already released elsewhere; keep sweeping the rest.
        NULL;
      END;
    END LOOP;

    UPDATE public.orders
    SET status = 'cancelled'
    WHERE id = v_order.id;

    UPDATE public.payments
    SET status = 'failed'
    WHERE order_id = v_order.id
      AND status = 'created';

    /*
     * H-3: the wallet coins were redeemed INSIDE create_checkout_order before
     * the Razorpay window opened (045, wallet_redeem). An abandoned payment
     * used to cancel the order and keep the coins. Credit them back with the
     * same 180-day lifetime cancel_order_and_release_stock uses.
     */
    IF v_order.wallet_coins_used > 0 THEN
      PERFORM public.wallet_credit(
        v_order.customer_id,
        v_order.wallet_coins_used,
        'refund',
        'Order ' || v_order.order_number || ' payment window expired refund',
        180,
        'order',
        v_order.id,
        true
      );
      v_wallet_refunded := v_wallet_refunded + 1;
    END IF;

    /*
     * Give the coupon use back. create_checkout_order increments used_count
     * when it prices the code, so an abandoned payment consumed a limited
     * campaign slot that no customer received.
     */
    IF v_order.coupon_code IS NOT NULL THEN
      UPDATE public.promotions
      SET used_count = GREATEST(0, used_count - 1)
      WHERE upper(code) = upper(v_order.coupon_code);
    END IF;

    PERFORM public.record_audit_log(
      null,
      'system',
      'order.expire_stale_payment',
      'orders',
      v_order.id,
      jsonb_build_object('status', 'payment_pending'),
      jsonb_build_object(
        'status', 'cancelled',
        'wallet_coins_refunded', v_order.wallet_coins_used,
        'coupon_code', v_order.coupon_code
      ),
      jsonb_build_object('order_number', v_order.order_number, 'reason', 'payment_window_expired')
    );

    v_expired := v_expired || v_order.id;
  END LOOP;

  RETURN jsonb_build_object(
    'expired_count', coalesce(array_length(v_expired, 1), 0),
    'wallet_refunded_orders', v_wallet_refunded,
    'order_ids', to_jsonb(v_expired)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expire_stale_payment_pending_orders(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_payment_pending_orders(integer) TO service_role;

COMMIT;
