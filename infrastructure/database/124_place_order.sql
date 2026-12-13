-- ============================================================================
-- 124. PLACE ORDER
-- ============================================================================
--
-- The customer app could read orders and never create one: every `orders` access
-- was a SELECT. That is why `reserve_inventory()` — live in production since 121 —
-- was never called. Reserving at checkout is the whole point of the reservation
-- system; without a caller, the last tin of something can be sold twice.
--
-- This migration is the missing caller.
--
-- DESIGN NOTES
--
-- * **One transaction, all or nothing.** Reserving line by line from a client
--   leaves half an order behind when the fourth line is out of stock. The whole
--   function either commits or raises; a caller can never observe a partial order.
--
-- * **Prices come from here, never from the request.** `p_lines` carries only
--   `store_product_id` and `qty`. Everything else is read from `store_products`,
--   because a client that can name its own price is not a client.
--
-- * **The delivery rule is duplicated on purpose.** `packages/shared/src/pricing/
--   deliveryFee.ts` is the copy the app renders; this is the copy that charges. If
--   the two disagree the shopper sees one number and pays another, so both carry
--   the same comment pointing at each other. Change them together.
--
-- * **Tax is zero.** COD means the rider collects exactly `total_paise`; applying
--   a rate quietly is a dispute at the door, not a rounding error.
--
-- * **Idempotent by key.** A double-tapped Pay button must not place two orders.
--   The caller supplies `p_idempotency_key`; the unique constraint on
--   `orders.idempotency_key` does the rest — a replay returns the first order
--   instead of raising.
--
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq;

/*
 * Delivery fee in paise. Mirrors DELIVERY_RULE in shared/pricing/deliveryFee.ts:
 * below ₹199 → ₹30, ₹199–₹298 → ₹15, ₹299 and above → free.
 */
CREATE OR REPLACE FUNCTION public.delivery_fee_for_cart(p_cart_paise INTEGER)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN COALESCE(p_cart_paise, 0) >= 29900 THEN 0
        WHEN COALESCE(p_cart_paise, 0) >= 19900 THEN 1500
        ELSE 3000
    END;
$$;

