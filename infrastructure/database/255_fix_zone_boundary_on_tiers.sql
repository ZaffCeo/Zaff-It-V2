-- 255_fix_zone_boundary_on_tiers.sql
-- 227 was written against 154's body, but 209 (founder's flat three-tier rule,
-- already applied in production) landed in between and 227 redefines
-- compute_checkout_pricing from the older base — so applying 227 after 209
-- would silently regress the tiers (<₹199 ₹30 · ₹199+ ₹15 · ₹299+ free) back
-- to distance slabs, and drop the free_delivery-promo waiver (LAUNCH15).
--
-- This file re-issues compute_checkout_pricing from 209's body (the live fee
-- authority) and carries over ONLY 227's zone-boundary block: polygon decides
-- when the zone has one (malformed = not serviceable), else the zone-centre
-- radius; a geometry-less zone is unserviceable, mirroring cart-preview.
-- 209's ">10 km from the store" raise is replaced by that block.
--
-- Depends on public.point_in_service_polygon (created by 227, which applies
-- earlier in filename order). 227's own call passed DOUBLE PRECISION coords to
-- its NUMERIC parameters and never resolved — the polygon branch was dead at
-- SQL level (only cart-preview enforced it); the casts below fix that.
-- earlier in filename order). No grants change: compute_checkout_pricing
-- keeps 209's privileges.
--
-- Guard: scripts/test-sql-checkout-quote.mjs asserts the three tiers against
-- the live definition; apps/mobile/__tests__/pricing-parity.test.ts asserts
-- this file still encodes them and the zone raise.

