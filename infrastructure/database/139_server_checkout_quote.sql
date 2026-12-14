-- ============================================================================
-- 139 · A server-side checkout quote, and a price the customer agreed to
--
-- ── WHAT WAS MISSING ──────────────────────────────────────────────────────
-- The money engine was already server-priced: the app sends product ids and
-- quantities, and `create_checkout_order` reads `store_products`, `inventory`,
-- `service_zones`, `promotions` and the coin ledger to produce the bill. Nothing
-- in the schema let a client submit a price, a fee or a total.
--
-- What did not exist is the step between *seeing* a price and *being charged*
-- one. `cart-preview` computes a display total in TypeScript; the order is
-- priced later, in SQL, from tables that may have moved in between. When they
-- disagree the customer is charged a number they never saw:
--
--     preview  ₹199  →  "free delivery over ₹199"
--     minutes later: a price edit, a coin spend elsewhere, a promo hitting its
--     cap  →  ₹224  →  the app shows a celebration for an order that cost more
--
-- 133 has been shadow-logging exactly this drift for weeks. Logging it does not
-- stop it. `create_checkout_order` now requires the customer to have been
-- *quoted* the amount it is about to charge, and refuses — with the new
-- breakdown attached — when those two numbers disagree.
--
-- ── WHAT THIS MIGRATION ADDS ──────────────────────────────────────────────
--   1. `checkout_quotes` — a server-priced, expiring, immutable quote. Its
--      breakdown is frozen at issue time; the customer's app can render it and
--      nothing in the client can edit it.
--   2. `compute_checkout_pricing` — ONE pricing body. The quote and the order
--      call the same function, so "the quote said ₹X" and "the order charged ₹X"
--      are the same arithmetic, not two implementations that agree today.
--   3. `create_checkout_quote` — issues a quote (id, expiry, per-line breakdown).
--   4. `create_checkout_order` — accepts `p_quote_id`, verifies ownership,
--      expiry, single use and intent, then compares money. A difference raises
--      `PRICE_CHANGED:<json>` and **no order is written**: the whole transaction
--      rolls back, including the promo increment and the coin redemption that
--      came before the comparison. There is no path that silently charges more.
--   5. `orders.payment_state` — payment and fulfilment are now separate columns
--      with separate owners. `status` is the fulfilment lifecycle (placed →
--      delivered); `payment_state` is derived from `payments` by trigger and
--      cannot be set by a client or by the checkout RPC.
--   6. `order_items.sku_snapshot` — the SKU as it was sold. `products.sku` is
--      editable today; a re-SKU'd product would rewrite history otherwise.
--
-- ── WHAT THIS MIGRATION DELIBERATELY DOES NOT DO ──────────────────────────
--   · It does not touch the reservation ledger (121). Holds, expiry, release and
--     the drift invariant already work; the quote does not reserve, the order
--     does, exactly as before.
--   · It does not change a single fee value. ₹5/₹10 handling, the ₹199 free
--     delivery threshold and the 10% coin cap are read from the same tables and
--     the same expressions as 045. Only their *location* moved.
--   · It does not make `p_quote_id` mandatory. Callers that cannot quote (an old
--     app build, the seller-side flows) keep working; they simply do not get the
--     price-change guarantee. Making it mandatory is a one-line change once the
--     shipped app always quotes.
--   · It does not touch `place_order` (124). That dead-but-reachable second
--     checkout is finding D1 in the audit and is removed by its own migration.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Payment state is not fulfilment state
-- ---------------------------------------------------------------------------

/*
 * `orders.status` answers "where is my order" and is owned by the fulfilment
 * flows (merchant accept, rider pickup, delivery). Payment is a different
 * question with a different owner (`payments`, written by the Razorpay webhook
 * after HMAC verification and by the COD collection flow).
 *
 * Keeping them apart is not cosmetic: the audit's §4 S1 hole was a merchant
 * writing `status='delivered'` on an unpaid order and collecting a settlement.
 * A single column cannot express "delivered but unpaid" — which is precisely the
 * state that fraud wants to create.
 */
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS payment_state TEXT NOT NULL DEFAULT 'unpaid';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'orders_payment_state_check'
          AND conrelid = 'public.orders'::regclass
    ) THEN
        ALTER TABLE public.orders
            ADD CONSTRAINT orders_payment_state_check
            CHECK (payment_state IN ('unpaid', 'paid', 'failed', 'refund_pending', 'refunded'));
    END IF;