CREATE OR REPLACE FUNCTION public.place_order(
    p_store_id UUID,
    p_lines JSONB,
    p_address JSONB,
    p_payment_method TEXT DEFAULT 'cod',
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_customer UUID := auth.uid();
    v_existing UUID;
    v_key TEXT := COALESCE(NULLIF(trim(p_idempotency_key), ''), gen_random_uuid()::text);
    v_line JSONB;
    v_sp_id UUID;
    v_qty INTEGER;
    v_count INTEGER := 0;
    v_subtotal INTEGER := 0;
    v_delivery INTEGER;
    v_total INTEGER;
    v_zone UUID;
    v_fulfilment TEXT;
    v_order_id UUID;
    v_order_number TEXT;
    v_reservation JSONB;
    v_reservations JSONB := '[]'::jsonb;
BEGIN
    ---------------------------------------------------------------------- guards
    IF v_customer IS NULL THEN
        RAISE EXCEPTION 'place_order requires an authenticated customer';
    END IF;

    IF p_payment_method NOT IN ('cod', 'razorpay') THEN
        RAISE EXCEPTION 'Unknown payment method: %', p_payment_method;
    END IF;

    IF p_address IS NULL OR jsonb_typeof(p_address) <> 'object' THEN
        RAISE EXCEPTION 'A delivery address snapshot is required';
    END IF;

    IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
        RAISE EXCEPTION 'An order needs at least one line';
    END IF;

    ------------------------------------------------- idempotency, checked first
    SELECT id INTO v_existing
    FROM public.orders
    WHERE idempotency_key = v_key;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'order_id', v_existing,
            'replayed', true
        );
    END IF;

    ------------------------------------------------------- store, zone, shape
    SELECT s.service_zone_id, s.fulfillment_type
    INTO v_zone, v_fulfilment
    FROM public.stores s
    WHERE s.id = p_store_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown store: %', p_store_id;
    END IF;

    /*
     * Pass one: price and check stock. Nothing is written yet, so any failure here
     * costs the shopper a retry on one line rather than a half-reserved cart.
     */
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        v_sp_id := (v_line ->> 'store_product_id')::UUID;
        v_qty := COALESCE((v_line ->> 'qty')::INTEGER, 0);

        IF v_qty <= 0 THEN
            RAISE EXCEPTION 'Line % has a non-positive quantity', v_sp_id;
        END IF;

        -- Locks the row for the rest of the transaction: a second checkout for the
        -- same product waits here instead of reading stale availability.
        PERFORM 1
        FROM public.inventory i
        WHERE i.store_product_id = v_sp_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'NO_INVENTORY:%', v_sp_id;
        END IF;

        IF (SELECT i.available_to_sell FROM public.inventory i WHERE i.store_product_id = v_sp_id) < v_qty THEN
            RAISE EXCEPTION 'OUT_OF_STOCK:%', v_sp_id;
        END IF;

        IF (SELECT sp.max_qty_per_order FROM public.store_products sp WHERE sp.id = v_sp_id) < v_qty THEN
            RAISE EXCEPTION 'ABOVE_MAX_QTY:%', v_sp_id;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM public.store_products sp
            WHERE sp.id = v_sp_id AND sp.store_id = p_store_id AND sp.is_available
        ) THEN
            RAISE EXCEPTION 'NOT_SELLABLE_HERE:%', v_sp_id;
        END IF;

        v_subtotal := v_subtotal + (
            SELECT sp.selling_price_paise * v_qty
            FROM public.store_products sp
            WHERE sp.id = v_sp_id
        );
        v_count := v_count + 1;
    END LOOP;

    v_delivery := public.delivery_fee_for_cart(v_subtotal);
    v_total := v_subtotal + v_delivery;

    ------------------------------------------------------------- the order
    v_order_number := 'Z' || to_char(now(), 'YYMMDD') || '-' ||
        lpad(nextval('public.order_number_seq')::text, 5, '0');

    INSERT INTO public.orders (
        order_number,
        customer_id,
        store_id,
        service_zone_id,
        delivery_address_snapshot,
        fulfillment_type,
        status,
        payment_method,
        subtotal_paise,
        tax_paise,
        delivery_fee_paise,
        total_paise,
        idempotency_key,
        placed_at
    )
    VALUES (
        v_order_number,
        v_customer,
        p_store_id,
        v_zone,
        p_address,
        v_fulfilment,
        'created',
        p_payment_method,
        v_subtotal,
        0,
        v_delivery,
        v_total,
        v_key,
        now()
    )
    RETURNING id INTO v_order_id;

    /*
     * Pass two: item snapshots, then reservations. `reserve_inventory` needs the
     * order id for the immutable movement trail, which is why this cannot happen
     * in pass one.
     */
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        v_sp_id := (v_line ->> 'store_product_id')::UUID;
        v_qty := (v_line ->> 'qty')::INTEGER;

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
        SELECT
            v_order_id,
            sp.id,
            sp.product_id,
            p.name,
            p.unit_label,
            v_qty,
            sp.mrp_paise,
            sp.selling_price_paise,
            0,
            0,
            sp.selling_price_paise * v_qty
        FROM public.store_products sp
        JOIN public.products p ON p.id = sp.product_id
        WHERE sp.id = v_sp_id;

        v_reservation := public.reserve_inventory(
            v_sp_id,
            v_qty,
            v_order_id,
            'checkout:' || v_key
        );
        v_reservations := v_reservations || jsonb_build_array(v_reservation);
    END LOOP;

    RETURN jsonb_build_object(
        'order_id', v_order_id,
        'order_number', v_order_number,
        'subtotal_paise', v_subtotal,
        'delivery_fee_paise', v_delivery,
        'tax_paise', 0,
        'total_paise', v_total,
        'line_count', v_count,
        'reservations', v_reservations,
        'replayed', false
    );
END;
$$;

/*
 * Customers call this; nobody else. The function is SECURITY DEFINER because it
 * writes inventory, which authenticated has no direct grant on.
 */
REVOKE ALL ON FUNCTION public.place_order(UUID, JSONB, JSONB, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_order(UUID, JSONB, JSONB, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.delivery_fee_for_cart(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_fee_for_cart(INTEGER) TO authenticated, service_role;

REVOKE ALL ON SEQUENCE public.order_number_seq FROM PUBLIC, anon, authenticated;
