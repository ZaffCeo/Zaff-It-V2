-- 215: enforce COD risk at checkout.
--
-- Row 16 of the 2026-12-22 scan: `compute_cod_risk` (084) had no caller, so the
-- active-COD cap (default 2) and admin COD restrictions never stopped a cash
-- order. This reissues `create_checkout_order` (139) unchanged except for one
-- gate after pricing: a COD attempt whose risk decision disallows cash raises
-- COD_NOT_ALLOWED before coupon counts, coin redemption, reservations or the
-- order row. Online payment is unaffected.

CREATE OR REPLACE FUNCTION public.create_checkout_order(
    p_cart_id uuid,
    p_delivery_address_id uuid,
    p_payment_method text,
    p_idempotency_key text,
    p_coupon_code text DEFAULT NULL::text,
    p_use_wallet boolean DEFAULT false,
    p_items jsonb DEFAULT NULL,
    p_quote_id uuid DEFAULT NULL,
    p_payload_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_existing_order public.orders%ROWTYPE;
    v_quote public.checkout_quotes%ROWTYPE;
    v_pricing JSONB;
    v_lines JSONB;
    v_line JSONB;
    v_item RECORD;
    v_subtotal_paise INTEGER;
    v_tax_paise INTEGER;
    v_delivery_fee_paise INTEGER;
    v_handling_fee_paise INTEGER;
    v_discount_paise INTEGER;
    v_wallet_coins INTEGER;
    v_wallet_discount_paise INTEGER;
    v_total_paise INTEGER;
    v_is_pro BOOLEAN;
    v_coupon TEXT;
    v_coupon_id UUID;
    v_quoted_total INTEGER;
    v_order_id UUID;
    v_order_number TEXT;
    v_initial_status TEXT;
    v_payment_id UUID;
    v_line_total INTEGER;
    v_line_tax INTEGER;
    v_cod_risk JSONB;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) < 8 THEN
        RAISE EXCEPTION 'Valid idempotency_key is required';
    END IF;

    IF p_payment_method NOT IN ('razorpay', 'cod') THEN
        RAISE EXCEPTION 'Invalid payment_method: %', p_payment_method;
    END IF;

    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE idempotency_key = p_idempotency_key;

    IF FOUND THEN
        IF v_existing_order.customer_id <> v_user_id THEN
            RAISE EXCEPTION 'Idempotency key conflict';
        END IF;

        /*
         * EXTAUDIT-7, moved inside the RPC.
         *
         * The Edge Function compares payload hashes before calling here, but the
         * RPC is also reachable directly over PostgREST — and a key reused with
         * a different basket would otherwise return somebody's old order as if
         * it were this one. The check belongs where the order is written.
         */
        IF p_payload_hash IS NOT NULL
           AND v_existing_order.payload_hash IS NOT NULL
           AND v_existing_order.payload_hash <> p_payload_hash THEN
            RAISE EXCEPTION 'Idempotency key conflict';
        END IF;

        RETURN jsonb_build_object(
            'idempotent_replay', true,
            'order_id', v_existing_order.id,
            'order_number', v_existing_order.order_number,
            'status', v_existing_order.status,
            'payment_state', v_existing_order.payment_state,
            'total_paise', v_existing_order.total_paise
        );
    END IF;

    -- Rebuild the cart from the request inside this transaction (AUDIT B1).
    PERFORM public.stage_cart_items_for_checkout(p_cart_id, p_items);

    v_pricing := public.compute_checkout_pricing(
        p_cart_id, p_delivery_address_id, p_payment_method, p_coupon_code, p_use_wallet
    );

    v_lines := v_pricing->'lines';
    v_subtotal_paise := (v_pricing->>'subtotal_paise')::INTEGER;
    v_tax_paise := (v_pricing->>'tax_paise')::INTEGER;
    v_delivery_fee_paise := (v_pricing->>'delivery_fee_paise')::INTEGER;
    v_handling_fee_paise := (v_pricing->>'handling_fee_paise')::INTEGER;
    v_discount_paise := (v_pricing->>'discount_paise')::INTEGER;
    v_wallet_coins := (v_pricing->>'wallet_coins')::INTEGER;
    v_wallet_discount_paise := (v_pricing->>'wallet_discount_paise')::INTEGER;
    v_total_paise := (v_pricing->>'total_paise')::INTEGER;
    v_is_pro := (v_pricing->>'is_pro')::BOOLEAN;
    v_coupon := v_pricing->>'coupon_code';
    v_coupon_id := (v_pricing->>'coupon_id')::UUID;

    /*
     * The quote gate.
     *
     * Ownership, single use, expiry and intent are hard refusals: those are not
     * "the price moved", they are "this quote is not for this order". A price
     * difference is different — the customer may well accept it, but only after
     * being shown the new number, which is the app's job, not this function's.
     */
    IF p_quote_id IS NOT NULL THEN
        SELECT * INTO v_quote
        FROM public.checkout_quotes
        WHERE id = p_quote_id
        FOR UPDATE;

        IF NOT FOUND OR v_quote.customer_id <> v_user_id THEN
            RAISE EXCEPTION 'Checkout quote not found';
        END IF;

        IF v_quote.consumed_at IS NOT NULL THEN
            RAISE EXCEPTION 'Checkout quote already used';
        END IF;

        IF v_quote.expires_at <= now() THEN
            RAISE EXCEPTION 'Checkout quote expired';
        END IF;

        IF v_quote.store_id <> (v_pricing->>'store_id')::UUID
           OR v_quote.address_id <> p_delivery_address_id
           OR v_quote.payment_method <> p_payment_method
           OR COALESCE(v_quote.coupon_code, '') <> COALESCE(v_coupon, '')
           OR v_quote.use_wallet <> COALESCE(p_use_wallet, FALSE)
        THEN
            RAISE EXCEPTION 'Checkout quote does not match this order';
        END IF;

        v_quoted_total := v_quote.total_paise;

        IF v_quote.lines_hash <> (v_pricing->>'lines_hash')
           OR v_quoted_total <> v_total_paise
        THEN
            -- The whole transaction rolls back: no order, no reservation, no
            -- promo counter, no coins. The app shows these two numbers and asks.
            RAISE EXCEPTION 'PRICE_CHANGED:%', jsonb_build_object(
                'quoted_total_paise', v_quoted_total,
                'new_total_paise', v_total_paise,
                'quoted_lines', v_quote.breakdown->'lines',
                'new_lines', v_lines,
                'breakdown', jsonb_build_object(
                    'subtotal_paise', v_subtotal_paise,
                    'tax_paise', v_tax_paise,
                    'discount_paise', v_discount_paise,
                    'coupon_code', v_coupon,
                    'wallet_coins', v_wallet_coins,
                    'wallet_discount_paise', v_wallet_discount_paise,
                    'delivery_fee_paise', v_delivery_fee_paise,
                    'handling_fee_paise', v_handling_fee_paise,
                    'total_paise', v_total_paise
                )
            )::TEXT;
        END IF;
    END IF;

    /*
     * COD exposure (084/148): compute_cod_risk existed but had no caller, so
     * neither the active-order cap nor an admin restriction stopped a cash
     * order. Enforce here — the only order writer — before any reservation,
     * coupon count or coin spend. Dry-run (persist=false): a refusal raises
     * and would roll back its own decision row; the decision is recomputed
     * identically on the next attempt.
     */
    IF p_payment_method = 'cod' THEN
        v_cod_risk := public.compute_cod_risk(v_user_id, NULL, v_total_paise, false);
        IF NOT COALESCE((v_cod_risk->>'cash_allowed')::boolean, false) THEN
            RAISE EXCEPTION 'COD_NOT_ALLOWED: Cash on delivery is unavailable for this account right now (decision: %). Please pay online.',
                v_cod_risk->>'decision'
                USING ERRCODE = 'check_violation',
                      HINT = 'Pay online, or wait for an active cash order to finish. Support can review the restriction.';
        END IF;
    END IF;

    /* Runs AFTER the quote gate (moved 2026-12-22): an expired, spent or
       mismatched quote must surface ITS error — the app renders those
       distinctly — not COD_NOT_ALLOWED. Both are refusals; order decides
       which truth the customer sees. The gate is side-effect free
       (persist=false), so nothing is lost by checking it second. */
    -- Coupon usage is counted only once the order is going to exist.
    IF v_coupon_id IS NOT NULL THEN
        UPDATE public.promotions
        SET used_count = used_count + 1
        WHERE id = v_coupon_id;
    END IF;

    v_initial_status := CASE
        WHEN p_payment_method = 'cod' THEN 'placed'
        ELSE 'payment_pending'
    END;

    v_order_number := 'ZAF-' || to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 6));

    IF v_wallet_coins > 0 THEN
        v_wallet_coins := public.wallet_redeem(
            v_user_id,
            v_wallet_coins,
            'Order ' || v_order_number || ' wallet payment',
            NULL,
            NULL
        );
        v_wallet_discount_paise := v_wallet_coins * 10;
        v_total_paise := GREATEST(
            0,
            v_subtotal_paise + v_delivery_fee_paise + v_handling_fee_paise
            - v_discount_paise - v_wallet_discount_paise
        );

        /*
         * The coin balance can move between pricing and redemption (another
         * device, another order). `wallet_redeem` may return fewer coins than
         * quoted, which raises the payable amount — silently, before this check
         * existed. Raising here rolls the redemption back with everything else.
         */
        IF p_quote_id IS NOT NULL AND v_total_paise <> v_quoted_total THEN
            RAISE EXCEPTION 'PRICE_CHANGED:%', jsonb_build_object(
                'quoted_total_paise', v_quoted_total,
                'new_total_paise', v_total_paise,
                'reason', 'wallet_balance_changed',
                'breakdown', jsonb_build_object(
                    'subtotal_paise', v_subtotal_paise,
                    'tax_paise', v_tax_paise,
                    'discount_paise', v_discount_paise,
                    'coupon_code', v_coupon,
                    'wallet_coins', v_wallet_coins,
                    'wallet_discount_paise', v_wallet_discount_paise,
                    'delivery_fee_paise', v_delivery_fee_paise,
                    'handling_fee_paise', v_handling_fee_paise,
                    'total_paise', v_total_paise
                )
            )::TEXT;
        END IF;
    END IF;

    INSERT INTO public.orders (
        order_number,
        customer_id,
        store_id,
        service_zone_id,
        delivery_address_id,
        delivery_address_snapshot,
        fulfillment_type,
        status,
        payment_method,
        subtotal_paise,
        tax_paise,
        delivery_fee_paise,
        handling_fee_paise,
        discount_paise,
        wallet_coins_used,
        wallet_discount_paise,
        total_paise,
        coupon_code,
        idempotency_key,
        payload_hash,
        placed_at
    )
    VALUES (
        v_order_number,
        v_user_id,
        (v_pricing->>'store_id')::UUID,
        (v_pricing->>'zone_id')::UUID,
        p_delivery_address_id,
        v_pricing->'address_snapshot',
        v_pricing->>'fulfillment_type',
        v_initial_status,
        p_payment_method,
        v_subtotal_paise,
        v_tax_paise,
        v_delivery_fee_paise,
        v_handling_fee_paise,
        v_discount_paise,
        v_wallet_coins,
        v_wallet_discount_paise,
        v_total_paise,
        v_coupon,
        p_idempotency_key,
        p_payload_hash,
        CASE WHEN p_payment_method = 'cod' THEN now() ELSE NULL END
    )
    RETURNING id INTO v_order_id;

    IF v_wallet_coins > 0 THEN
        UPDATE public.wallet_ledger
        SET reference_type = 'order', reference_id = v_order_id
        WHERE user_id = v_user_id
          AND source_type = 'redeem'
          AND reason = 'Order ' || v_order_number || ' wallet payment'
          AND reference_id IS NULL;
    END IF;

    /*
     * Lines come from the priced snapshot — the same numbers the quote showed —
     * not from a second read of `cart_items` / `store_products`. A price edit
     * between pricing and insert cannot make the invoice disagree with the bill.
     */
    FOR v_line IN SELECT * FROM jsonb_array_elements(v_lines)
    LOOP
        v_line_total := (v_line->>'line_total_paise')::INTEGER;
        v_line_tax := (v_line->>'tax_paise')::INTEGER;

        INSERT INTO public.order_items (
            order_id,
            store_product_id,
            product_id,
            product_name_snapshot,
            unit_label_snapshot,
            sku_snapshot,
            qty,
            mrp_paise,
            unit_price_paise,
            gst_bps,
            tax_paise,
            line_total_paise
        )
        VALUES (
            v_order_id,
            (v_line->>'store_product_id')::UUID,
            (v_line->>'product_id')::UUID,
            v_line->>'product_name',
            v_line->>'unit_label',
            v_line->>'sku',
            (v_line->>'qty')::INTEGER,
            (v_line->>'mrp_paise')::INTEGER,
            (v_line->>'unit_price_paise')::INTEGER,
            (v_line->>'gst_bps')::INTEGER,
            v_line_tax,
            v_line_total
        );

        PERFORM public.reserve_inventory(
            (v_line->>'store_product_id')::UUID,
            (v_line->>'qty')::INTEGER,
            v_order_id,
            'checkout_reservation'
        );
    END LOOP;

    INSERT INTO public.payments (
        order_id,
        customer_id,
        idempotency_key,
        provider,
        amount_paise,
        currency,
        status
    )
    VALUES (
        v_order_id,
        v_user_id,
        p_idempotency_key,
        p_payment_method,
        v_total_paise,
        'INR',
        'created'
    )
    RETURNING id INTO v_payment_id;

    UPDATE public.carts
    SET status = 'converted'
    WHERE id = p_cart_id;

    IF p_quote_id IS NOT NULL THEN
        UPDATE public.checkout_quotes
        SET consumed_at = now(), order_id = v_order_id
        WHERE id = p_quote_id;
    END IF;

    PERFORM public.record_audit_log(
        v_user_id,
        'customer',
        'order.create',
        'orders',
        v_order_id,
        NULL,
        jsonb_build_object(
            'order_number', v_order_number,
            'status', v_initial_status,
            'total_paise', v_total_paise,
            'payment_method', p_payment_method,
            'wallet_coins_used', v_wallet_coins,
            'is_pro', v_is_pro,
            'quote_id', p_quote_id
        ),
        jsonb_build_object('idempotency_key', p_idempotency_key, 'payment_id', v_payment_id)
    );

    RETURN jsonb_build_object(
        'idempotent_replay', false,
        'order_id', v_order_id,
        'order_number', v_order_number,
        'payment_id', v_payment_id,
        'status', v_initial_status,
        'payment_state', 'unpaid',
        'subtotal_paise', v_subtotal_paise,
        'tax_paise', v_tax_paise,
        'delivery_fee_paise', v_delivery_fee_paise,
        'handling_fee_paise', v_handling_fee_paise,
        'discount_paise', v_discount_paise,
        'wallet_coins_used', v_wallet_coins,
        'wallet_discount_paise', v_wallet_discount_paise,
        'is_pro', v_is_pro,
        'total_paise', v_total_paise,
        'quote_id', p_quote_id
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_checkout_order(UUID, UUID, TEXT, TEXT, TEXT, BOOLEAN, JSONB, UUID, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_checkout_order(UUID, UUID, TEXT, TEXT, TEXT, BOOLEAN, JSONB, UUID, TEXT) TO authenticated, service_role;
