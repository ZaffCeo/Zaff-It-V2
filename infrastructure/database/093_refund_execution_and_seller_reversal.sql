-- ════════════════════════════════════════════════════════════════════════════
-- 090 — refund executor + seller refund_debit (audit H-1, H-7)
-- ════════════════════════════════════════════════════════════════════════════
--
-- FINDING H-1 — a prepaid cancellation enters `refund_pending` and stops.
--
--   `cancel_order_and_release_stock` (025) sets `payments.status='refund_pending'`
--   and `orders.status='refund_pending'` for a captured Razorpay payment. Nothing
--   afterwards calls Razorpay, and no `refunds` row is written, so:
--     * the customer has paid and has no money back;
--     * there is no record of the obligation, only a status;
--     * `orders.status='refunded'` is reachable only through the return flow,
--       which needs a DELIVERED order. A cancelled order can never get there.
--
-- FINDING H-7 — a refund pays the customer and still pays the seller.
--
--   `settlement_ledger.entry_type` allows `refund_debit` (001:335) and NO
--   function ever writes that value. So the seller keeps the `order_credit`
--   row after a refund, and `build_seller_settlements` (031) pays it out.
--
-- WHAT THIS FILE ADDS
--
--   1. `claim_order_refund(order_id)` — one idempotent `refunds` row per order,
--      keyed `ord_<order_id>` on the existing UNIQUE column. Called by the
--      cancellation itself and by the refund Edge Function.
--   2. `complete_refund(refund_id, razorpay_refund_id)` — ONE transaction that
--      moves refunds, payments, orders and return_requests to their final state
--      and writes the seller reversal. The webhook calls this instead of four
--      separate PostgREST writes.
--   3. `record_seller_refund_debit(...)` — the missing `refund_debit` row. Keyed
--      by order, so a webhook replay cannot debit twice.
--   4. `build_seller_settlements` — nets pending `refund_debit` rows against
--      pending `order_credit` rows, and creates NO batch when the net is <= 0.
--      (seller_settlements has CHECK net_paise > 0, so this is also the only
--      shape that can insert.)
--
-- WHY THE CLAIM COMES BEFORE THE NETWORK CALL
--
--   Razorpay refunds are not idempotent: two calls pay the customer twice. The
--   row is committed before the HTTP request, so a crash leaves a visible
--   `pending` claim instead of a payment with no record. `unique(idempotency_key)`
--   is the lock; `X-Razorpay-Idempotency-Key` in the Edge Function is the second.
--
-- MONEY SHAPE OF A REVERSAL
--
--   `refund_debit` reverses the seller's NET, not their gross:
--     gross_amount_paise = -order_credit.net_amount_paise
--     commission_paise   = 0   (CHECK >= 0; the platform fee is not re-charged)
--     net_amount_paise   = -order_credit.net_amount_paise
--   so gross - commission = net still holds, which is the invariant
--   `reconcile_settlements` checks.
--
-- ROLLBACK
--
--   DROP FUNCTION public.claim_order_refund(uuid);
--   DROP FUNCTION public.complete_refund(uuid, text);
--   DROP FUNCTION public.record_seller_refund_debit(uuid, integer, integer);
--   then re-run 031 (build_seller_settlements + my_seller_settlements) and 052
--   (complete_manual_refund) to restore their previous bodies.
--
-- SAFETY: no column or constraint is changed. New functions are service_role
-- only. `build_seller_settlements` and `my_seller_settlements` are replaced,
-- so their grants are re-applied after the last CREATE (a replace resets the
-- ACL — see 075).
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Claim the refund for a cancelled prepaid order ──────────────────────
CREATE OR REPLACE FUNCTION public.claim_order_refund(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_order   public.orders%ROWTYPE;
    v_payment public.payments%ROWTYPE;
    v_ref     public.refunds%ROWTYPE;
    v_key     text := 'ord_' || p_order_id::text;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    -- Already claimed (by the cancellation, or by an earlier call): return it.
    SELECT * INTO v_ref FROM public.refunds WHERE idempotency_key = v_key;
    IF FOUND THEN
        SELECT * INTO v_payment FROM public.payments WHERE id = v_ref.payment_id;
        RETURN jsonb_build_object(
            'ok', true, 'deduplicated', true,
            'refund_id', v_ref.id, 'order_id', p_order_id,
            'payment_id', v_ref.payment_id,
            'amount_paise', v_ref.amount_paise, 'status', v_ref.status,
            'razorpay_payment_id', v_payment.razorpay_payment_id);
    END IF;

    IF v_order.status <> 'refund_pending' THEN
        RAISE EXCEPTION 'Order % is %, not refund_pending — nothing to refund',
            v_order.order_number, v_order.status;
    END IF;

    SELECT * INTO v_payment FROM public.payments
     WHERE order_id = p_order_id
       AND provider = 'razorpay'
       AND status IN ('captured', 'refund_pending')
     ORDER BY created_at DESC
     LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order % has no captured razorpay payment to refund', v_order.order_number;
    END IF;
    IF v_payment.razorpay_payment_id IS NULL THEN
        RAISE EXCEPTION 'Payment % has no Razorpay payment id — refund not possible', v_payment.id;
    END IF;

    INSERT INTO public.refunds (
        payment_id, order_id, amount_paise, reason, status, idempotency_key
    ) VALUES (
        v_payment.id, p_order_id, v_payment.amount_paise,
        'Order ' || v_order.order_number || ' cancelled — refund', 'pending', v_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING * INTO v_ref;

    IF v_ref.id IS NULL THEN
        -- Lost the insert race: another session holds the claim.
        SELECT * INTO v_ref FROM public.refunds WHERE idempotency_key = v_key;
        RETURN jsonb_build_object(
            'ok', true, 'deduplicated', true,
            'refund_id', v_ref.id, 'order_id', p_order_id,
            'payment_id', v_ref.payment_id,
            'amount_paise', v_ref.amount_paise, 'status', v_ref.status,
            'razorpay_payment_id', v_payment.razorpay_payment_id);
    END IF;

    PERFORM public.record_audit_log(
        NULL, 'system', 'refund_claimed', 'refunds', v_ref.id,
        NULL,
        jsonb_build_object('order_id', p_order_id, 'payment_id', v_payment.id,
                           'amount_paise', v_ref.amount_paise));

    RETURN jsonb_build_object(
        'ok', true, 'deduplicated', false,
        'refund_id', v_ref.id, 'order_id', p_order_id,
        'payment_id', v_payment.id,
        'amount_paise', v_ref.amount_paise, 'status', v_ref.status,
        'razorpay_payment_id', v_payment.razorpay_payment_id);
END;
$function$;

-- ─── 2. The seller reversal row (idempotent per order) ──────────────────────
CREATE OR REPLACE FUNCTION public.record_seller_refund_debit(
    p_order_id       uuid,
    p_refund_paise   integer,
    p_reversible_paise integer DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_credit   public.settlement_ledger%ROWTYPE;
    v_existing uuid;
    v_gross    integer;
    v_net      integer;
    v_id       uuid;
BEGIN
    -- The seller is debited only for money they were credited. A cancelled
    -- order was never delivered, so it has no order_credit and no debit.
    SELECT * INTO v_credit FROM public.settlement_ledger
     WHERE order_id = p_order_id AND entry_type = 'order_credit'
     ORDER BY created_at, id
     LIMIT 1;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- One reversal per order. The return flow already blocks a second refund
    -- (052); this guards the webhook replay path, which has no such gate.
    SELECT id INTO v_existing FROM public.settlement_ledger
     WHERE order_id = p_order_id AND entry_type = 'refund_debit'
     LIMIT 1;
    IF v_existing IS NOT NULL THEN
        RETURN v_existing;
    END IF;

    IF p_reversible_paise IS NULL OR p_reversible_paise <= 0
       OR p_refund_paise >= p_reversible_paise THEN
        v_gross := -v_credit.net_amount_paise;
        v_net   := -v_credit.net_amount_paise;
    ELSE
        v_gross := -round(v_credit.net_amount_paise::numeric * p_refund_paise / p_reversible_paise)::integer;
        v_net   := v_gross;
    END IF;

    IF v_net = 0 THEN
        RETURN NULL;   -- a reversal below one paisa is not a debt
    END IF;

    INSERT INTO public.settlement_ledger (
        merchant_id, store_id, order_id, entry_type,
        gross_amount_paise, commission_paise, net_amount_paise, status
    ) VALUES (
        v_credit.merchant_id, v_credit.store_id, p_order_id, 'refund_debit',
        v_gross, 0, v_net, 'pending'
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

-- ─── 3. One atomic completion, called by the webhook and the Edge Function ──
CREATE OR REPLACE FUNCTION public.complete_refund(
    p_refund_id            uuid,
    p_razorpay_refund_id   text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_ref       public.refunds%ROWTYPE;
    v_payment   public.payments%ROWTYPE;
    v_return_id uuid;
    v_debit     uuid;
    v_dedup     boolean := false;
BEGIN
    SELECT * INTO v_ref FROM public.refunds WHERE id = p_refund_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Refund % not found', p_refund_id;
    END IF;

    SELECT * INTO v_payment FROM public.payments WHERE id = v_ref.payment_id;

    IF v_ref.status = 'processed' THEN
        -- Replay. The two writes below are idempotent, and running them again
        -- is the repair path for a delivery that detoured before the debit.
        v_dedup := true;
    ELSE
        UPDATE public.refunds
           SET status = 'processed',
               processed_at = COALESCE(processed_at, now()),
               razorpay_refund_id = COALESCE(razorpay_refund_id,
                                             NULLIF(btrim(p_razorpay_refund_id), '')),
               updated_at = now()
         WHERE id = v_ref.id;

        UPDATE public.payments
           SET status = 'refunded', updated_at = now()
         WHERE id = v_ref.payment_id
           AND status IN ('captured', 'refund_pending', 'authorized');

        UPDATE public.orders
           SET status = 'refunded', updated_at = now()
         WHERE id = v_ref.order_id
           AND status <> 'refunded';

        -- Return flow: 'ret_<return_id>' claims close their return request.
        IF v_ref.idempotency_key ~ '^ret_[0-9a-fA-F-]{36}$' THEN
            v_return_id := substring(v_ref.idempotency_key from 5)::uuid;
            UPDATE public.return_requests
               SET status = 'completed', updated_at = now()
             WHERE id = v_return_id
               AND status IN ('approved', 'refund_initiated');
        END IF;

        PERFORM public.record_audit_log(
            NULL, 'system', 'refund_completed', 'refunds', v_ref.id,
            jsonb_build_object('status', v_ref.status),
            jsonb_build_object('order_id', v_ref.order_id,
                               'amount_paise', v_ref.amount_paise,
                               'razorpay_refund_id',
                               COALESCE(v_ref.razorpay_refund_id, p_razorpay_refund_id)));
    END IF;

    v_debit := public.record_seller_refund_debit(
        v_ref.order_id, v_ref.amount_paise, v_payment.amount_paise);

    RETURN jsonb_build_object(
        'ok', true, 'deduplicated', v_dedup,
        'refund_id', v_ref.id, 'order_id', v_ref.order_id,
        'order_status', 'refunded', 'seller_debit_id', v_debit);
END;
$function$;

-- ─── 4. COD returns: the same seller reversal as the prepaid path ───────────
-- `complete_manual_refund` credits wallet coins for a COD return. The seller
-- owes that money too, so the debit is written here as well. Body is 052's,
-- with one added PERFORM at the end.
CREATE OR REPLACE FUNCTION public.complete_manual_refund(
    p_return_id uuid, p_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_user     uuid := auth.uid();
    v_row      public.return_requests%ROWTYPE;
    v_order    public.orders%ROWTYPE;
    v_coins    integer;
    v_credited integer;
    v_debit    uuid;
BEGIN
    IF v_user IS NULL OR NOT is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

    SELECT * INTO v_row FROM public.return_requests WHERE id = p_return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found'; END IF;
    IF v_row.status <> 'approved' THEN RAISE EXCEPTION 'Return approved hona chahiye (abhi: %)', v_row.status; END IF;
    IF v_row.refund_mode <> 'manual' THEN RAISE EXCEPTION 'Ye return manual mode ka nahi hai (%)', v_row.refund_mode; END IF;

    -- Per-order serialization: two completions for one order cannot interleave.
    SELECT * INTO v_order FROM public.orders WHERE id = v_row.order_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

    -- Duplicate full-refund guard, same transaction as the credit.
    IF EXISTS (SELECT 1 FROM public.return_requests
               WHERE order_id = v_row.order_id AND status = 'completed' AND id <> p_return_id) THEN
        RAISE EXCEPTION 'Is order ka full refund pehle ho chuka hai — duplicate block';
    END IF;

    v_coins := GREATEST(1, FLOOR(COALESCE(v_row.refund_amount_paise, 0) / 10.0))::integer;

    v_credited := public.wallet_credit(
        p_user_id => v_order.customer_id,
        p_coins => v_coins,
        p_source_type => 'refund',
        p_reason => 'COD return refund ' || v_order.order_number,
        p_expiry_days => NULL,
        p_reference_type => 'return_request',
        p_reference_id => p_return_id,
        p_clamp_to_cap => false);
    IF v_credited <= 0 THEN
        RAISE EXCEPTION 'Wallet credit 0 hua (cap?) — return complete nahi kiya';
    END IF;

    v_debit := public.record_seller_refund_debit(
        v_order.id, COALESCE(v_row.refund_amount_paise, 0), v_order.total_paise);

    UPDATE public.return_requests
    SET status = 'completed',
        decision_note = concat_ws(' | ', decision_note,
            'wallet+' || v_credited || ' coins' ||
            CASE WHEN nullif(trim(coalesce(p_note, '')), '') IS NOT NULL
                 THEN ' — ' || trim(p_note) ELSE '' END),
        updated_at = now()
    WHERE id = p_return_id;

    PERFORM public.record_audit_log(v_user, 'admin', 'manual_refund_completed',
        'return_requests', p_return_id,
        jsonb_build_object('old_status', v_row.status),
        jsonb_build_object('coins', v_credited, 'order', v_order.order_number,
                           'seller_debit_id', v_debit));

    RETURN jsonb_build_object('ok', true, 'return_id', p_return_id, 'status', 'completed',
        'coins_credited', v_credited, 'customer_id', v_order.customer_id,
        'seller_debit_id', v_debit);
END;
$function$;

-- ─── 5. Batch builder nets the reversals ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.build_seller_settlements()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_batches    INT := 0;
    v_row        RECORD;
    v_settlement UUID;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    FOR v_row IN
        SELECT store_id, merchant_id,
               count(*) FILTER (WHERE entry_type = 'order_credit') AS order_count,
               sum(gross_amount_paise) AS gross,
               sum(commission_paise)   AS commission,
               sum(net_amount_paise)   AS net,
               min(created_at) AS period_start,
               max(created_at) AS period_end
        FROM public.settlement_ledger
        WHERE entry_type IN ('order_credit', 'refund_debit')
          AND status = 'pending'
          AND settlement_id IS NULL
        GROUP BY store_id, merchant_id
        HAVING count(*) FILTER (WHERE entry_type = 'order_credit') > 0
    LOOP
        -- A refund can wipe out a day's earnings. When the net is zero or the
        -- store owes the platform, pay nothing: the rows stay pending and the
        -- next credit nets them. seller_settlements also checks net_paise > 0.
        IF v_row.net <= 0 OR v_row.gross <= 0 THEN
            RAISE NOTICE '090: store % nets to % paise — no batch this run', v_row.store_id, v_row.net;
            CONTINUE;
        END IF;

        INSERT INTO public.seller_settlements (
            store_id, merchant_id, order_count, gross_paise, commission_paise,
            net_paise, period_start, period_end, status
        ) VALUES (
            v_row.store_id, v_row.merchant_id, v_row.order_count, v_row.gross,
            v_row.commission, v_row.net, v_row.period_start, v_row.period_end, 'pending'
        )
        RETURNING id INTO v_settlement;

        UPDATE public.settlement_ledger
        SET settlement_id = v_settlement
        WHERE entry_type IN ('order_credit', 'refund_debit')
          AND status = 'pending'
          AND settlement_id IS NULL
          AND store_id = v_row.store_id;

        v_batches := v_batches + 1;
    END LOOP;

    RETURN jsonb_build_object('ok', true, 'batches_created', v_batches);
END;
$function$;

-- Merchant summary: a pending refund debit is money the store does not have, so
-- both the totals and the recent list must show it.
CREATE OR REPLACE FUNCTION public.my_seller_settlements()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user UUID := auth.uid();
    v_pending_unbatched INTEGER;
    v_pending_batched   INTEGER;
    v_settled_total     INTEGER;
    v_fee               INTEGER;
    v_batches           JSONB;
    v_recent            JSONB;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT seller_fee_paise INTO v_fee FROM public.ops_seller_fee_config WHERE singleton = true;

    SELECT COALESCE(sum(sl.net_amount_paise), 0) INTO v_pending_unbatched
    FROM public.settlement_ledger sl
    JOIN public.merchants m ON m.id = sl.merchant_id
    WHERE m.owner_user_id = v_user
      AND sl.entry_type IN ('order_credit', 'refund_debit')
      AND sl.status = 'pending' AND sl.settlement_id IS NULL;

    SELECT COALESCE(sum(ss.net_paise), 0) INTO v_pending_batched
    FROM public.seller_settlements ss
    JOIN public.merchants m ON m.id = ss.merchant_id
    WHERE m.owner_user_id = v_user AND ss.status = 'pending';

    SELECT COALESCE(sum(ss.net_paise), 0) INTO v_settled_total
    FROM public.seller_settlements ss
    JOIN public.merchants m ON m.id = ss.merchant_id
    WHERE m.owner_user_id = v_user AND ss.status = 'settled';

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', ss.id, 'store_id', ss.store_id, 'order_count', ss.order_count,
        'gross_paise', ss.gross_paise, 'commission_paise', ss.commission_paise,
        'net_paise', ss.net_paise, 'status', ss.status, 'utr', ss.utr,
        'period_start', ss.period_start, 'period_end', ss.period_end,
        'settled_at', ss.settled_at, 'created_at', ss.created_at
    ) ORDER BY ss.created_at DESC), '[]'::JSONB)
    INTO v_batches
    FROM public.seller_settlements ss
    JOIN public.merchants m ON m.id = ss.merchant_id
    WHERE m.owner_user_id = v_user;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', sl.id, 'order_id', sl.order_id, 'entry_type', sl.entry_type,
        'gross_paise', sl.gross_amount_paise, 'commission_paise', sl.commission_paise,
        'net_paise', sl.net_amount_paise, 'status', sl.status,
        'payout_reference', sl.payout_reference, 'created_at', sl.created_at
    ) ORDER BY sl.created_at DESC), '[]'::JSONB)
    INTO v_recent
    FROM public.settlement_ledger sl
    JOIN public.merchants m ON m.id = sl.merchant_id
    WHERE m.owner_user_id = v_user
      AND sl.entry_type IN ('order_credit', 'refund_debit');

    RETURN jsonb_build_object(
        'fee_paise', v_fee,
        'pending_unbatched_paise', v_pending_unbatched,
        'pending_batched_paise', v_pending_batched,
        'settled_total_paise', v_settled_total,
        'settlements', v_batches,
        'recent_earnings', v_recent
    );
