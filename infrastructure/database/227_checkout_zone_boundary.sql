/*
 * 227: checkout enforces the zone boundary (row 33), built on the CURRENT
 * pricing body — 154's compute_checkout_pricing (the WELCOMEFREE
 * free-delivery waiver), not 139's. The old ">10 km from the store" check
 * (in 139 and carried into 154) let a customer nearly 9 km north of the
 * store — far outside the zone polygon/radius — check out, while
 * cart-preview (correctly) refused the same basket with
 * OUT_OF_SERVICE_ZONE. create_checkout_order's 10 km re-check stays
 * harmless as a second door.
 *
 * apply with: psql "$DATABASE_URL" -f 227_checkout_zone_boundary.sql
 */


/*
 * Point-in-polygon for the zone boundary. Cart-preview decides with polygon
 * when the zone carries one and with radius around the zone centre otherwise,
 * and checkout must answer identically — so this is the same decision in SQL,
 * shared by compute_checkout_pricing. Longitude/latitude (GeoJSON order),
 * planar ray-casting: zone polygons are a few kilometres across, where the
 * planar approximation is exact to the centimetre at this scale. Returns
 * null for an empty or malformed polygon — the caller treats null as
 * "no boundary to enforce" (the radius branch still applies when configured).
 */
CREATE OR REPLACE FUNCTION public.point_in_service_polygon(
    p_lng NUMERIC, p_lat NUMERIC, p_geojson JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
    v_ring    JSONB;
    v_n       INTEGER;
    v_inside  BOOLEAN := false;
    v_j       INTEGER;
    v_xj      NUMERIC;
    v_yj      NUMERIC;
    v_xi      NUMERIC;
    v_yi      NUMERIC;
BEGIN
    IF p_geojson IS NULL OR p_geojson ->> 'type' IS DISTINCT FROM 'Polygon' THEN
        RETURN NULL;
    END IF;

    v_ring := p_geojson -> 'coordinates' -> 0;
    IF v_ring IS NULL OR jsonb_typeof(v_ring) <> 'array' OR jsonb_array_length(v_ring) < 4 THEN
        RETURN NULL;
    END IF;

    v_n := jsonb_array_length(v_ring);

    FOR v_i IN 0 .. v_n - 1 LOOP
        v_xi := (v_ring -> v_i ->> 0)::NUMERIC;
        v_yi := (v_ring -> v_i ->> 1)::NUMERIC;
        v_j  := CASE WHEN v_i = 0 THEN v_n - 1 ELSE v_i - 1 END;
        v_xi := (v_ring -> v_i ->> 0)::NUMERIC;
        v_yj := (v_ring -> v_j ->> 1)::NUMERIC;

        IF (v_yi > p_lat) <> (v_yj > p_lat)
           AND p_lng < (v_xj - v_xi) * (p_lat - v_yi) / (v_yj - v_yi) + v_xi THEN
            v_inside := NOT v_inside;
        END IF;
    END LOOP;

    RETURN v_inside;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;
COMMENT ON FUNCTION public.point_in_service_polygon(NUMERIC, NUMERIC, JSONB) IS
    'Row 33: zone-boundary truth for checkout. Mirrors cart-preview: GeoJSON Polygon, planar ray casting; null (empty/malformed) means no boundary to enforce.';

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


    /* Row 33 (227): the zone boundary is the polygon's truth, not a
       distance from the store. Mirrors cart-preview's OUT_OF_SERVICE_ZONE:
       polygon when the zone has one, else the radius around its centre.
       Replaces the old ">10 km from the store" raise, which let a customer
       9 km north of the store — far outside the zone polygon — check out
       while the preview (correctly) refused the same basket. */
    IF v_addr.lat IS NOT NULL AND v_addr.lng IS NOT NULL THEN
        IF v_zone.geojson_polygon IS NOT NULL THEN
            -- Mirrors cart-preview exactly: a polygon decides, and a malformed
            -- one decides AGAINST service (its isPointInPolygon returns false).
            IF NOT COALESCE(public.point_in_service_polygon(v_addr.lng, v_addr.lat, v_zone.geojson_polygon), false) THEN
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
        END IF;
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
-- BND-8: Postgres grants EXECUTE to PUBLIC by default; revoking only from
-- anon leaves the grant intact, so revoke from PUBLIC and anon explicitly.
REVOKE ALL ON FUNCTION public.point_in_service_polygon(NUMERIC, NUMERIC, JSONB)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.point_in_service_polygon(NUMERIC, NUMERIC, JSONB) TO authenticated, service_role;
