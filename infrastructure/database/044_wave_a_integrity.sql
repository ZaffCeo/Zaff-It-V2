-- ============================================================================
-- 044 · Wave A integrity fixes (CodeRabbit full-repo audit 2026-11-28)
-- B7 wallet entry_type CHECK widened · H11 one coin-reward per order
-- H10 one open payment order per campaign/user-plan · B1 cart snapshot RPC
-- H12 COD deposit advisory lock · H15 approval row lock
-- ROLLBACK: see docs/CODERABBIT_AUDIT_REPORT_2026-11-28.md wave A plan
-- ============================================================================

-- 1) B7: wallet_credit inserts entry_type = p_source_type which includes
--    'refund'/'bonus'/'topup', but the 009 CHECK only allowed earn/redeem/
--    adjust/expire — cancellation refunds would fail at the DB level.
ALTER TABLE public.wallet_ledger
    DROP CONSTRAINT IF EXISTS wallet_ledger_entry_type_check;
ALTER TABLE public.wallet_ledger
    ADD CONSTRAINT wallet_ledger_entry_type_check
    CHECK (entry_type IN ('earn', 'redeem', 'adjust', 'expire', 'refund', 'bonus', 'topup'));

-- 2) H11: exactly one delivery coin-reward per order (double-delivery race
--    in order-lifecycle awarded coins twice).
-- H11 data fix: one historical double-award exists on prod (order
-- f70e1531…, QA double-submit). Keep the earliest entry's reference and
-- detach the later duplicate (granted coins stay in balance; ledger trail
-- records the detach). Then the unique index can be created safely.
UPDATE public.wallet_ledger wl
SET reference_id = NULL,
    reason = wl.reason || ' [044 dedup: duplicate delivery reward, reference detached]'
WHERE reference_type = 'order'
  AND source_type = 'earn'
  AND reference_id IS NOT NULL
  AND created_at > (
      SELECT min(w2.created_at) FROM public.wallet_ledger w2
      WHERE w2.reference_type = 'order' AND w2.source_type = 'earn'
        AND w2.reference_id = wl.reference_id
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_order_reward
    ON public.wallet_ledger (reference_id)
    WHERE reference_type = 'order' AND source_type = 'earn';

-- 3) H10 backstop: at most ONE open payment order per campaign / user+plan,
--    so concurrent checkouts can never create two payable orders.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ad_tx_open_campaign
    ON public.ad_transactions (campaign_id)
    WHERE status = 'created';

CREATE UNIQUE INDEX IF NOT EXISTS uq_pro_pending_user_plan
    ON public.pro_memberships (user_id, plan)
    WHERE status = 'pending';