END;
$function$;

-- ─── 6. Cancellation claims the refund in the same transaction ──────────────
-- Body is 025's, plus the claim after the order flips to refund_pending. The
-- claim is what makes the obligation visible; without it the status alone is
-- the only trace of money the platform owes.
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

    -- W6 R6: wallet coins return with 180-day expiry (clamped to Rs10k cap)
    IF v_order.wallet_coins_used > 0 THEN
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
    END IF;

    PERFORM public.record_audit_log(
        v_user_id,
        v_actor_role,
        'order.cancel',
        'orders',
        v_order.id,
        jsonb_build_object('status', v_order.status),
        jsonb_build_object('status', v_next_status, 'cancellation_reason', p_reason, 'wallet_refund_coins', v_wallet_refund_coins),
        '{}'::jsonb
    );

    RETURN jsonb_build_object(
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'previous_status', v_order.status,
        'status', v_next_status,
        'wallet_refund_coins', v_wallet_refund_coins
    );
END;
$function$;

-- ─── 7. Grants — after the last CREATE, because a replace resets the ACL ────
REVOKE ALL ON FUNCTION public.claim_order_refund(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_order_refund(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.complete_refund(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_refund(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.record_seller_refund_debit(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_seller_refund_debit(uuid, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.build_seller_settlements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_seller_settlements() TO service_role;

-- Cancellation is a user action and keeps its grant (025). Every grant below is
-- paired with a revoke from PUBLIC: the CREATE OR REPLACE statements above
-- restored the default grants, and those include anon.
REVOKE ALL ON FUNCTION public.cancel_order_and_release_stock(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_release_stock(uuid, text) TO authenticated;

-- COD manual refund stays admin-callable (050/052).
REVOKE ALL ON FUNCTION public.complete_manual_refund(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_manual_refund(uuid, text) TO authenticated;

-- The merchant khata screen reads this summary.
REVOKE ALL ON FUNCTION public.my_seller_settlements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_seller_settlements() TO authenticated;

COMMIT;

-- Verify (expect 0 rows): a customer must not reach the money functions.
--   SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public'
--     AND p.proname IN ('claim_order_refund','complete_refund','record_seller_refund_debit')
--     AND (has_function_privilege('anon', p.oid, 'EXECUTE')
--       OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
