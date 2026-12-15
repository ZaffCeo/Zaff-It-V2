-- ════════════════════════════════════════════════════════════════════════════
-- 154: WELCOMEFREE means free delivery on the customer's first order.
--
-- THE RULE, AS STATED
--   "WELCOMEFREE wale offer pe free delivery for first user."
--
--   The third welcome offer is not a coin credit and not a product discount: the
--   delivery fee itself is waived, on the customer's first order, once in a
--   lifetime. WELCOME30 and WELCOME50 keep paying ₹30 / ₹50 as ZAFF coins (153).
--
-- WHY ONE FUNCTION
--   `compute_checkout_pricing` (139) is the single pricing body — the quote the
--   customer sees and the order that is written both go through it. A waiver
--   anywhere else (an `orders` trigger, the edge function) would let the shown
--   price and the charged price drift apart. The fee is zeroed inside that body,
--   before the total is computed, and reported as `delivery_fee_waived_paise`.
--
-- ELIGIBILITY
--   `welcome_offer_eligible` (067) — the same function the order trigger uses:
--   campaign active, no earlier order, nothing redeemed before. An ineligible
--   customer gets `WELCOME_NOT_FIRST_ORDER` at quote time, not after paying.
--
-- ALSO IN THIS FILE
--   * `benefit_kind` gains `'free_delivery'`; WELCOMEFREE moves to it.
--   * 152's guard extends to free-delivery codes: their `promotions` row must
--     stay `('coins', 0)`, so the fee can never also be discounted as a product.
--   * `validate_coupon` reports it as valid with `discount_paise: 0` and
--     `free_delivery: true`.
--   * `award_welcome_coins` answers `free_delivery_no_coins` — it was already
--     paid, on the bill.
--
-- ROLLBACK
--   update public.promo_campaign_codes
--      set benefit_kind = 'coins', coin_reward = 'delivery_fee'
--    where code = 'WELCOMEFREE';
--   -- and re-apply compute_checkout_pricing() from 139 verbatim
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. A fourth kind of welcome benefit ──────────────────────────────────
ALTER TABLE public.promo_campaign_codes
    DROP CONSTRAINT IF EXISTS promo_campaign_codes_kind_chk;
ALTER TABLE public.promo_campaign_codes
    ADD CONSTRAINT promo_campaign_codes_kind_chk
    CHECK (benefit_kind IN ('discount', 'coins', 'free_delivery'));

UPDATE public.promo_campaign_codes
   SET benefit_kind = 'free_delivery', coin_reward = 'percent_of_cart',
       coin_bps = 0, coin_flat_paise = NULL, coin_cap_paise = NULL, is_active = true
 WHERE code = 'WELCOMEFREE';

-- ─── 2. The guard now covers it ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_coin_code_zero_discount()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.promo_campaign_codes c
        WHERE c.code = upper(trim(NEW.code))
          AND c.benefit_kind IN ('coins', 'free_delivery')
    ) AND (NEW.discount_type <> 'coins' OR NEW.discount_value <> 0) THEN
        RAISE EXCEPTION 'COIN_CODE_CANNOT_DISCOUNT: % pays its benefit in coins or free delivery; its promotion must stay ''coins'' ₹0', NEW.code
            USING ERRCODE = 'check_violation',
                  HINT = 'The benefit is paid after delivery or by waiving the fee. A product discount here would pay the customer twice.';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_coin_code_zero_discount() FROM PUBLIC, anon, authenticated;

