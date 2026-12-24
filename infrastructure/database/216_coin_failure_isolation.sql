-- 216: a refused coin credit must not take the main action down with it.
--
-- Row 17 of the 2026-12-22 scan. Since 129, `wallet_credit()` refuses when no
-- funded house campaign can pay (and the 15 Dec deploy log says production
-- has no coin engine yet). Four callers let that refusal kill the action they
-- were riding on:
--
--   * 026 referrals_on_first_order_delivered (trigger): a referred customer's
--     first delivery could not be marked delivered at all.
--   * 093 cancel_order_and_release_stock: an order that used coins could not
--     be cancelled (also row 31).
--   * 091 expire_stale_payment_pending_orders: one unpaid coin order aborted
--     the whole sweep — and, in the sweep's single transaction, rolled back
--     every order already expired in that run.
--   * 022 submit_delivery_feedback: the rating/tip inserts rolled back with
--     the refused +20 award.
--
-- Each credit is now isolated in its own exception block. Failures are
-- visible (audit row / warning / wallet_refund_failed flag) but never block
-- the delivery, cancellation, sweep or rating. `wallet_credit` itself is
-- unchanged: it still refuses unfunded coins loudly when called directly.

CREATE OR REPLACE FUNCTION public.referrals_on_first_order_delivered()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_referral public.referrals%ROWTYPE;
    v_referrer_coins INTEGER;
    v_referee_coins INTEGER;
    v_failed BOOLEAN := false;
    v_err TEXT;