-- 4) B1: create_checkout_order with in-transaction cart snapshot
CREATE OR REPLACE FUNCTION public.create_checkout_order(
    p_cart_id uuid,
    p_delivery_address_id uuid,
    p_payment_method text,
    p_idempotency_key text,
    p_coupon_code text DEFAULT NULL::text,
    p_use_wallet boolean DEFAULT false,
    p_items jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_existing_order public.orders%ROWTYPE;
    v_cart public.carts%ROWTYPE;
    v_store public.stores%ROWTYPE;
    v_zone public.service_zones%ROWTYPE;
    v_addr public.addresses%ROWTYPE;
    v_promo public.promotions%ROWTYPE;
    v_item RECORD;
    v_subtotal_paise INTEGER := 0;
    v_tax_paise INTEGER := 0;
    v_delivery_fee_paise INTEGER := 0;
    v_handling_fee_paise INTEGER := 0;
    v_distance_m NUMERIC;
    v_discount_paise INTEGER := 0;
    v_wallet_coins INTEGER := 0;
    v_wallet_discount_paise INTEGER := 0;
    v_spendable INTEGER := 0;
    v_payable_products INTEGER := 0;
    v_is_pro BOOLEAN := false;
    v_total_paise INTEGER := 0;
    v_line_total INTEGER;
    v_line_tax INTEGER;
    v_item_count INTEGER := 0;
    v_order_id UUID;
    v_order_number TEXT;
    v_initial_status TEXT;
    v_payment_id UUID;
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

    SELECT *
    INTO v_existing_order
    FROM public.orders
    WHERE idempotency_key = p_idempotency_key;

    IF FOUND THEN
        IF v_existing_order.customer_id <> v_user_id THEN
            RAISE EXCEPTION 'Idempotency key conflict';
        END IF;

        RETURN jsonb_build_object(
            'idempotent_replay', true,
            'order_id', v_existing_order.id,
            'order_number', v_existing_order.order_number,
            'status', v_existing_order.status,
            'total_paise', v_existing_order.total_paise
        );
    END IF;

    SELECT *
    INTO v_cart
    FROM public.carts
    WHERE id = p_cart_id
      AND user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND OR v_cart.status <> 'active' THEN
        RAISE EXCEPTION 'Active cart not found';
    END IF;

    -- AUDIT B1 fix (044): lock the cart's item rows and, when the caller passes
    -- an immutable snapshot (p_items), rebuild the items INSIDE this same
    -- transaction so pricing and reservation can never see different contents.
    PERFORM 1 FROM public.cart_items WHERE cart_id = v_cart.id FOR UPDATE;

    IF p_items IS NOT NULL THEN
        DELETE FROM public.cart_items WHERE cart_id = v_cart.id;
        INSERT INTO public.cart_items (cart_id, store_product_id, qty)
        SELECT v_cart.id, sp.id, (elem->>'quantity')::int
        FROM jsonb_array_elements(p_items) AS elem
        JOIN public.store_products sp
          ON sp.product_id = (elem->>'product_id')::uuid
         AND sp.store_id = v_cart.store_id
        WHERE (elem->>'quantity')::int > 0;
        IF (SELECT count(*) FROM public.cart_items WHERE cart_id = v_cart.id)
           <> (SELECT count(*) FROM jsonb_array_elements(p_items)) THEN
            RAISE EXCEPTION 'One or more items are not available at this store';
        END IF;
    END IF;

    SELECT *
    INTO v_addr
    FROM public.addresses
    WHERE id = p_delivery_address_id
      AND user_id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery address not found';
    END IF;

    SELECT * INTO v_store FROM public.stores WHERE id = v_cart.store_id;
    IF NOT FOUND OR NOT v_store.is_active OR NOT v_store.is_open THEN
        RAISE EXCEPTION 'Store is currently unavailable or closed';
    END IF;

    SELECT * INTO v_zone FROM public.service_zones WHERE id = v_store.service_zone_id;
    IF NOT FOUND OR NOT v_zone.is_active THEN
        RAISE EXCEPTION 'Service zone is inactive';
    END IF;

    -- P2: active customer Pro = free delivery + free handling
    SELECT EXISTS (
        SELECT 1 FROM public.pro_memberships
        WHERE user_id = v_user_id
          AND plan = 'customer'
          AND status = 'active'
          AND expires_at > now()
    ) INTO v_is_pro;

    FOR v_item IN
        SELECT
            ci.id AS cart_item_id,
            ci.qty,
            sp.id AS store_product_id,
            sp.mrp_paise,
            sp.selling_price_paise,
            sp.max_qty_per_order,
            sp.is_available,
            p.id AS product_id,
            p.name AS product_name,
            p.unit_label,
            p.gst_bps,
            p.is_active AS product_active,
            inv.id AS inventory_id,
            inv.on_hand_qty,
            inv.reserved_qty,
            inv.available_to_sell
        FROM public.cart_items ci
        JOIN public.store_products sp ON sp.id = ci.store_product_id
        JOIN public.products p ON p.id = sp.product_id
        JOIN public.inventory inv ON inv.store_product_id = sp.id
        WHERE ci.cart_id = v_cart.id
        ORDER BY ci.store_product_id
        FOR UPDATE OF sp, inv
    LOOP
        v_item_count := v_item_count + 1;

        IF NOT v_item.is_available OR NOT v_item.product_active THEN
            RAISE EXCEPTION 'Product % is no longer available', v_item.product_name;
        END IF;

        IF v_item.qty > v_item.max_qty_per_order THEN
            RAISE EXCEPTION 'Quantity exceeds max limit (%) for %', v_item.max_qty_per_order, v_item.product_name;
        END IF;

        IF v_item.available_to_sell < v_item.qty THEN
            RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)',
                v_item.product_name, v_item.available_to_sell, v_item.qty;
        END IF;

        v_line_total := v_item.selling_price_paise * v_item.qty;
        v_line_tax := ROUND((v_line_total::NUMERIC * v_item.gst_bps) / (10000 + v_item.gst_bps))::INTEGER;

        v_subtotal_paise := v_subtotal_paise + v_line_total;
        v_tax_paise := v_tax_paise + v_line_tax;
    END LOOP;

    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Cart is empty';
    END IF;

    IF v_subtotal_paise < v_store.min_order_paise THEN
        RAISE EXCEPTION 'Order subtotal (% paise) is below store minimum (% paise)',
            v_subtotal_paise, v_store.min_order_paise;
    END IF;

    IF p_coupon_code IS NOT NULL AND char_length(trim(p_coupon_code)) > 0 THEN
        SELECT *
        INTO v_promo
        FROM public.promotions
        WHERE upper(code) = upper(trim(p_coupon_code))
          AND is_active = true
          AND now() BETWEEN starts_at AND ends_at
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid or expired coupon code';
        END IF;

        IF v_promo.usage_limit IS NOT NULL AND v_promo.used_count >= v_promo.usage_limit THEN
            RAISE EXCEPTION 'Coupon usage limit reached';
        END IF;

        IF v_promo.service_zone_id IS NOT NULL AND v_promo.service_zone_id <> v_zone.id THEN
            RAISE EXCEPTION 'Coupon not valid in this service zone';
        END IF;

        IF v_promo.store_id IS NOT NULL AND v_promo.store_id <> v_store.id THEN
            RAISE EXCEPTION 'Coupon not valid for this store';
        END IF;

        IF v_subtotal_paise < v_promo.min_order_paise THEN
            RAISE EXCEPTION 'Minimum order not met for coupon';
        END IF;

        IF v_promo.discount_type = 'flat_paise' THEN
            v_discount_paise := v_promo.discount_value;
        ELSE
            v_discount_paise := ((v_subtotal_paise::BIGINT * v_promo.discount_value) / 10000)::INTEGER;
            IF v_promo.max_discount_paise IS NOT NULL THEN
                v_discount_paise := LEAST(v_discount_paise, v_promo.max_discount_paise);
            END IF;
        END IF;

        v_discount_paise := LEAST(v_discount_paise, v_subtotal_paise);

        UPDATE public.promotions
        SET used_count = used_count + 1
        WHERE id = v_promo.id;
    END IF;

    IF p_use_wallet THEN
        v_spendable := public.wallet_spendable(v_user_id);
        v_wallet_coins := LEAST(v_spendable, FLOOR(v_subtotal_paise / 100));
        v_wallet_discount_paise := v_wallet_coins * 10;
        v_wallet_discount_paise := LEAST(
            v_wallet_discount_paise,
            GREATEST(0, v_subtotal_paise - v_discount_paise)
        );
        v_wallet_coins := v_wallet_discount_paise / 10;
    END IF;

    v_payable_products := GREATEST(0, v_subtotal_paise - v_discount_paise - v_wallet_discount_paise);

    IF v_addr.lat IS NOT NULL AND v_addr.lng IS NOT NULL AND v_store.lat IS NOT NULL AND v_store.lng IS NOT NULL THEN
        v_distance_m := 6371000 * acos(LEAST(1::NUMERIC, GREATEST(-1::NUMERIC,
            cos(radians(v_store.lat::NUMERIC)) * cos(radians(v_addr.lat::NUMERIC))
              * cos(radians(v_addr.lng::NUMERIC) - radians(v_store.lng::NUMERIC))
            + sin(radians(v_store.lat::NUMERIC)) * sin(radians(v_addr.lat::NUMERIC))
        )));
    ELSE
        v_distance_m := NULL;
    END IF;

    IF v_distance_m IS NOT NULL AND v_distance_m > 10000 THEN
        RAISE EXCEPTION 'Address outside delivery range (>10 km)';
    END IF;

    IF v_is_pro OR v_zone.launch_free_delivery THEN
        v_delivery_fee_paise := 0; -- P2 Pro benefit / doc first-month free
    ELSIF v_payable_products >= v_zone.free_delivery_threshold_paise THEN
        v_delivery_fee_paise := 0;
    ELSIF v_distance_m IS NULL THEN
        v_delivery_fee_paise := v_zone.base_delivery_fee_paise;
    ELSIF v_distance_m <= 3000 THEN
        v_delivery_fee_paise := 2500;
    ELSIF v_distance_m <= 6000 THEN
        v_delivery_fee_paise := 3000;
    ELSE
        v_delivery_fee_paise := 5000;
    END IF;

    v_handling_fee_paise := CASE
        WHEN v_is_pro THEN 0 -- P2 Pro benefit
        WHEN v_subtotal_paise < 19900 THEN 500
        ELSE 1000
    END;

    v_total_paise := GREATEST(
        0,
        v_subtotal_paise + v_delivery_fee_paise + v_handling_fee_paise
        - v_discount_paise - v_wallet_discount_paise
    );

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
        placed_at
    )
    VALUES (
        v_order_number,
        v_user_id,
        v_store.id,
        v_zone.id,
        v_addr.id,
        jsonb_build_object(
            'label', v_addr.label,
            'recipient_name', v_addr.recipient_name,
            'phone', v_addr.phone,
            'line1', v_addr.line1,
            'line2', v_addr.line2,
            'landmark', v_addr.landmark,
            'city', v_addr.city,
            'state', v_addr.state,
            'pincode', v_addr.pincode,
            'lat', v_addr.lat,
            'lng', v_addr.lng
        ),
        v_store.fulfillment_type,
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
        NULLIF(upper(trim(COALESCE(p_coupon_code, ''))), ''),
        p_idempotency_key,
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

    FOR v_item IN
        SELECT
            ci.qty,
            sp.id AS store_product_id,
            sp.mrp_paise,
            sp.selling_price_paise,
            p.id AS product_id,
            p.name AS product_name,
            p.unit_label,
            p.gst_bps
        FROM public.cart_items ci
        JOIN public.store_products sp ON sp.id = ci.store_product_id
        JOIN public.products p ON p.id = sp.product_id
        WHERE ci.cart_id = v_cart.id
        ORDER BY ci.store_product_id
    LOOP
        v_line_total := v_item.selling_price_paise * v_item.qty;
        v_line_tax := ROUND((v_line_total::NUMERIC * v_item.gst_bps) / (10000 + v_item.gst_bps))::INTEGER;

        INSERT INTO public.order_items (
            order_id,
            store_product_id,
            product_id,
            product_name_snapshot,
            unit_label_snapshot,
            qty,
            mrp_paise,
            unit_price_paise,
            gst_bps,
            tax_paise,
            line_total_paise
        )
        VALUES (
            v_order_id,
            v_item.store_product_id,
            v_item.product_id,
            v_item.product_name,
            v_item.unit_label,
            v_item.qty,
            v_item.mrp_paise,
            v_item.selling_price_paise,
            v_item.gst_bps,
            v_line_tax,
            v_line_total
        );

        PERFORM public.reserve_inventory(
            v_item.store_product_id,
            v_item.qty,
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
    WHERE id = v_cart.id;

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
            'is_pro', v_is_pro
        ),
        jsonb_build_object('idempotency_key', p_idempotency_key, 'payment_id', v_payment_id)
    );

    RETURN jsonb_build_object(
        'idempotent_replay', false,
        'order_id', v_order_id,
        'order_number', v_order_number,
        'payment_id', v_payment_id,
        'status', v_initial_status,
        'subtotal_paise', v_subtotal_paise,
        'tax_paise', v_tax_paise,
        'delivery_fee_paise', v_delivery_fee_paise,
        'handling_fee_paise', v_handling_fee_paise,
        'discount_paise', v_discount_paise,
        'wallet_coins_used', v_wallet_coins,
        'wallet_discount_paise', v_wallet_discount_paise,
        'is_pro', v_is_pro,
        'total_paise', v_total_paise
    );