END $$;

/* Backfill from the ledger that already holds the truth. Anything unknown is
 * left as 'unpaid' — the safe direction: an unpaid order blocks settlement,
 * a wrongly-paid one releases money. */
UPDATE public.orders o
SET payment_state = CASE p.status
        WHEN 'captured' THEN 'paid'
        WHEN 'failed' THEN 'failed'
        WHEN 'refund_pending' THEN 'refund_pending'
        WHEN 'refunded' THEN 'refunded'
        ELSE 'unpaid'
    END
FROM public.payments p
WHERE p.order_id = o.id
  AND o.payment_state IS DISTINCT FROM (CASE p.status
        WHEN 'captured' THEN 'paid'
        WHEN 'failed' THEN 'failed'
        WHEN 'refund_pending' THEN 'refund_pending'
        WHEN 'refunded' THEN 'refunded'
        ELSE 'unpaid'
    END);

/*
 * One trigger, one mapping, so `payments` stays the only writer of payment
 * truth. SECURITY DEFINER because the write must succeed no matter which role
 * caused the payment transition, and because `guard_orders_client_write` (138)
 * refuses order writes from `authenticated`/`anon` — this function is the server.
 */
CREATE OR REPLACE FUNCTION public.sync_order_payment_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_state TEXT;
BEGIN
    v_state := CASE NEW.status
        WHEN 'captured' THEN 'paid'
        WHEN 'failed' THEN 'failed'
        WHEN 'refund_pending' THEN 'refund_pending'
        WHEN 'refunded' THEN 'refunded'
        ELSE 'unpaid'
    END;

    UPDATE public.orders o
    SET payment_state = v_state
    WHERE o.id = NEW.order_id
      AND o.payment_state IS DISTINCT FROM v_state;

    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_order_payment_state() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sync_order_payment_state ON public.payments;
CREATE TRIGGER trg_sync_order_payment_state
    AFTER INSERT OR UPDATE OF status ON public.payments
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_order_payment_state();

COMMENT ON COLUMN public.orders.payment_state IS
    'Derived from payments.status by trg_sync_order_payment_state. Fulfilment lives in orders.status; the two must never collapse into one column (see 139).';

-- ---------------------------------------------------------------------------
-- 2. The SKU as it was sold
-- ---------------------------------------------------------------------------

ALTER TABLE public.order_items
    ADD COLUMN IF NOT EXISTS sku_snapshot TEXT;

UPDATE public.order_items oi
SET sku_snapshot = p.sku
FROM public.products p
WHERE p.id = oi.product_id
  AND oi.sku_snapshot IS NULL;

COMMENT ON COLUMN public.order_items.sku_snapshot IS
    'products.sku at the time of sale. products.sku is editable; a historical invoice must not change when it does.';