-- ─── 3. The app-side preview tells the truth ──────────────────────────────
CREATE OR REPLACE FUNCTION public.validate_coupon(
    p_code TEXT,
    p_order_paise INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
    v_coupon    public.coupons%ROWTYPE;
    v_code      public.promo_campaign_codes%ROWTYPE;
    v_user_id   UUID := auth.uid();
    v_discount  INTEGER := 0;
    v_user_uses INTEGER := 0;
    v_total_uses INTEGER := 0;
    v_preview   JSONB;
    v_eligible  JSONB;
BEGIN
    IF p_order_paise IS NULL OR p_order_paise <= 0 THEN
        RAISE EXCEPTION 'VALIDATION: order amount must be positive';
    END IF;

    SELECT c.* INTO v_code
    FROM public.promo_campaign_codes c
    JOIN public.promo_campaigns p ON p.id = c.campaign_id
    WHERE c.code = upper(trim(p_code))
      AND c.benefit_kind IN ('coins', 'free_delivery')
      AND c.is_active
      AND p.is_active
      AND (p.ends_at IS NULL OR p.ends_at > now());

    IF FOUND THEN
        v_eligible := public.welcome_offer_eligible(v_user_id);

        IF NOT coalesce((v_eligible ->> 'eligible')::BOOLEAN, false) THEN
            RETURN jsonb_build_object(
                'valid', false,
                'code', v_code.code,
                'reason', coalesce(v_eligible ->> 'reason', 'not_eligible'),
                'first_order_only', true,
                'once_per_customer', true
            );
        END IF;

        IF v_code.benefit_kind = 'free_delivery' THEN
            RETURN jsonb_build_object(
                'valid', true,
                'code', v_code.code,
                'description', 'Welcome offer — free delivery',
                'discount_type', 'coins',
                'discount_paise', 0,
                'benefit_kind', 'free_delivery',
                'free_delivery', true,
                'first_order_only', true,
                'once_per_customer', true,
                'paid_on', 'this_order'
            );
        END IF;

        v_preview := public.welcome_coin_preview(v_code.code, p_order_paise);

        RETURN jsonb_build_object(
            'valid', true,
            'code', v_code.code,
            'description', 'Welcome offer — ' || CASE v_code.coin_reward
                                WHEN 'flat' THEN '₹' || (v_code.coin_flat_paise / 100)
                                WHEN 'delivery_fee' THEN 'delivery fee'
                                ELSE 'a share of the cart' END || ' back in ZAFF coins',
            'discount_type', 'coins',
            'discount_paise', 0,
            'benefit_kind', 'coins',
            'coin_reward', v_code.coin_reward,
            'coins', (v_preview ->> 'coins')::INTEGER,
            'coin_value_paise', (v_preview ->> 'value_paise')::INTEGER,
            'coin_expiry_days', 90,
            'first_order_only', true,
            'once_per_customer', true,
            'paid_on', 'delivery',
            'spend_cap', '10% of cart'
        );
    END IF;

    SELECT * INTO v_coupon
    FROM public.coupons
    WHERE upper(trim(code)) = upper(trim(p_code))
      AND is_active
      AND valid_from <= now()
      AND (valid_until IS NULL OR valid_until > now());

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'invalid_or_expired');
    END IF;

    IF p_order_paise < v_coupon.min_order_paise THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'min_order_not_met',
                                  'min_order_paise', v_coupon.min_order_paise);
    END IF;

    SELECT count(*) INTO v_total_uses FROM public.coupon_redemptions WHERE coupon_id = v_coupon.id;
    IF v_coupon.max_redemptions IS NOT NULL AND v_total_uses >= v_coupon.max_redemptions THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'fully_redeemed');
    END IF;

    IF v_user_id IS NOT NULL THEN
        SELECT count(*) INTO v_user_uses
        FROM public.coupon_redemptions
        WHERE coupon_id = v_coupon.id AND user_id = v_user_id;
        IF v_user_uses >= v_coupon.per_user_limit THEN
            RETURN jsonb_build_object('valid', false, 'reason', 'per_user_limit_reached');
        END IF;
    END IF;

    IF v_coupon.discount_type = 'percent' THEN
        v_discount := least(floor(p_order_paise * v_coupon.discount_value / 100)::INTEGER,
                            coalesce(v_coupon.max_discount_paise, 2147483647));
    ELSIF v_coupon.discount_type = 'flat' THEN
        v_discount := least(v_coupon.discount_value, p_order_paise);
    END IF;

    RETURN jsonb_build_object(
        'valid', true,
        'coupon_id', v_coupon.id,
        'code', v_coupon.code,
        'description', v_coupon.description,
        'discount_type', v_coupon.discount_type,
        'discount_paise', v_discount
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_coupon(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, INTEGER) TO authenticated;

-- ─── 4. No coin award for a fee waiver ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.award_welcome_coins(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_order      public.orders%ROWTYPE;
    v_redemption public.promo_redemptions%ROWTYPE;
    v_code       public.promo_campaign_codes%ROWTYPE;
    v_prior      INTEGER;
    v_preview    JSONB;
    v_coins      INTEGER;
    v_credited   INTEGER;
    v_claim      UUID;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'order_not_found');
    END IF;
    IF v_order.status <> 'delivered' THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_delivered');
    END IF;

    SELECT r.* INTO v_redemption
      FROM public.promo_redemptions r
     WHERE r.order_id = p_order_id
     ORDER BY r.redeemed_at
     LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_a_welcome_order');
    END IF;

    SELECT * INTO v_code
      FROM public.promo_campaign_codes
     WHERE campaign_id = v_redemption.campaign_id AND code = v_redemption.code;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_a_coin_benefit');
    END IF;
    IF v_code.benefit_kind = 'free_delivery' THEN
        /* Already paid, on the bill: the delivery fee was waived at checkout. */
        RETURN jsonb_build_object('awarded', false, 'reason', 'free_delivery_no_coins');
    END IF;
    IF v_code.benefit_kind <> 'coins' THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_a_coin_benefit');
    END IF;
    IF NOT v_code.is_active THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'offer_inactive');
    END IF;
    IF v_redemption.coins_awarded > 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'already_awarded',
                                  'coins', v_redemption.coins_awarded);
    END IF;

    SELECT count(*) INTO v_prior
      FROM public.orders o
     WHERE o.customer_id = v_order.customer_id
       AND o.id <> v_order.id
       AND o.created_at < v_order.created_at;
    IF v_prior > 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_first_order');
    END IF;

    IF (public.welcome_coin_readiness() ->> 'ready')::BOOLEAN IS NOT TRUE THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'no_funded_pot',
                                  'readiness', public.welcome_coin_readiness());
    END IF;

    v_preview := public.welcome_coin_preview(v_redemption.code,
                                             coalesce(v_order.subtotal_paise, 0),
                                             coalesce(v_order.delivery_fee_paise, 0));
    v_coins := coalesce((v_preview ->> 'coins')::INTEGER, 0);
    IF v_coins <= 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'nothing_to_award');
    END IF;

    UPDATE public.promo_redemptions
       SET coins_awarded = v_coins, coins_awarded_at = now()
     WHERE id = v_redemption.id AND coins_awarded = 0
    RETURNING id INTO v_claim;
    IF v_claim IS NULL THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'already_awarded');
    END IF;

    BEGIN
        v_credited := public.wallet_credit(
            v_order.customer_id, v_coins, 'bonus',
            'Welcome offer ' || v_redemption.code || ' — ₹' ||
                trim(to_char(v_coins / 10.0, 'FM999999990.00')) || ' in ZAFF coins',
            90, 'order', p_order_id, true);
    EXCEPTION WHEN OTHERS THEN
        UPDATE public.promo_redemptions
           SET coins_awarded = 0, coins_awarded_at = NULL
         WHERE id = v_redemption.id;
        RAISE WARNING 'welcome coins: credit failed for order %: %', p_order_id, SQLERRM;
        RETURN jsonb_build_object('awarded', false, 'reason', 'credit_failed');
    END;

    IF v_credited <> v_coins THEN
        UPDATE public.promo_redemptions SET coins_awarded = v_credited WHERE id = v_redemption.id;
    END IF;

    RETURN jsonb_build_object('awarded', v_credited > 0, 'coins', v_credited,
                              'code', v_redemption.code, 'value_paise', v_credited * 10,
                              'expiry_days', 90);
END;
$function$;

-- ─── 5. Free delivery, inside the one pricing body ────────────────────────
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
        'launch_free_delivery', v_zone.launch_free_delivery
    );
END;
$function$;

COMMENT ON FUNCTION public.compute_checkout_pricing(UUID, UUID, TEXT, TEXT, BOOLEAN) IS
    'The only pricing body: quote and order both go through it. 154: a WELCOMEFREE campaign code waives the delivery fee for an eligible first order and reports delivery_fee_waived_paise.';

COMMIT;