END;
$function$;

-- 5) H12: submit_cod_deposit with per-rider advisory lock
CREATE OR REPLACE FUNCTION public.submit_cod_deposit(
    p_order_ids    UUID[],
    p_amount_paise INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_rider  UUID := auth.uid();
    v_sum    INTEGER;
    v_n      INTEGER;
    v_id     UUID;
BEGIN
    IF v_rider IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF p_order_ids IS NULL OR array_length(p_order_ids, 1) = 0 THEN
        RAISE EXCEPTION 'At least one COD order required';
    END IF;
    IF EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = v_rider AND ur.role = 'rider' AND ur.is_active) = false THEN
        RAISE EXCEPTION 'Rider access required';
    END IF;

    -- AUDIT H12 fix (044): serialize this rider's deposit submissions so the
    -- overlap check and insert are atomic under concurrent requests.
    PERFORM pg_advisory_xact_lock(hashtextextended('cod-deposit:' || v_rider::text, 0));

    -- Server-side amount: sum of COD order totals actually delivered by THIS rider.
    SELECT count(*), COALESCE(sum(o.total_paise), 0)
    INTO v_n, v_sum
    FROM unnest(p_order_ids) AS oid
    JOIN public.orders o ON o.id = oid
    WHERE lower(o.payment_method) = 'cod'
      AND o.status = 'delivered'
      AND EXISTS (
          SELECT 1 FROM public.delivery_tasks dt
          WHERE dt.order_id = o.id AND dt.rider_id = v_rider AND dt.status = 'delivered'
      );

    IF v_n <> array_length(p_order_ids, 1) THEN
        RAISE EXCEPTION 'Some orders are not valid COD deliveries of yours';
    END IF;
    IF p_amount_paise IS NULL OR p_amount_paise <> v_sum THEN
        RAISE EXCEPTION 'Amount mismatch: COD total is %, got %', v_sum, p_amount_paise;
    END IF;
    IF EXISTS (
        SELECT 1
        FROM public.rider_cod_deposits d
        WHERE d.rider_id = v_rider
          AND d.status IN ('pending', 'verified')
          AND EXISTS (
              SELECT 1 FROM unnest(p_order_ids) AS oid2
              WHERE oid2 = ANY (d.order_ids)
          )
    ) THEN
        RAISE EXCEPTION 'One or more orders already deposited';
    END IF;

    INSERT INTO public.rider_cod_deposits (rider_id, amount_paise, order_ids)
    VALUES (v_rider, p_amount_paise, p_order_ids)
    RETURNING id INTO v_id;

    PERFORM public.record_audit_log(
        v_rider, 'rider', 'cod_deposit_submitted', 'rider_cod_deposits', v_id,
        NULL, jsonb_build_object('amount_paise', p_amount_paise, 'orders', v_n)
    );
    RETURN jsonb_build_object('ok', true, 'deposit_id', v_id, 'amount_paise', p_amount_paise, 'orders', v_n);
