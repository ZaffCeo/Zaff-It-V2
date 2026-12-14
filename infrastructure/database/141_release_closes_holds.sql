-- ============================================================================
-- 141 · Releasing stock must close its hold
--
-- ── THE BUG ───────────────────────────────────────────────────────────────
-- 121 gave every reserved unit an owner and a deadline: `reserve_inventory`
-- writes an `inventory_reservations` row and `close_inventory_reservation` is the
-- only function that retires one. But the function every cancellation path calls
-- — `release_inventory` (003) — predates the ledger and still does what it always
-- did: decrement `inventory.reserved_qty` and write a movement.
--
-- So a release left its hold `held` forever, and the two sides of the ledger
-- disagreed from that moment on:
--
--     reserved_qty 0     holds 1        ← inventory_reservation_drift()
--
-- Worse than cosmetic: the row is still `held` and still past `expires_at`, so
-- the next minute's `expire_inventory_reservations` (pg_cron, every minute) picks
-- it up and releases the same unit **again**. `close_inventory_reservation`
-- clamps at zero, so nothing goes negative — it just takes a unit away from
-- whoever is holding it now. On a shelf with one unit left that is the difference
-- between an honest "out of stock" and an order that cannot be fulfilled.
--
-- Six call sites were affected: the cancellation RPC (003), the payment-window
-- sweeper (010), the wallet-refund cancel (025), the client-write guard's
-- cancel (091), the refund/return executor (093) and the merchant cancel (138).
-- Fixing the function fixes all six without touching any of them.
--
-- ── WHAT IT DOES NOW ──────────────────────────────────────────────────────
-- `release_inventory` closes the holds that the release pays for — oldest
-- deadline first, restricted to the order when one is named — and only falls
-- back to the raw decrement for stock reserved before the ledger existed
-- (or for a hold larger than the release, which is split so the invariant holds
-- to the unit).
--
-- Signature, return shape, error text and grant are unchanged: this is a fix,
-- not a redesign.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.release_inventory(
    p_store_product_id UUID,
    p_qty INTEGER,
    p_order_id UUID DEFAULT NULL,
    p_reason TEXT DEFAULT 'order_cancellation'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_inv public.inventory%ROWTYPE;
    v_actor_id UUID := auth.uid();
    v_remaining INTEGER := p_qty;
    v_hold RECORD;
    v_new_reserved INTEGER;
    v_closed_holds INTEGER := 0;
BEGIN
    IF p_qty IS NULL OR p_qty <= 0 THEN
        RAISE EXCEPTION 'Quantity must be positive';
    END IF;

    SELECT *
    INTO v_inv
    FROM public.inventory
    WHERE store_product_id = p_store_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inventory record not found for store_product_id %', p_store_product_id;
    END IF;

    IF v_inv.reserved_qty < p_qty THEN
        RAISE EXCEPTION 'Cannot release % units when only % reserved for store_product_id %',
            p_qty, v_inv.reserved_qty, p_store_product_id;
    END IF;

    -- -------------------------------------------------------------------
    -- 1. Retire the holds this release is paying for.
    --    `close_inventory_reservation` does the reserved_qty arithmetic,
    --    the movement row and the audit entry, so there is still one place
    --    that knows how a hold ends.
    -- -------------------------------------------------------------------
    FOR v_hold IN
        SELECT id, qty
        FROM public.inventory_reservations
        WHERE store_product_id = p_store_product_id
          AND state = 'held'
          AND (p_order_id IS NULL OR order_id = p_order_id)
        ORDER BY expires_at, created_at
        FOR UPDATE
    LOOP
        EXIT WHEN v_remaining <= 0;

        IF v_hold.qty <= v_remaining THEN
            PERFORM public.close_inventory_reservation(v_hold.id, 'released');
            v_remaining := v_remaining - v_hold.qty;
            v_closed_holds := v_closed_holds + 1;
        ELSE
            /*
             * The hold is bigger than the release: shrink it, then release the
             * difference the same way a closed hold would. Never leave a hold
             * open for units that are no longer reserved.
             */
            UPDATE public.inventory_reservations
            SET qty = qty - v_remaining
            WHERE id = v_hold.id;

            UPDATE public.inventory
            SET reserved_qty = reserved_qty - v_remaining,
                updated_at = now()
            WHERE id = v_inv.id;

            INSERT INTO public.inventory_movements (
                inventory_id, store_product_id, order_id, movement_type,
                qty_delta, on_hand_after, reserved_after, reason, actor_id
            )
            VALUES (
                v_inv.id, p_store_product_id, p_order_id, 'release',
                v_remaining, v_inv.on_hand_qty,
                v_inv.reserved_qty - v_remaining, p_reason, v_actor_id
            );

            v_remaining := 0;
        END IF;
    END LOOP;

    -- -------------------------------------------------------------------
    -- 2. Legacy stock: `reserved_qty` raised before holds existed (or by a
    --    direct write) has no row to close. Decrement it the old way and say so
    --    in the movement's reason, so a drifted line is visible, not silent.
    -- -------------------------------------------------------------------
    IF v_remaining > 0 THEN
        SELECT * INTO v_inv
        FROM public.inventory
        WHERE store_product_id = p_store_product_id
        FOR UPDATE;

        -- Cannot exceed what is actually reserved: a concurrent release may have
        -- taken part of it since the validation above.
        v_remaining := LEAST(v_remaining, v_inv.reserved_qty);

        IF v_remaining > 0 THEN
            UPDATE public.inventory
            SET reserved_qty = reserved_qty - v_remaining,
                updated_at = now()
            WHERE id = v_inv.id;

            INSERT INTO public.inventory_movements (
                inventory_id, store_product_id, order_id, movement_type,
                qty_delta, on_hand_after, reserved_after, reason, actor_id
            )
            VALUES (
                v_inv.id, p_store_product_id, p_order_id, 'release',
                v_remaining, v_inv.on_hand_qty,
                v_inv.reserved_qty - v_remaining,
                p_reason || ' (no open hold)', v_actor_id
            );

            PERFORM public.record_audit_log(
                v_actor_id,
                'system',
                'inventory.release',
                'inventory',
                v_inv.id,
                jsonb_build_object('reserved_qty', v_inv.reserved_qty, 'available_to_sell', v_inv.available_to_sell),
                jsonb_build_object(
                    'reserved_qty', v_inv.reserved_qty - v_remaining,
                    'available_to_sell', v_inv.on_hand_qty - (v_inv.reserved_qty - v_remaining)
                ),
                jsonb_build_object('order_id', p_order_id, 'qty', v_remaining, 'no_open_hold', true)
            );
        END IF;
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory
    WHERE store_product_id = p_store_product_id;

    v_new_reserved := v_inv.reserved_qty;

    RETURN jsonb_build_object(
        'inventory_id', v_inv.id,
        'store_product_id', p_store_product_id,
        'on_hand_qty', v_inv.on_hand_qty,
        'reserved_qty', v_new_reserved,
        'available_to_sell', v_inv.on_hand_qty - v_new_reserved,
        'closed_holds', v_closed_holds
    );
END;
$$;

REVOKE ALL ON FUNCTION public.release_inventory(UUID, INTEGER, UUID, TEXT) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.release_inventory(UUID, INTEGER, UUID, TEXT) IS
    'Releases reserved stock AND closes the holds that paid for it (141). Before this, six cancellation paths left `held` rows behind, and the sweeper released the same unit twice.';