CREATE OR REPLACE FUNCTION public.compute_checkout_pricing(
    p_cart_id            UUID,
    p_address_id         UUID,
    p_payment_method     TEXT,
    p_coupon_code        TEXT DEFAULT NULL,
    p_use_wallet         BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_cart    public.carts%ROWTYPE;
    v_store   public.stores%ROWTYPE;
    v_zone    public.service_zones%ROWTYPE;
    v_addr    public.addresses%ROWTYPE;
    v_promo   public.promotions%ROWTYPE;
    v_item    RECORD;
    v_lines   JSONB := '[]'::JSONB;
    v_subtotal_paise INTEGER := 0;
    v_tax_paise      INTEGER := 0;
    v_delivery_fee_paise INTEGER := 0;
    v_delivery_waived_paise INTEGER := 0;
    v_handling_fee_paise INTEGER := 0;
    v_discount_paise INTEGER := 0;
    v_wallet_coins   INTEGER := 0;
    v_wallet_discount_paise INTEGER := 0;
    v_spendable      INTEGER := 0;
    v_payable_products INTEGER := 0;
    v_is_pro         BOOLEAN := FALSE;
    v_total_paise    INTEGER := 0;
    v_line_total     INTEGER;
    v_line_tax       INTEGER;
    v_item_count     INTEGER := 0;
    v_distance_m     NUMERIC;
    v_coupon         TEXT;
    v_lines_hash     TEXT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_payment_method NOT IN ('razorpay', 'cod') THEN
        RAISE EXCEPTION 'Invalid payment_method: %', p_payment_method;
    END IF;

    SELECT * INTO v_cart
    FROM public.carts
    WHERE id = p_cart_id
      AND user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND OR v_cart.status <> 'active' THEN
        RAISE EXCEPTION 'Active cart not found';
    END IF;

    PERFORM 1 FROM public.cart_items WHERE cart_id = v_cart.id FOR UPDATE;

    SELECT * INTO v_addr
    FROM public.addresses
    WHERE id = p_address_id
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
            ci.qty,
            sp.id AS store_product_id,
            sp.mrp_paise,
            sp.selling_price_paise,
            sp.max_qty_per_order,
            sp.is_available,
            p.id AS product_id,
            p.name AS product_name,
            p.unit_label,
            p.sku,
            p.gst_bps,
            p.is_active AS product_active,
            inv.on_hand_qty,
            inv.reserved_qty,
            inv.available_to_sell
        FROM public.cart_items ci
        JOIN public.store_products sp ON sp.id = ci.store_product_id
        JOIN public.products p ON p.id = sp.product_id
        JOIN public.inventory inv ON inv.store_product_id = sp.id
        WHERE ci.cart_id = v_cart.id
        ORDER BY ci.store_product_id
        FOR UPDATE OF sp, inv, p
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

        v_lines := v_lines || jsonb_build_object(
            'store_product_id', v_item.store_product_id,
            'product_id', v_item.product_id,
            'product_name', v_item.product_name,
            'unit_label', v_item.unit_label,
            'sku', v_item.sku,
            'qty', v_item.qty,
            'mrp_paise', v_item.mrp_paise,
            'unit_price_paise', v_item.selling_price_paise,
            'gst_bps', v_item.gst_bps,
            'tax_paise', v_line_tax,
            'line_total_paise', v_line_total
        );
    END LOOP;

    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Cart is empty';
    END IF;

    IF v_item_count <> (SELECT count(*) FROM public.cart_items WHERE cart_id = v_cart.id) THEN
        RAISE EXCEPTION 'One or more items in your cart are currently unavailable';
    END IF;

    IF v_subtotal_paise < v_store.min_order_paise THEN
        RAISE EXCEPTION 'Order subtotal (% paise) is below store minimum (% paise)',
            v_subtotal_paise, v_store.min_order_paise;
    END IF;

    v_coupon := NULLIF(upper(trim(COALESCE(p_coupon_code, ''))), '');

    IF v_coupon IS NOT NULL THEN
        SELECT * INTO v_promo
        FROM public.promotions
        WHERE upper(code) = v_coupon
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
        ELSIF v_promo.discount_type = 'free_delivery' THEN
            /* 209: the benefit is the fee, waived below — never a discount on
               goods, so `discount_paise` stays 0 and the total cannot go up
               when the fee it waives was smaller than the coupon looked. */
            v_discount_paise := 0;
        ELSE
            v_discount_paise := ((v_subtotal_paise::BIGINT * v_promo.discount_value) / 10000)::INTEGER;
            IF v_promo.max_discount_paise IS NOT NULL THEN
                v_discount_paise := LEAST(v_discount_paise, v_promo.max_discount_paise);
            END IF;
        END IF;

        v_discount_paise := LEAST(v_discount_paise, v_subtotal_paise);
    END IF;

    IF p_use_wallet THEN
        -- 090: the redemption rule has exactly one implementation.
        v_spendable := public.wallet_spendable(v_user_id);
        DECLARE
            v_quote JSONB;
        BEGIN
            v_quote := public.zaffcoin_redemption_quote(
                v_user_id, v_subtotal_paise, v_discount_paise
            );
            v_wallet_coins := GREATEST(0, COALESCE((v_quote->>'coins')::INTEGER, 0));
        END;
        v_wallet_discount_paise := v_wallet_coins * 10;
        -- Product payable only (025 R5): coins never pay fees.
        v_wallet_discount_paise := LEAST(
            v_wallet_discount_paise,
            GREATEST(0, v_subtotal_paise - v_discount_paise)
        );
        v_wallet_coins := v_wallet_discount_paise / 10;
    END IF;

    v_payable_products := GREATEST(0, v_subtotal_paise - v_discount_paise - v_wallet_discount_paise);

    /* Distance from the store is still measured (it rides in the result
       payload), but it decides neither the fee (209's flat tiers) nor
       serviceability (the zone boundary below, 227 carried onto 209). */
    IF v_addr.lat IS NOT NULL AND v_addr.lng IS NOT NULL AND v_store.lat IS NOT NULL AND v_store.lng IS NOT NULL THEN
        v_distance_m := 6371000 * acos(LEAST(1::NUMERIC, GREATEST(-1::NUMERIC,
            cos(radians(v_store.lat::NUMERIC)) * cos(radians(v_addr.lat::NUMERIC))
              * cos(radians(v_addr.lng::NUMERIC) - radians(v_store.lng::NUMERIC))
            + sin(radians(v_store.lat::NUMERIC)) * sin(radians(v_addr.lat::NUMERIC))
        )));
    ELSE
        v_distance_m := NULL;
    END IF;

    /* 227's zone boundary, carried onto 209's tiers by 255. The zone decides
       serviceability — polygon when the zone has one (a malformed polygon
       decides AGAINST service, mirroring cart-preview's isPointInPolygon),
       else the haversine radius around the zone centre. A zone with no
       geometry at all is unserviceable: cart-preview already refuses it (its
       distance check against a NULL centre fails), so the RPC must not allow
       what the preview refused. This replaces 209's ">10 km from the store"
       raise, which let an address far outside the zone polygon check out
       while the preview (correctly) refused the same basket — the row-33
       divergence. Dependency: public.point_in_service_polygon (227, applied
       earlier in filename order). */
    IF v_addr.lat IS NOT NULL AND v_addr.lng IS NOT NULL THEN
        IF v_zone.geojson_polygon IS NOT NULL THEN
            IF NOT COALESCE(public.point_in_service_polygon(v_addr.lng::numeric, v_addr.lat::numeric, v_zone.geojson_polygon), false) THEN
                RAISE EXCEPTION 'Address outside service zone'
                    USING ERRCODE = 'P0001', DETAIL = 'OUT_OF_SERVICE_ZONE';
            END IF;
        ELSIF v_zone.center_lat IS NOT NULL AND v_zone.center_lng IS NOT NULL
              AND v_zone.radius_meters IS NOT NULL THEN
            IF 6371000 * acos(LEAST(1::NUMERIC, GREATEST(-1::NUMERIC,
                    cos(radians(v_zone.center_lat::NUMERIC)) * cos(radians(v_addr.lat::NUMERIC))
                      * cos(radians(v_addr.lng::NUMERIC) - radians(v_zone.center_lng::NUMERIC))
                    + sin(radians(v_zone.center_lat::NUMERIC)) * sin(radians(v_addr.lat::NUMERIC))
                ))) > v_zone.radius_meters THEN
                RAISE EXCEPTION 'Address outside service zone'
                    USING ERRCODE = 'P0001', DETAIL = 'OUT_OF_SERVICE_ZONE';
            END IF;
        ELSE
            RAISE EXCEPTION 'Address outside service zone'
                USING ERRCODE = 'P0001', DETAIL = 'OUT_OF_SERVICE_ZONE';
        END IF;
    END IF;

    -- 209: the rule, on PAYABLE products (same basis as the old threshold —
    -- a coupon or wallet spend moves the basket across a step).
    IF v_is_pro OR v_zone.launch_free_delivery THEN
        v_delivery_fee_paise := 0; -- P2 Pro benefit / zone flag (both off-path now)
    ELSIF v_payable_products >= v_zone.free_delivery_threshold2_paise THEN
        v_delivery_fee_paise := 0;
    ELSIF v_payable_products >= v_zone.free_delivery_threshold_paise THEN
        v_delivery_fee_paise := v_zone.mid_delivery_fee_paise;
    ELSE
        v_delivery_fee_paise := v_zone.base_delivery_fee_paise;
    END IF;

    /* 154: WELCOMEFREE — free delivery on the customer's first order. Same
       eligibility rule as the coin offers (067): campaign active, no earlier
       order, nothing redeemed before. The fee is zeroed inside this one pricing
       body so the quote and the written order cannot disagree. */
    IF v_coupon IS NOT NULL AND EXISTS (
        SELECT 1
          FROM public.promo_campaign_codes c
          JOIN public.promo_campaigns p ON p.id = c.campaign_id
         WHERE c.code = v_coupon
           AND c.benefit_kind = 'free_delivery'
           AND c.is_active AND p.is_active
    ) THEN
        IF NOT coalesce((public.welcome_offer_eligible(v_user_id) ->> 'eligible')::BOOLEAN, false) THEN
            RAISE EXCEPTION 'WELCOME_NOT_FIRST_ORDER: welcome offers are only for a customer''s first order'
                USING ERRCODE = 'P0001';
        END IF;
        IF v_delivery_fee_paise > 0 THEN
            v_delivery_waived_paise := v_delivery_fee_paise;
            v_delivery_fee_paise := 0;
        END IF;
    END IF;

    /* 209: LAUNCH15 and its kind — a free_delivery promotion waives the fee
       itself, after the tiers have priced it (so the waiver reports what the
       customer would have paid, not 0). */
    IF v_coupon IS NOT NULL
       AND v_promo.discount_type = 'free_delivery'
       AND v_delivery_fee_paise > 0 THEN
        v_delivery_waived_paise := v_delivery_fee_paise;
        v_delivery_fee_paise := 0;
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

    v_lines_hash := md5(v_lines::TEXT);

    RETURN jsonb_build_object(
        'store_id', v_store.id,
        'store_name', v_store.name,
        'zone_id', v_zone.id,
        'fulfillment_type', v_store.fulfillment_type,
        'address_id', v_addr.id,
        'address_snapshot', jsonb_build_object(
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
        'payment_method', p_payment_method,
        'is_pro', v_is_pro,
        'distance_m', ROUND(COALESCE(v_distance_m, 0)),
        'lines', v_lines,
        'lines_hash', v_lines_hash,
        'item_count', v_item_count,
        'subtotal_paise', v_subtotal_paise,
        'tax_paise', v_tax_paise,
        'discount_paise', v_discount_paise,
        'coupon_code', v_coupon,
        'coupon_id', CASE WHEN v_coupon IS NULL THEN NULL ELSE v_promo.id END,
        'wallet_coins', v_wallet_coins,
        'wallet_discount_paise', v_wallet_discount_paise,
        'wallet_spendable_coins', v_spendable,
        'payable_products_paise', v_payable_products,
        'delivery_fee_paise', v_delivery_fee_paise,
        'delivery_fee_waived_paise', v_delivery_waived_paise,
        'handling_fee_paise', v_handling_fee_paise,
        'total_paise', v_total_paise,
        'free_delivery_threshold_paise', v_zone.free_delivery_threshold_paise,
        'free_delivery_threshold2_paise', v_zone.free_delivery_threshold2_paise,
        'mid_delivery_fee_paise', v_zone.mid_delivery_fee_paise,
        'launch_free_delivery', v_zone.launch_free_delivery
    );
END;
$function$;