-- ============================================================================
-- 121. INVENTORY RESERVATION EXPIRY
--
-- The bug this closes: `reserve_inventory` has always been atomic (SELECT ...
-- FOR UPDATE, stock checked under the lock), but a reservation had no end. An
-- abandoned checkout left `reserved_qty` raised forever — the unit was neither
-- sellable nor on hand, and nothing in the schema could ever release it.
--
-- This migration does four things:
--   1. a ledger of holds, so every unit of `reserved_qty` has an owner and a
--      deadline;
--   2. `reserve_inventory` replaced in place — same signature, same callers in
--      003/044 now create a hold, so every existing checkout path gets expiry
--      without touching those files;
--   3. a sweep that releases expired holds, safe to run concurrently
--      (FOR UPDATE SKIP LOCKED);
--   4. an invariant query: sum of held rows must equal `inventory.reserved_qty`.
--
-- Deliberately NOT pushed to production here. The file lands first, the sweep is
-- exercised against PGlite (`npm run test:sql`), and prod gets it only as part of
-- the reviewed deployment in docs/production/schema-drift.md.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. The hold ledger
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.inventory_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
    qty INTEGER NOT NULL CHECK (qty > 0),
    state TEXT NOT NULL DEFAULT 'held' CHECK (state IN ('held', 'consumed', 'released', 'expired')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at TIMESTAMPTZ,
    reason TEXT,
    -- state and closed_at cannot disagree: a closed hold always has a timestamp,
    -- an open one never does.
    CONSTRAINT inventory_reservations_closed_shape CHECK (
        (state = 'held' AND closed_at IS NULL) OR (state <> 'held' AND closed_at IS NOT NULL)
    )
);

-- The sweep only ever looks at held rows ordered by deadline; a partial index
-- keeps that scan tiny no matter how much history accumulates.
CREATE INDEX IF NOT EXISTS idx_inv_reservations_held_expiry
    ON public.inventory_reservations (expires_at)
    WHERE state = 'held';

CREATE INDEX IF NOT EXISTS idx_inv_reservations_store_product
    ON public.inventory_reservations (store_product_id, state);

CREATE INDEX IF NOT EXISTS idx_inv_reservations_order
    ON public.inventory_reservations (order_id)
    WHERE order_id IS NOT NULL;

ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;

-- A customer may see the holds on their own orders (so the app can honestly say
-- "your stock is held for 12 more minutes"). Nothing else: every write goes
-- through a SECURITY DEFINER function.
DROP POLICY IF EXISTS inventory_reservations_select_own_order ON public.inventory_reservations;
CREATE POLICY inventory_reservations_select_own_order
    ON public.inventory_reservations
    FOR SELECT
    TO authenticated
    USING (
        order_id IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = inventory_reservations.order_id
              AND o.customer_id = auth.uid()
        )
    );

-- ---------------------------------------------------------------------------
-- 2. `reserve_inventory`, replaced in place
--
-- Signature is unchanged, so the checkout RPCs in 003 and 044 need no edit.
-- Behaviour is unchanged except that a hold row is written in the same
-- transaction, and the return payload gains `reservation_id` / `expires_at`.
-- ---------------------------------------------------------------------------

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
    v_ttl INTERVAL := interval '15 minutes';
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