BEGIN
    IF NEW.status <> 'delivered' OR OLD.status = 'delivered' THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_referral
    FROM public.referrals
    WHERE referee_id = NEW.customer_id
      AND status = 'signed_up'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    -- R1: 50/50 (500 coins each, 90-day expiry; refund source clamps at cap).
    -- Row 17: wallet_credit refuses when no funded house campaign can pay
    -- (129). That refusal must not roll back the delivery this trigger rides
    -- on, so each credit is isolated. A failed reward leaves the referral
    -- 'signed_up' (not falsely 'rewarded') and writes an audit row support
    -- can act on once the pot is funded.
    v_referrer_coins := 0;
    v_referee_coins := 0;
    BEGIN
        v_referrer_coins := public.wallet_credit(
            v_referral.referrer_id, 500, 'bonus',
            'Referral reward: ' || NEW.order_number || ' delivered',
            90, 'referral', v_referral.id, true
        );
    EXCEPTION WHEN OTHERS THEN
        v_failed := true;
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    END;
    BEGIN
        v_referee_coins := public.wallet_credit(
            v_referral.referee_id, 500, 'bonus',
            'Referral welcome reward: ' || NEW.order_number,
            90, 'referral', v_referral.id, true
        );
    EXCEPTION WHEN OTHERS THEN
        v_failed := true;
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    END;

    IF v_failed THEN
        PERFORM public.record_audit_log(
            NEW.customer_id, 'system', 'referral.reward_failed', 'referrals', v_referral.id,
            jsonb_build_object('status', v_referral.status),
            jsonb_build_object('order_id', NEW.id, 'referrer_coins', v_referrer_coins,
                               'referee_coins', v_referee_coins, 'error', v_err),
            jsonb_build_object('order_number', NEW.order_number)
        );
        RETURN NEW;
    END IF;

    UPDATE public.referrals
    SET status = 'rewarded',
        reward_referrer_coins = v_referrer_coins,
        reward_referee_coins = v_referee_coins,
        first_order_id = NEW.id,
        completed_at = now(),
        updated_at = now()
    WHERE id = v_referral.id;

    BEGIN
        PERFORM public.process_referral_ladder(v_referral.referrer_id);
    EXCEPTION WHEN OTHERS THEN
        -- Ladder tiers are best-effort on top of the base reward above.
        RAISE WARNING 'referral ladder failed for %: %', v_referral.referrer_id, SQLERRM;
    END;

    PERFORM public.record_audit_log(
        NEW.customer_id, 'system', 'referral.complete', 'referrals', v_referral.id,
        jsonb_build_object('status', v_referral.status),
        jsonb_build_object('order_id', NEW.id, 'referrer_coins', v_referrer_coins, 'referee_coins', v_referee_coins),
        jsonb_build_object('order_number', NEW.order_number)
    );

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_order_and_release_stock(p_order_id uuid, p_reason text DEFAULT 'customer_cancelled'::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_order public.orders%ROWTYPE;
    v_payment public.payments%ROWTYPE;
    v_item RECORD;
    v_next_status TEXT;
    v_actor_role TEXT;
    v_wallet_refund_coins INTEGER := 0;
    v_wallet_refund_failed BOOLEAN := false;
    v_wallet_error TEXT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT *
    INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF public.is_admin() THEN
        v_actor_role := 'admin';
    ELSIF public.is_merchant_owner_of_store(v_order.store_id) THEN
        v_actor_role := 'merchant';
    ELSIF v_order.customer_id = v_user_id THEN
        v_actor_role := 'customer';
    ELSE
        RAISE EXCEPTION 'Not authorized to cancel this order';
    END IF;

    IF v_order.status NOT IN ('created', 'payment_pending', 'placed', 'accepted', 'preparing', 'ready_for_pickup') THEN
        RAISE EXCEPTION 'Order in status % cannot be cancelled', v_order.status;
    END IF;

    IF v_actor_role = 'customer' AND v_order.status IN ('preparing', 'ready_for_pickup') THEN
        RAISE EXCEPTION 'Order already being prepared; contact support to cancel';
    END IF;

    FOR v_item IN
        SELECT store_product_id, qty
        FROM public.order_items
        WHERE order_id = v_order.id
        ORDER BY store_product_id
    LOOP
        PERFORM public.release_inventory(
            v_item.store_product_id,
            v_item.qty,
            v_order.id,
            COALESCE(p_reason, 'order_cancelled')
        );
    END LOOP;

    SELECT *
    INTO v_payment
    FROM public.payments
    WHERE order_id = v_order.id
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND AND v_payment.provider = 'razorpay' AND v_payment.status IN ('authorized', 'captured') THEN
        v_next_status := 'refund_pending';
        UPDATE public.payments
        SET status = 'refund_pending'
        WHERE id = v_payment.id;
    ELSE
        v_next_status := 'cancelled';
    END IF;

    UPDATE public.orders
    SET status = v_next_status,
        cancellation_reason = p_reason,
        cancelled_by = v_user_id,
        cancelled_at = now()
    WHERE id = v_order.id;

    -- 090: a captured prepaid payment gets a refund claim here, atomically with
    -- the cancellation. An `authorized` (uncaptured) payment is not refundable;
    -- it keeps the status and waits for an ops decision.
    IF v_next_status = 'refund_pending' AND v_payment.status = 'captured' THEN
        PERFORM public.claim_order_refund(v_order.id);
    END IF;

    UPDATE public.delivery_tasks
    SET status = 'cancelled'
    WHERE order_id = v_order.id
      AND status IN ('unassigned', 'assigned', 'accepted');

    -- W6 R6: wallet coins return with 180-day expiry (clamped to Rs10k cap).
    -- Row 17: the coin return is isolated — an unfunded/refused credit must
    -- not block the cancellation itself. The failure is reported in the
    -- audit log and the return value so support can re-credit manually.
    IF v_order.wallet_coins_used > 0 THEN
        BEGIN
            v_wallet_refund_coins := public.wallet_credit(
                v_order.customer_id,
                v_order.wallet_coins_used,
                'refund',
                'Order ' || v_order.order_number || ' cancelled refund',
                180,
                'order',
                v_order.id,
                true
            );
        EXCEPTION WHEN OTHERS THEN
            v_wallet_refund_coins := 0;
            v_wallet_refund_failed := true;
            GET STACKED DIAGNOSTICS v_wallet_error = MESSAGE_TEXT;
        END;
    END IF;

    PERFORM public.record_audit_log(
        v_user_id,
        v_actor_role,
        'order.cancel',
        'orders',
        v_order.id,
        jsonb_build_object('status', v_order.status),
        jsonb_build_object('status', v_next_status, 'cancellation_reason', p_reason, 'wallet_refund_coins', v_wallet_refund_coins, 'wallet_refund_failed', v_wallet_refund_failed, 'wallet_refund_error', v_wallet_error),
        '{}'::jsonb
    );

    RETURN jsonb_build_object(
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'previous_status', v_order.status,
        'status', v_next_status,
        'wallet_refund_coins', v_wallet_refund_coins,
        'wallet_refund_failed', v_wallet_refund_failed
    );
END;
$function$;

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
      -- Row 17: isolate the coin return per order. One refused credit (no
      -- funded pot) previously aborted the whole sweep — and, since this runs
      -- as one transaction, rolled back every order already expired in it.
      BEGIN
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
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'wallet coin return failed for expired order %: %', v_order.id, SQLERRM;
      END;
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

CREATE OR REPLACE FUNCTION public.submit_delivery_feedback(
    p_order_id UUID,
    p_stars INTEGER,
    p_tags TEXT[] DEFAULT '{}',
    p_comment TEXT DEFAULT NULL,
    p_tip_paise INTEGER DEFAULT 0,
    p_store_thumbs_up BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_order public.orders;
    v_task public.delivery_tasks;
    v_rating_id UUID;
    v_coins_awarded INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'auth_required';
    END IF;
    IF p_stars IS NULL OR p_stars NOT BETWEEN 1 AND 5 THEN
        RAISE EXCEPTION 'invalid_stars';
    END IF;
    IF array_length(p_tags, 1) > 5 THEN
        RAISE EXCEPTION 'too_many_tags';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'order_not_found';
    END IF;
    IF v_order.customer_id <> auth.uid() THEN
        RAISE EXCEPTION 'not_your_order';
    END IF;
    IF v_order.status <> 'delivered' THEN
        RAISE EXCEPTION 'order_not_delivered';
    END IF;

    SELECT * INTO v_task FROM public.delivery_tasks WHERE order_id = p_order_id;

    -- Rating (one per order — UNIQUE(order_id) also enforces)
    IF EXISTS (SELECT 1 FROM public.rider_ratings WHERE order_id = p_order_id) THEN
        RAISE EXCEPTION 'already_rated';
    END IF;
    INSERT INTO public.rider_ratings (order_id, customer_id, rider_id, stars, tags, comment)
    VALUES (p_order_id, auth.uid(), v_task.rider_id, p_stars, p_tags, p_comment)
    RETURNING id INTO v_rating_id;

    -- Tip (optional; recorded for rider weekly settlement — honest, no fake pay)
    IF p_tip_paise > 0 THEN
        IF p_tip_paise NOT BETWEEN 1000 AND 200000 THEN
            RAISE EXCEPTION 'invalid_tip';
        END IF;
        INSERT INTO public.rider_tips (order_id, customer_id, rider_id, amount_paise, method)
        VALUES (p_order_id, auth.uid(), v_task.rider_id, p_tip_paise, 'cod_addon');
    END IF;

    -- Store thumbs (optional)
    IF p_store_thumbs_up IS NOT NULL THEN
        INSERT INTO public.store_ratings (order_id, customer_id, store_id, thumbs_up)
        VALUES (p_order_id, auth.uid(), v_order.store_id, p_store_thumbs_up)
        ON CONFLICT (order_id) DO NOTHING;
    END IF;

    -- +20 Z-Coins once per rated order (doc: Z-Coins reward on rating screen)
    IF NOT EXISTS (
        SELECT 1 FROM public.wallet_ledger
        WHERE user_id = auth.uid() AND reference_id = p_order_id AND reason LIKE '%rating%'
    ) THEN
        -- Row 17: the +20 reward is isolated so a refused coin credit (no
        -- funded pot) cannot roll back the rating/tip rows above.
        BEGIN
            PERFORM public.award_coins(auth.uid(), 20, 'Delivery rating reward', 'order', p_order_id);
            v_coins_awarded := 20;
        EXCEPTION WHEN OTHERS THEN
            v_coins_awarded := 0;
            RAISE WARNING 'rating coin award failed for order %: %', p_order_id, SQLERRM;
        END;
    END IF;

    RETURN jsonb_build_object(
        'rating_id', v_rating_id,
        'tip_recorded_paise', COALESCE(p_tip_paise, 0),
        'coins_awarded', v_coins_awarded,
        'tip_settlement', 'rider_weekly_payout'
    );
END
$fn$;