-- ---------------------------------------------------------------------------
-- 3. The quote ledger
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.checkout_quotes (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    store_id       UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    address_id     UUID NOT NULL REFERENCES public.addresses(id) ON DELETE CASCADE,
    payment_method TEXT NOT NULL CHECK (payment_method IN ('razorpay', 'cod')),
    coupon_code    TEXT,
    use_wallet     BOOLEAN NOT NULL DEFAULT FALSE,
    items          JSONB NOT NULL,
    breakdown      JSONB NOT NULL,
    lines_hash     TEXT NOT NULL,
    total_paise    INTEGER NOT NULL CHECK (total_paise >= 0),
    issued_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at     TIMESTAMPTZ NOT NULL,
    consumed_at    TIMESTAMPTZ,
    order_id       UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    /* A quote is either open or spent; half-state is a bug, so it is a rule. */
    CONSTRAINT checkout_quotes_consumed_shape CHECK (
        (consumed_at IS NULL AND order_id IS NULL)
        OR (consumed_at IS NOT NULL AND order_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_checkout_quotes_customer_open
    ON public.checkout_quotes (customer_id, expires_at)
    WHERE consumed_at IS NULL;

ALTER TABLE public.checkout_quotes ENABLE ROW LEVEL SECURITY;

/* Read your own quotes (the app shows "held until 14:32"). No INSERT/UPDATE/
 * DELETE policy exists and none is granted: every write is a SECURITY DEFINER
 * function. A quote a client could edit is not a quote. */
DROP POLICY IF EXISTS checkout_quotes_select_own ON public.checkout_quotes;
CREATE POLICY checkout_quotes_select_own
    ON public.checkout_quotes
    FOR SELECT
    TO authenticated
    USING (customer_id = auth.uid());

REVOKE ALL ON public.checkout_quotes FROM anon, authenticated;
GRANT SELECT ON public.checkout_quotes TO authenticated;

COMMENT ON TABLE public.checkout_quotes IS
    'Server-priced, expiring checkout quotes. Prices are frozen at issue time; create_checkout_order refuses to charge anything else without the customer re-confirming.';

-- ---------------------------------------------------------------------------
-- 4. Staging: the cart must hold exactly what was requested
-- ---------------------------------------------------------------------------

/*
 * Both the quote and the order rebuild the cart's lines from the request, inside
 * the same transaction that prices them (the AUDIT B1 fix, preserved). Doing it
 * in one place means a quote can never describe a different basket than the one
 * it will be charged for.
 */
CREATE OR REPLACE FUNCTION public.stage_cart_items_for_checkout(
    p_cart_id UUID,
    p_items   JSONB DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user  UUID := auth.uid();
    v_store UUID;
    v_n     INTEGER;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT store_id INTO v_store
    FROM public.carts
    WHERE id = p_cart_id
      AND user_id = v_user
      AND status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active cart not found';
    END IF;

    IF p_items IS NOT NULL THEN
        DELETE FROM public.cart_items WHERE cart_id = p_cart_id;

        INSERT INTO public.cart_items (cart_id, store_product_id, qty)
        SELECT p_cart_id, sp.id, (elem->>'quantity')::INT
        FROM jsonb_array_elements(p_items) AS elem
        JOIN public.store_products sp
          ON sp.product_id = (elem->>'product_id')::UUID
         AND sp.store_id = v_store
        WHERE (elem->>'quantity')::INT > 0;

        SELECT count(*) INTO v_n FROM public.cart_items WHERE cart_id = p_cart_id;
        IF v_n <> (SELECT count(*) FROM jsonb_array_elements(p_items)) THEN
            RAISE EXCEPTION 'One or more items are not available at this store';
        END IF;
    END IF;

    RETURN (SELECT count(*) FROM public.cart_items WHERE cart_id = p_cart_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.stage_cart_items_for_checkout(UUID, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.stage_cart_items_for_checkout(UUID, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. ONE pricing body
-- ---------------------------------------------------------------------------

/*
 * Every amount the customer will be charged is computed here and nowhere else:
 * line prices and GST-inclusive tax, the coupon, the coin redemption cap, the
 * delivery tiers, the handling tiers and the total.
 *
 * The bodies below are 045's, moved — not rewritten. Same expressions, same
 * order of operations, same exception text (the Edge Function maps those
 * strings to HTTP codes). What changed is who calls it: `create_checkout_quote`
 * to promise, `create_checkout_order` to charge. It returns the priced lines and
 * a hash of them, which is what lets the quote comparison be exact instead of
 * "close enough".
 *
 * It writes nothing. Promo usage counters and coin redemption happen in the
 * order, after the quote has been compared — so a refusal leaves no trace.
 */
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
        'handling_fee_paise', v_handling_fee_paise,
        'total_paise', v_total_paise,
        'free_delivery_threshold_paise', v_zone.free_delivery_threshold_paise,
        'launch_free_delivery', v_zone.launch_free_delivery
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.compute_checkout_pricing(UUID, UUID, TEXT, TEXT, BOOLEAN) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.compute_checkout_pricing(UUID, UUID, TEXT, TEXT, BOOLEAN) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Issue a quote
-- ---------------------------------------------------------------------------

/*
 * Fifteen minutes: long enough to switch a payment app and come back, short
 * enough that a quote cannot outlive a flash sale's price. Expiry is enforced by
 * `create_checkout_order`, not by a background job — a sweep that is late is a
 * sweep that charged yesterday's price.
 *
 * The cart is created on demand (same upsert the Edge Function does) so a quote
 * can be requested before the first checkout, and it is staged from `p_items` so
 * the quote describes exactly the basket the client is showing.
 */
CREATE OR REPLACE FUNCTION public.create_checkout_quote(
    p_store_id       UUID,
    p_address_id     UUID,
    p_payment_method TEXT,
    p_coupon_code    TEXT DEFAULT NULL,
    p_use_wallet     BOOLEAN DEFAULT FALSE,
    p_items          JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_user   UUID := auth.uid();
    v_cart   UUID;
    v_pricing JSONB;
    v_id     UUID;
    v_ttl    INTERVAL := INTERVAL '15 minutes';
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_payment_method NOT IN ('razorpay', 'cod') THEN
        RAISE EXCEPTION 'Invalid payment_method: %', p_payment_method;
    END IF;

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Cart is empty';
    END IF;

    /* Same upsert the Edge Function performs — including `status`, so a cart
     * converted by a previous order becomes the active basket again instead of
     * being handed back in a state staging will refuse. */
    INSERT INTO public.carts (user_id, store_id, status)
    VALUES (v_user, p_store_id, 'active')
    ON CONFLICT (user_id, store_id) DO UPDATE
        SET status = 'active', updated_at = now()
    RETURNING id INTO v_cart;

    PERFORM public.stage_cart_items_for_checkout(v_cart, p_items);

    v_pricing := public.compute_checkout_pricing(
        v_cart, p_address_id, p_payment_method, p_coupon_code, p_use_wallet
    );

    INSERT INTO public.checkout_quotes (
        customer_id, store_id, address_id, payment_method, coupon_code,
        use_wallet, items, breakdown, lines_hash, total_paise, expires_at
    )
    VALUES (
        v_user,
        (v_pricing->>'store_id')::UUID,
        p_address_id,
        p_payment_method,
        v_pricing->>'coupon_code',
        COALESCE(p_use_wallet, FALSE),
        p_items,
        v_pricing,
        v_pricing->>'lines_hash',
        (v_pricing->>'total_paise')::INTEGER,
        now() + v_ttl
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'quote_id', v_id,
        'expires_at', now() + v_ttl,
        'expires_in_seconds', EXTRACT(EPOCH FROM v_ttl)::INTEGER,
        'store_id', (v_pricing->>'store_id')::UUID,
        'payment_method', p_payment_method,
        'total_paise', (v_pricing->>'total_paise')::INTEGER,
        'subtotal_paise', (v_pricing->>'subtotal_paise')::INTEGER,
        'tax_paise', (v_pricing->>'tax_paise')::INTEGER,
        'discount_paise', (v_pricing->>'discount_paise')::INTEGER,
        'coupon_code', v_pricing->>'coupon_code',
        'wallet_coins', (v_pricing->>'wallet_coins')::INTEGER,
        'wallet_discount_paise', (v_pricing->>'wallet_discount_paise')::INTEGER,
        'delivery_fee_paise', (v_pricing->>'delivery_fee_paise')::INTEGER,
        'handling_fee_paise', (v_pricing->>'handling_fee_paise')::INTEGER,
        'is_pro', (v_pricing->>'is_pro')::BOOLEAN,
        'lines', v_pricing->'lines'
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_checkout_quote(UUID, UUID, TEXT, TEXT, BOOLEAN, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_checkout_quote(UUID, UUID, TEXT, TEXT, BOOLEAN, JSONB) TO authenticated;

COMMENT ON FUNCTION public.create_checkout_quote(UUID, UUID, TEXT, TEXT, BOOLEAN, JSONB) IS
    'Issues a server-priced quote with a 15-minute life. Pass the id to create_checkout_order; a changed price then requires the customer to confirm.';

-- ---------------------------------------------------------------------------
-- 7. The order, now priced by the same function and bound to a quote
-- ---------------------------------------------------------------------------

-- The 7-argument definition cannot coexist with the new one: PostgREST resolves
-- named arguments and would find two candidates.
DROP FUNCTION IF EXISTS public.create_checkout_order(UUID, UUID, TEXT, TEXT, TEXT, BOOLEAN, JSONB);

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

COMMENT ON FUNCTION public.create_checkout_order(UUID, UUID, TEXT, TEXT, TEXT, BOOLEAN, JSONB, UUID, TEXT) IS
    'The only order writer. Prices via compute_checkout_pricing, refuses to charge anything other than the quoted amount without a re-quote (PRICE_CHANGED), and never trusts a client-supplied price.';