END;
$function$;

-- 6) H15: admin_decide_verification with row lock
CREATE OR REPLACE FUNCTION public.admin_decide_verification(
    p_request_id  UUID,
    p_decision    TEXT,
    p_review_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_admin UUID := auth.uid();
    v_req   public.verification_requests%ROWTYPE;
    v_role  TEXT;
BEGIN
    IF v_admin IS NULL OR NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Decision must be approved or rejected';
    END IF;
    IF p_decision = 'rejected' AND (p_review_note IS NULL OR char_length(trim(p_review_note)) < 3) THEN
        RAISE EXCEPTION 'Reject karne ke liye wajah likhna zaroori hai';
    END IF;

    -- AUDIT H15 fix (044): lock the request row so concurrent decisions serialize
    -- and a rejected request can never gain the role.
    SELECT * INTO v_req FROM public.verification_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request not found';
    END IF;
    IF v_req.status <> 'pending' THEN
        RAISE EXCEPTION 'Request already reviewed (current: %)', v_req.status;
    END IF;

    UPDATE public.verification_requests
    SET status = p_decision,
        review_note = p_review_note,
        reviewed_by = v_admin,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_request_id;

    IF p_decision = 'approved' THEN
        v_role := CASE v_req.kind
            WHEN 'seller' THEN 'merchant'
            WHEN 'rider' THEN 'rider'
            ELSE 'service_provider'
        END;
        INSERT INTO public.user_roles (user_id, role, is_active)
        VALUES (v_req.user_id, v_role, true)
        ON CONFLICT (user_id, role) DO UPDATE
            SET is_active = true;  -- re-approve restores a lapsed role

        -- seller approval verifies owned merchant KYC
        IF v_req.kind = 'seller' THEN
            UPDATE public.merchants
            SET kyc_status = 'verified', updated_at = now()
            WHERE owner_user_id = v_req.user_id AND kyc_status = 'pending';
        END IF;
    END IF;

    PERFORM public.record_audit_log(
        v_admin, 'admin', 'verification_decided', 'verification_requests', p_request_id,
        jsonb_build_object('status', 'pending'),
        jsonb_build_object('decision', p_decision, 'kind', v_req.kind)
    );
    RETURN jsonb_build_object('ok', true, 'decision', p_decision,
                              'role_granted', CASE WHEN p_decision = 'approved'
                                THEN (CASE v_req.kind WHEN 'seller' THEN 'merchant'
                                      WHEN 'rider' THEN 'rider' ELSE 'service_provider' END)
                                ELSE NULL END);
END;
$function$;