-- ---------------------------------------------------------------------------
-- 3. Close a hold — release (abandoned/cancelled) or consume (order confirmed)
--
-- Both are idempotent: closing an already-closed hold changes nothing and
-- returns the hold as it stands, because a retried webhook must not release
-- stock twice.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.close_inventory_reservation(
    p_reservation_id UUID,
    p_outcome TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_res public.inventory_reservations%ROWTYPE;
    v_inv public.inventory%ROWTYPE;
    v_new_reserved INTEGER;
    v_new_on_hand INTEGER;
    v_actor_id UUID := auth.uid();
BEGIN
    IF p_outcome NOT IN ('released', 'consumed', 'expired') THEN
        RAISE EXCEPTION 'Unknown reservation outcome: %', p_outcome;
    END IF;

    SELECT * INTO v_res
    FROM public.inventory_reservations
    WHERE id = p_reservation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation % not found', p_reservation_id;
    END IF;

    IF v_res.state <> 'held' THEN
        RETURN jsonb_build_object(
            'reservation_id', v_res.id,
            'state', v_res.state,
            'changed', false
        );
    END IF;

    SELECT * INTO v_inv
    FROM public.inventory
    WHERE store_product_id = v_res.store_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
        -- The store product was deleted underneath us; close the hold anyway so
        -- the ledger stays consistent.
        UPDATE public.inventory_reservations
        SET state = p_outcome, closed_at = now()
        WHERE id = v_res.id;

        RETURN jsonb_build_object('reservation_id', v_res.id, 'state', p_outcome, 'changed', true);
    END IF;

    v_new_reserved := GREATEST(v_inv.reserved_qty - v_res.qty, 0);
    v_new_on_hand := v_inv.on_hand_qty;

    IF p_outcome = 'consumed' THEN
        -- The goods left the shelf: the reservation becomes a real deduction.
        v_new_on_hand := GREATEST(v_inv.on_hand_qty - v_res.qty, 0);
    END IF;

    UPDATE public.inventory
    SET reserved_qty = v_new_reserved,
        on_hand_qty = v_new_on_hand,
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
        v_res.store_product_id,
        v_res.order_id,
        CASE WHEN p_outcome = 'consumed' THEN 'deduct' ELSE 'release' END,
        CASE WHEN p_outcome = 'consumed' THEN -v_res.qty ELSE v_res.qty END,
        v_new_on_hand,
        v_new_reserved,
        'reservation_' || p_outcome,
        v_actor_id
    );

    UPDATE public.inventory_reservations
    SET state = p_outcome, closed_at = now()
    WHERE id = v_res.id;

    RETURN jsonb_build_object(
        'reservation_id', v_res.id,
        'state', p_outcome,
        'changed', true,
        'on_hand_qty', v_new_on_hand,
        'reserved_qty', v_new_reserved
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. The sweep
--
-- Runs from pg_cron in production and from the test harness locally. Batched and
-- SKIP LOCKED so two workers never fight; safe to run every minute.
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
        SELECT id
        FROM public.inventory_reservations
        WHERE state = 'held'
          AND expires_at <= now()
        ORDER BY expires_at
        LIMIT v_batch
        FOR UPDATE SKIP LOCKED
    LOOP
        PERFORM public.close_inventory_reservation(v_row.id, 'expired');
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

-- ---------------------------------------------------------------------------
-- 5. The invariant
--
-- Empty result = ledger and stock agree. Anything returned is a real bug: a
-- unit of `reserved_qty` with no hold behind it (leaked forever) or a hold with
-- no reservation behind it.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.inventory_reservation_drift()
RETURNS TABLE (
    store_product_id UUID,
    reserved_qty INTEGER,
    held_qty BIGINT,
    difference BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT
        i.store_product_id,
        i.reserved_qty,
        COALESCE(SUM(r.qty) FILTER (WHERE r.state = 'held'), 0)::BIGINT AS held_qty,
        (i.reserved_qty - COALESCE(SUM(r.qty) FILTER (WHERE r.state = 'held'), 0))::BIGINT AS difference
    FROM public.inventory i
    LEFT JOIN public.inventory_reservations r
        ON r.store_product_id = i.store_product_id
    GROUP BY i.store_product_id, i.reserved_qty
    HAVING i.reserved_qty <> COALESCE(SUM(r.qty) FILTER (WHERE r.state = 'held'), 0);
$$;

-- ---------------------------------------------------------------------------
-- 6. Backfill pre-existing leaked stock
--
-- Every stock line already carrying a `reserved_qty` has no hold behind it,
-- because holds did not exist. Those units have been stuck since whenever the
-- checkout was abandoned. Give each one a short-lived hold so the first sweep
-- returns them to sale, and record that it came from the backfill, not a live
-- checkout.
-- ---------------------------------------------------------------------------

INSERT INTO public.inventory_reservations (store_product_id, store_id, qty, expires_at, reason)
SELECT i.store_product_id, i.store_id, i.reserved_qty, now() + interval '10 minutes', 'legacy_backfill'
FROM public.inventory i
WHERE i.reserved_qty > 0
  AND NOT EXISTS (
      SELECT 1 FROM public.inventory_reservations r
      WHERE r.store_product_id = i.store_product_id
        AND r.state = 'held'
  );

-- ---------------------------------------------------------------------------
-- 7. Grants — functions only, no table access
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.inventory_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inventory_reservations TO authenticated;

REVOKE ALL ON FUNCTION public.close_inventory_reservation(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_inventory_reservations(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inventory_reservation_drift() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_inventory_reservation(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_inventory_reservations(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.inventory_reservation_drift() TO service_role;

-- Schedule the sweep when pg_cron is actually present. PGlite has no pg_cron,
-- so the guard is not decorative — without it this file fails locally.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule(
            'expire_inventory_reservations',
            '* * * * *',
            $cron$SELECT public.expire_inventory_reservations(500);$cron$
        );
    END IF;
EXCEPTION WHEN undefined_table OR undefined_function THEN
    -- cron schema absent (local harness): the function is still callable by hand.
    NULL;
END $$;
