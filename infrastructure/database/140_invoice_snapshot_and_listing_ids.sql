-- ============================================================================
-- 140 · The snapshot an invoice needs, and the listing id the app may send
--
-- Two small, independent gaps left by the audit against the checkout spec:
--
-- ── 1. GST classification had no taxable value ────────────────────────────
-- `order_items` stored `line_total_paise` (GST-inclusive) and `tax_paise`, but
-- not the value the tax was charged on. Every invoice needs it, every GST return
-- needs it, and it is the one number a CA asks for first. It is derivable
-- (`line_total - tax`) — and that is exactly why it must be stored: a derived
-- figure is a figure two pieces of code can disagree about, and the line row is
-- the immutable record. Generated, so no writer can set it wrong and no existing
-- row needs a backfill script: Postgres computes it for the 11 orders already
-- there.
--
-- ── 2. A cart line is a *listing*, not a product ──────────────────────────
-- The spec says the app may send "seller listing ID". It could only send a
-- product id, which the server resolved against the cart's store. That works
-- while every product has one listing in the zone, and breaks the moment the
-- same product is listed twice (a second price band, a different pack size at
-- the same shop). `stage_cart_items_for_checkout` now accepts either, resolves
-- it against the store, and refuses a listing that belongs to somebody else —
-- which is the check that makes the field safe to add.
--
-- Deliberately NOT added: `store_id` on `order_items`. The order header already
-- carries it, orders are single-store (see `SERVER_AUTHORITATIVE_MONEY.md` §7),
-- and a column that must always equal `orders.store_id` is a second truth.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. taxable value, computed by the database
-- ---------------------------------------------------------------------------

ALTER TABLE public.order_items
    ADD COLUMN IF NOT EXISTS taxable_value_paise INTEGER
        GENERATED ALWAYS AS (line_total_paise - tax_paise) STORED;

COMMENT ON COLUMN public.order_items.taxable_value_paise IS
    'line_total_paise - tax_paise (GST-inclusive prices). Generated: the invoice''s taxable value is the same number the order was costed with, not a recalculation.';

-- ---------------------------------------------------------------------------
-- 2. staging accepts a listing id
-- ---------------------------------------------------------------------------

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
        /*
         * Every requested line must resolve to a listing of THIS store — by
         * `store_product_id` when the caller sent one, otherwise by `product_id`.
         * Checked before anything is deleted, so a bad line cannot empty a cart
         * that the customer is still looking at.
         */
        IF EXISTS (
            SELECT 1
            FROM jsonb_array_elements(p_items) AS elem
            WHERE (elem->>'quantity')::INT > 0
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.store_products sp
                  WHERE sp.store_id = v_store
                    AND (
                        (nullif(elem->>'store_product_id', '') IS NOT NULL
                         AND sp.id = (elem->>'store_product_id')::UUID)
                        OR
                        (nullif(elem->>'store_product_id', '') IS NULL
                         AND sp.product_id = (elem->>'product_id')::UUID)
                    )
              )
        ) THEN
            RAISE EXCEPTION 'One or more items are not available at this store';
        END IF;

        DELETE FROM public.cart_items WHERE cart_id = p_cart_id;

        /* Lines that resolve to the same listing are one line, with the
         * quantities added — the cart's unique key says a listing appears once. */
        WITH resolved AS (
            SELECT sp.id AS store_product_id, (elem->>'quantity')::INT AS qty
            FROM jsonb_array_elements(p_items) AS elem
            JOIN public.store_products sp
              ON sp.store_id = v_store
             AND (
                 (nullif(elem->>'store_product_id', '') IS NOT NULL
                  AND sp.id = (elem->>'store_product_id')::UUID)
                 OR
                 (nullif(elem->>'store_product_id', '') IS NULL
                  AND sp.product_id = (elem->>'product_id')::UUID)
             )
            WHERE (elem->>'quantity')::INT > 0
        )
        INSERT INTO public.cart_items (cart_id, store_product_id, qty)
        SELECT p_cart_id, store_product_id, SUM(qty)::INT
        FROM resolved
        GROUP BY store_product_id;
    END IF;

    SELECT count(*) INTO v_n FROM public.cart_items WHERE cart_id = p_cart_id;
    RETURN v_n;
END;
$function$;

REVOKE ALL ON FUNCTION public.stage_cart_items_for_checkout(UUID, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.stage_cart_items_for_checkout(UUID, JSONB) TO authenticated;

COMMENT ON FUNCTION public.stage_cart_items_for_checkout(UUID, JSONB) IS
    'Rebuilds the cart from the request inside the pricing transaction. Accepts {store_product_id|product_id, quantity}; the listing must belong to the cart''s store.';

-- ---------------------------------------------------------------------------
-- 3. One-time invariant check, so a silent mismatch cannot ship
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    v_bad INTEGER;
BEGIN
    SELECT count(*) INTO v_bad
    FROM public.order_items
    WHERE taxable_value_paise IS DISTINCT FROM (line_total_paise - tax_paise);

    IF v_bad > 0 THEN
        RAISE EXCEPTION 'order_items taxable_value_paise disagrees on % row(s)', v_bad;
    END IF;
END $$;
