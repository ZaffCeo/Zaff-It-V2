-- ══════════════════════════════════════════════════════════════════════════
-- 243: delivery pricing goes flat three-tier, and the launch month runs on a
--      coupon instead of a blanket zone flag.
--
-- THE RULE, AS STATED (founder, 2026-12-21)
--   basket below ₹199        → ₹30 delivery
--   basket ₹199 and above    → ₹15 delivery
--   basket ₹299 and above    → free
--
--   "30 rupees flat for all" — the distance slabs (0-3 km ₹25 · 3-6 km ₹30 ·
--   6-10 km ₹50, priced since 023) are retired: the fee is decided by the
--   basket alone. The 10 km delivery RANGE check stays — that is serviceability,
--   not pricing.
--
-- WHY A COUPON AND NOT launch_free_delivery
--   The launch month used to be `service_zones.launch_free_delivery = true`,
--   which made every basket in every zone free — unbounded and invisible: no
--   customer knows they are inside a promotion. The replacement is `LAUNCH15`,
--   a coupon with a clock: free delivery for 15 days, one per customer, shown
--   in the app while it is live, and `valid_until` closes it without anyone
--   remembering to. When the window ends the fee simply starts charging again.
--
-- THIS FILE
--   1. service_zones gains the middle step (mid fee + the second free
--      threshold); both zones are set to the uniform rule and the blanket flag
--      goes false.
--   2. promotions learns `free_delivery` as a discount type: the row carries
--      no product discount (discount_value 0) — the pricing body waives the
--      delivery fee instead, so "free delivery" can never leak into a discount
--      on goods.
--   3. sync_coupon_to_promotion projects coupons.free_delivery (it used to
--      deactivate such coupons: "no equivalent in the live pricing function" —
--      147; the equivalent now exists).
--   4. compute_checkout_pricing — THE pricing body (139/154: quote and order
--      both go through it) — prices the three tiers, waives the fee for a
--      free_delivery promo, and reports the waiver in delivery_fee_waived_paise
--      exactly as 154 does for WELCOMEFREE.
--   5. LAUNCH15 seeded in coupons (RLS shows it to any signed-in customer while
--      active; the 147 trigger projects it to promotions for checkout).
--
-- WHAT DOES NOT MOVE
--   Handling (₹5 < ₹199 · ₹10 ≥ ₹199), Pro benefits, WELCOMEFREE, wallet
--   rules, the 10 km range check — untouched.
--
-- ROLLBACK
--   DROP the two zone columns' usage: UPDATE service_zones SET
--     base_delivery_fee_paise = 2000, free_delivery_threshold_paise = 19900,
--     launch_free_delivery = true; re-apply compute_checkout_pricing() and
--     sync_coupon_to_promotion() from 154/147 verbatim; UPDATE coupons SET
--     is_active = false WHERE code = 'LAUNCH15'; restore the two promotions
--     constraints from 152.
-- ══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Zones: the middle step, and the uniform rule ──────────────────────
ALTER TABLE public.service_zones
    ADD COLUMN IF NOT EXISTS mid_delivery_fee_paise INTEGER NOT NULL DEFAULT 1500
        CHECK (mid_delivery_fee_paise >= 0),
    ADD COLUMN IF NOT EXISTS free_delivery_threshold2_paise INTEGER NOT NULL DEFAULT 29900
        CHECK (free_delivery_threshold2_paise >= 0);

COMMENT ON COLUMN public.service_zones.mid_delivery_fee_paise IS
    'Fee when the basket clears free_delivery_threshold_paise but not threshold2 (243): ₹15.';
COMMENT ON COLUMN public.service_zones.free_delivery_threshold2_paise IS
    'Basket at which delivery is free, period (243): ₹299.';

UPDATE public.service_zones
   SET base_delivery_fee_paise        = 3000,   -- below ₹199
       mid_delivery_fee_paise         = 1500,   -- ₹199 .. ₹298
       free_delivery_threshold_paise  = 19900,  -- step one starts here
       free_delivery_threshold2_paise = 29900,  -- free starts here
       launch_free_delivery           = false;  -- the launch month is LAUNCH15 now

-- ─── 2. promotions: free_delivery as a first-class type ───────────────────
ALTER TABLE public.promotions
    DROP CONSTRAINT IF EXISTS promotions_discount_type_check;
ALTER TABLE public.promotions
    ADD CONSTRAINT promotions_discount_type_check
    CHECK (discount_type IN ('flat_paise', 'percent_bps', 'coins', 'free_delivery'));

ALTER TABLE public.promotions
    DROP CONSTRAINT IF EXISTS promotions_discount_value_check;
ALTER TABLE public.promotions
    ADD CONSTRAINT promotions_discount_value_check
    CHECK (
        (discount_type NOT IN ('coins', 'free_delivery') AND discount_value > 0)
        OR (discount_type IN ('coins', 'free_delivery') AND discount_value = 0)
    );

COMMENT ON COLUMN public.promotions.discount_type IS
    'flat_paise | percent_bps | coins | free_delivery. free_delivery carries no product discount: compute_checkout_pricing zeroes the delivery fee (243).';

