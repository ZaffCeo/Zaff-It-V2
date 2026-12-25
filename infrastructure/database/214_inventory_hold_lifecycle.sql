-- 214: stock holds must not lapse under a confirmed order.
--
-- Row 14 of the 2026-12-22 scan: `reserve_inventory` (121) set a 15-minute TTL
-- and the expiry sweep released every past-deadline hold, including holds for
-- orders already placed, being packed, or out for delivery. The last unit could
-- be sold twice; a later cancel then failed or released another order's unit.
-- Nothing ever consumed a hold on delivery either, so expiry was quietly doing
-- double duty as the stock deduction.
--
-- Now: new holds live 35 minutes (past the 30-minute payment window in 010);
-- the sweep only expires holds for unpaid/dead orders and consumes holds for
-- delivered ones; and a trigger consumes an order's holds the moment it is
-- delivered. Live orders (placed -> out_for_delivery) keep their holds until
-- cancel releases them or delivery consumes them.
--
-- IMPORTANT — who moves the counters on delivery: `trg_settle_on_delivered`
-- (014, hardened in 021) already deducts on_hand/reserved when an order is
-- delivered; it just never closed the reservation rows, which is why the old
-- sweep later "expired" them and decremented reserved a second time. So the
-- consume paths below only MARK the rows consumed — calling
-- `close_inventory_reservation(..., 'consumed')` here would deduct the unit
-- twice (verified by the backend test: on_hand dropped by 2 for a 1-unit order).

CREATE OR REPLACE FUNCTION public.reserve_inventory(
    p_store_product_id UUID,
    p_qty INTEGER,
    p_order_id UUID DEFAULT NULL,
    p_reason TEXT DEFAULT 'order_reservation'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_inv public.inventory%ROWTYPE;
    v_actor_id UUID := auth.uid();
    v_new_reserved INTEGER;
    v_ttl INTERVAL := interval '35 minutes';
    v_reservation_id UUID;
    v_expires_at TIMESTAMPTZ;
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

    IF v_inv.available_to_sell < p_qty THEN
        RAISE EXCEPTION 'Insufficient stock for store_product_id %: available %, requested %',
            p_store_product_id, v_inv.available_to_sell, p_qty;
    END IF;

    v_new_reserved := v_inv.reserved_qty + p_qty;
    v_expires_at := now() + v_ttl;

    UPDATE public.inventory
    SET reserved_qty = v_new_reserved,
        updated_at = now()
    WHERE id = v_inv.id;

    INSERT INTO public.inventory_movements (
        inventory_id,
        store_product_id,
        order_id,
        movement_type,
        qty_delta,
        on_hand_after,
        reserved_after,
        reason,
        actor_id
    )
    VALUES (
        v_inv.id,
        p_store_product_id,
        p_order_id,
        'reserve',
        -p_qty,
        v_inv.on_hand_qty,
        v_new_reserved,
        p_reason,
        v_actor_id
    );

    INSERT INTO public.inventory_reservations (
        store_product_id,
        store_id,
        order_id,
        qty,
        expires_at,
        reason
    )
    VALUES (
        p_store_product_id,
        v_inv.store_id,
        p_order_id,
        p_qty,
        v_expires_at,
        p_reason
    )
    RETURNING id INTO v_reservation_id;

    PERFORM public.record_audit_log(
        v_actor_id,
        'system',
        'inventory.reserve',
        'inventory',
        v_inv.id,
        jsonb_build_object('reserved_qty', v_inv.reserved_qty, 'available_to_sell', v_inv.available_to_sell),
        jsonb_build_object('reserved_qty', v_new_reserved, 'available_to_sell', v_inv.on_hand_qty - v_new_reserved),
        jsonb_build_object('order_id', p_order_id, 'qty', p_qty, 'reservation_id', v_reservation_id)
    );

    RETURN jsonb_build_object(
        'inventory_id', v_inv.id,
        'store_product_id', p_store_product_id,
        'reservation_id', v_reservation_id,
        'expires_at', v_expires_at,
        'on_hand_qty', v_inv.on_hand_qty,
        'reserved_qty', v_new_reserved,
        'available_to_sell', v_inv.on_hand_qty - v_new_reserved
    );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_inventory(UUID, INTEGER, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_inventory(UUID, INTEGER, UUID, TEXT) TO service_role;


-- ---------------------------------------------------------------------------
-- Sweep: expire the unpaid/dead, consume the delivered, never touch the live.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_inventory_reservations(
    p_limit INTEGER DEFAULT 500
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_row RECORD;
    v_expired INTEGER := 0;
    v_qty_released INTEGER := 0;
    v_batch INTEGER := LEAST(GREATEST(COALESCE(p_limit, 500), 1), 5000);
BEGIN
    FOR v_row IN
        SELECT r.id, o.status AS order_status
        FROM public.inventory_reservations r
        LEFT JOIN public.orders o ON o.id = r.order_id
        WHERE r.state = 'held'
          AND r.expires_at <= now()
          AND (
                r.order_id IS NULL
                OR o.id IS NULL
                OR o.status IN ('created', 'payment_pending', 'cancelled', 'refund_pending', 'refunded', 'delivered')
              )
        ORDER BY r.expires_at
        LIMIT v_batch
        FOR UPDATE OF r SKIP LOCKED
    LOOP
        IF v_row.order_status = 'delivered' THEN
            -- Counters already settled by trg_settle_on_delivered (014/021);
            -- only the hold row is still open. Mark it, never move stock again.
            UPDATE public.inventory_reservations
            SET state = 'consumed', closed_at = now()
            WHERE id = v_row.id;
        ELSE
            PERFORM public.close_inventory_reservation(v_row.id, 'expired');
        END IF;
        v_expired := v_expired + 1;
    END LOOP;

    SELECT COALESCE(SUM(qty), 0)::INTEGER
    INTO v_qty_released
    FROM public.inventory_reservations
    WHERE state = 'expired'
      AND closed_at >= now() - interval '1 minute';

    RETURN jsonb_build_object('expired', v_expired, 'qty_released_last_minute', v_qty_released);
END;
$$;

REVOKE ALL ON FUNCTION public.expire_inventory_reservations(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_inventory_reservations(INTEGER) TO service_role;

-- ---------------------------------------------------------------------------
-- Delivery closes the order's holds in the same transaction as the status.
-- Rows are only marked consumed: trg_settle_on_delivered (014/021) deducts
-- on_hand/reserved itself, so close_inventory_reservation('consumed') here
-- would deduct every unit twice.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_orders_consume_inventory_on_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    IF new.status is distinct from 'delivered' then
        RETURN new;
    END IF;

    UPDATE public.inventory_reservations
    SET state = 'consumed', closed_at = now()
    WHERE order_id = new.id
      AND state = 'held';

    RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_consume_inventory_on_delivery ON public.orders;
CREATE TRIGGER trg_orders_consume_inventory_on_delivery
    AFTER UPDATE OF status ON public.orders
    FOR EACH ROW
    WHEN (old.status IS DISTINCT FROM new.status)
    EXECUTE FUNCTION public.trg_orders_consume_inventory_on_delivery();

REVOKE ALL ON FUNCTION public.trg_orders_consume_inventory_on_delivery() FROM PUBLIC, anon, authenticated;
