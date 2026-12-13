-- ============================================================================
-- ROLLBACK FOR 121–123
--
-- NOT in infrastructure/database/ on purpose: anything in that directory is applied
-- in filename order by sql-local and by `supabase db push`, and this file starts by
-- dropping the table 121 creates. A rollback that runs automatically is a data loss
-- button, so it lives outside the migration directory and is run by hand.
--
-- Not a migration to apply. This is the escape hatch for the batch that goes to
-- production without a Supabase backup (Free plan has none; see
-- docs/production/db-change-runbook.md). Run it only if 121–123 misbehave.
--
-- What each rollback would undo:
--   123  RLS enabled on every public table  → NOT rolled back. Leaving RLS on is
--        strictly safer than turning it off; the tables it fixed were readable by
--        any authenticated client. There is no scenario where reverting this helps.
--   122  ledger detectors                  → dropped below. They are read-only
--        functions; dropping them loses diagnosis, not data.
--   121  inventory holds                   → the ledger table is dropped and
--        `reserve_inventory` is restored to the definition in 003. Stock released
--        by the sweep is NOT re-held: a released hold means the unit is sellable,
--        and re-reserving it would fabricate demand.
--
-- Before running this, take a dump (Actions → "DB backup (free tier)" → Run).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 121: remove the hold ledger and restore the original reserve_inventory.
--
-- The original body lives in infrastructure/database/003_atomic_rpcs.sql; it is
-- reproduced here so this file works on its own, in an emergency, without the
-- repository's migration order.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.close_inventory_reservation(UUID, TEXT);
DROP FUNCTION IF EXISTS public.expire_inventory_reservations(INTEGER);
DROP FUNCTION IF EXISTS public.inventory_reservation_drift();

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('expire_inventory_reservations');
    END IF;
EXCEPTION WHEN undefined_table OR undefined_function THEN
    NULL;
END $$;

DROP TABLE IF EXISTS public.inventory_reservations;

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
BEGIN
    IF p_qty IS NULL OR p_qty <= 0 THEN
        RAISE EXCEPTION 'Quantity must be positive';
    END IF;

    SELECT * INTO v_inv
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

    UPDATE public.inventory
    SET reserved_qty = v_new_reserved
    WHERE id = v_inv.id;

    INSERT INTO public.inventory_movements (
        inventory_id, store_product_id, order_id, movement_type,
        qty_delta, on_hand_after, reserved_after, reason, actor_id
    )
    VALUES (
        v_inv.id, p_store_product_id, p_order_id, 'reserve',
        -p_qty, v_inv.on_hand_qty, v_new_reserved, p_reason, v_actor_id
    );

    PERFORM public.record_audit_log(
        v_actor_id,
        'system',
        'inventory.reserve',
        'inventory',
        v_inv.id,
        jsonb_build_object('reserved_qty', v_inv.reserved_qty, 'available_to_sell', v_inv.available_to_sell),
        jsonb_build_object('reserved_qty', v_new_reserved, 'available_to_sell', v_inv.on_hand_qty - v_new_reserved),
        jsonb_build_object('order_id', p_order_id, 'qty', p_qty)
    );

    RETURN jsonb_build_object(
        'inventory_id', v_inv.id,
        'store_product_id', p_store_product_id,
        'on_hand_qty', v_inv.on_hand_qty,
        'reserved_qty', v_new_reserved,
        'available_to_sell', v_inv.on_hand_qty - v_new_reserved
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 122: drop the ledger detectors
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.ledger_health();
DROP FUNCTION IF EXISTS public.seller_payable_paise(UUID);
DROP FUNCTION IF EXISTS public.settlement_ledger_breaks();
DROP FUNCTION IF EXISTS public.wallet_ledger_breaks();
DROP FUNCTION IF EXISTS public.wallet_balance_from_ledger(UUID);

COMMIT;

-- ---------------------------------------------------------------------------
-- What this does NOT fix
--
-- If 121 was live long enough for the sweep to release a legacy hold, that stock
-- is already sellable. Reverting cannot know which units were genuinely wanted by
-- a customer mid-checkout. The correct remedy is a stock count, not a rollback —
-- which is why 121 ships with a 10-minute backfill window and a drift query.
-- ---------------------------------------------------------------------------