-- ─── 3. coupons → promotions: project free_delivery instead of deactivating ─
CREATE OR REPLACE FUNCTION public.sync_coupon_to_promotion(p_coupon_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_c   public.coupons%ROWTYPE;
    v_kind TEXT;
    v_val  INTEGER;
    v_ends TIMESTAMPTZ;
BEGIN
    SELECT * INTO v_c FROM public.coupons WHERE id = p_coupon_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'coupon not found');
    END IF;

    /* Map the coupon vocabulary onto the promotions vocabulary. `free_delivery`
       used to be projected as an inactive row (147) because the pricing body
       had no equivalent; 243 gave it one — the fee waiver — so it projects as
       itself, with the zero discount the constraint requires. */
    CASE v_c.discount_type
        WHEN 'flat'   THEN v_kind := 'flat_paise';   v_val := v_c.discount_value;
        WHEN 'percent' THEN v_kind := 'percent_bps'; v_val := v_c.discount_value * 100;
        WHEN 'free_delivery' THEN v_kind := 'free_delivery'; v_val := 0;
        ELSE v_kind := NULL; v_val := NULL;
    END CASE;

    IF v_kind IS NULL THEN
        UPDATE public.promotions SET is_active = false, updated_at = now()
         WHERE upper(code) = upper(v_c.code);
        RETURN jsonb_build_object('ok', true, 'projected', false,
                                  'reason', 'discount_type ' || v_c.discount_type || ' has no promotions equivalent');
    END IF;

    /* promotions requires ends_at > starts_at and non-null dates. An open-ended
       coupon becomes a ten-year campaign. */
    v_ends := coalesce(v_c.valid_until, v_c.valid_from + interval '10 years');

    INSERT INTO public.promotions (
        code, title, description, discount_type, discount_value, max_discount_paise,
        min_order_paise, service_zone_id, store_id, usage_limit, starts_at, ends_at, is_active
    ) VALUES (
        upper(v_c.code),
        coalesce(nullif(trim(v_c.description), ''), 'Coupon ' || upper(v_c.code)),
        v_c.description,
        v_kind,
        -- flat/percent used to be floored at 1; free_delivery must stay 0.
        CASE WHEN v_kind IN ('coins', 'free_delivery') THEN 0 ELSE greatest(v_val, 1) END,
        v_c.max_discount_paise,
        v_c.min_order_paise,
        NULL,               -- a coupon is zone-agnostic; the live path still checks store/zone rules
        NULL,
        v_c.max_redemptions,
        v_c.valid_from,
        v_ends,
        v_c.is_active
    )
    ON CONFLICT (code) DO UPDATE SET
        title              = excluded.title,
        description        = excluded.description,
        discount_type      = excluded.discount_type,
        discount_value     = excluded.discount_value,
        max_discount_paise = excluded.max_discount_paise,
        min_order_paise    = excluded.min_order_paise,
        usage_limit        = excluded.usage_limit,
        starts_at          = excluded.starts_at,
        ends_at            = excluded.ends_at,
        is_active          = excluded.is_active,
        updated_at         = now();

    RETURN jsonb_build_object('ok', true, 'projected', true, 'code', upper(v_c.code),
                              'discount_type', v_kind, 'discount_value', v_val);
END;
$function$;

-- ─── 4. LAUNCH15: free delivery, 15 days, one per customer ────────────────
-- per_user_limit 1: the launch gift is claimed once; max_redemptions NULL:
-- the window, not a budget, closes it.
INSERT INTO public.coupons (
    code, description, discount_type, discount_value,
    min_order_paise, max_redemptions, per_user_limit,
    valid_from, valid_until, is_active
) VALUES (
    'LAUNCH15',
    'Free delivery — launch offer, valid for 15 days from activation.',
    'free_delivery', 0,
    0, NULL, 1,
    now(), now() + interval '15 days', true
)
ON CONFLICT (code) DO UPDATE SET
    discount_type  = 'free_delivery',
    discount_value = 0,
    valid_from     = now(),
    valid_until    = now() + interval '15 days',
    is_active      = true;

-- ─── 5. The pricing body: three tiers, flat, and the waiver ───────────────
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
            /* 243: the benefit is the fee, waived below — never a discount on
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

    /* Distance is still measured — the 10 km range check below is
       serviceability, not pricing — but the FEE no longer reads it (243:
       "30 rupees flat for all"). */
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
        RAISE EXCEPTION 'Address outside delivery range (> 10 km)';
    END IF;

    -- 243: the rule, on PAYABLE products (same basis as the old threshold —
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

    /* 243: LAUNCH15 and its kind — a free_delivery promotion waives the fee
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

COMMENT ON FUNCTION public.compute_checkout_pricing(UUID, UUID, TEXT, TEXT, BOOLEAN) IS
    'The only pricing body: quote and order both go through it. 154: WELCOMEFREE waives the fee for an eligible first order. 243: flat three-tier fee (₹30 / ₹15 / free at ₹299 on payable products) and free_delivery promotions (LAUNCH15) waive the fee, reported in delivery_fee_waived_paise.';

COMMIT;
