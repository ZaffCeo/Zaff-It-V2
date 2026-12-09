-- ============================================================================
-- 089 — Rider task transitions: accept and confirm-pickup RPCs
-- ============================================================================
--
-- WHY THIS EXISTS
-- ---------------
-- `apps/mobile/src/features/rider/hooks/useRiderTask.ts` moved a task with a
-- direct PostgREST write:
--
--     supabase.from('delivery_tasks').update({ status: 'accepted' })
--     supabase.from('delivery_tasks').update({ status: 'picked_up', … })
--
-- Migration 005 (`security_hardening`) dropped `delivery_tasks_rider_or_admin_update`
-- and left only `delivery_tasks_admin_update USING (is_admin())`. A rider therefore
-- matches zero rows. `.throwOnError()` does not raise on a zero-row UPDATE, so
-- `acceptOffer()` / `confirmPickup()` returned success while nothing changed, and
-- the task stayed `assigned` on every reload. Found by
-- infrastructure/tests/financial_authority_tamper.sql G3 (2026-12-09); see
-- AUDIT_REPORT.md C-1.
--
-- WHAT THIS DOES
-- --------------
-- Two SECURITY DEFINER functions own the two transitions. They are the only
-- path; the rider table grant stays revoked, so the authority lives in one
-- function with an explicit status allow-list instead of in a row policy that
-- cannot see columns.
--
--   rider_accept_task(p_task_id)      assigned|searching|offered -> accepted
--   rider_confirm_pickup(p_task_id)   accepted|en_route_pickup   -> picked_up
--
-- Rules, in the order they are checked:
--   1. a signed-in user is required;
--   2. `has_role('rider')` is required;
--   3. the task must exist AND be assigned to the caller — one message for both
--      cases, so the function cannot be used to enumerate other riders' tasks;
--   4. the current status must be in the allow-list. Already-done transitions
--      return the current row instead of raising, so a retry after a network
--      timeout is safe;
--   5. `picked_up_at` is set by `now()` on the server. A device with a wrong
--      clock must not be able to backdate a pickup.
--
-- Both functions change `status` (and `picked_up_at`) only. They never write
-- `rider_payout_paise`, `rider_id`, `distance_meters` or a terminal status, so
-- the money authority stays with the allocator and order-lifecycle. The 088
-- column guard is not needed here (a DEFINER function runs as the owner), which
-- is exactly why the allow-list above has to be explicit.
--
-- ROLLBACK
--   DROP FUNCTION IF EXISTS public.rider_accept_task(uuid);
--   DROP FUNCTION IF EXISTS public.rider_confirm_pickup(uuid);
--   Then restore the direct write in useRiderTask.ts, which does not work on
--   the current policies — see C-1. Do not roll back only one side.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Accept an offer
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rider_accept_task(p_task_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $$
DECLARE
    v_uid  uuid := auth.uid();
    v_task public.delivery_tasks%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.has_role('rider') THEN
        RAISE EXCEPTION 'Rider role required' USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT * INTO v_task
      FROM public.delivery_tasks
     WHERE id = p_task_id
       FOR UPDATE;

    /* Same message for "no such task" and "not yours": a rider must not be
     * able to test which task ids exist by reading the error. */
    IF NOT FOUND OR v_task.rider_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Task is not available to you' USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Retry-safe: the same tap twice is not an error.
    IF v_task.status IN ('accepted', 'en_route_pickup') THEN
        RETURN jsonb_build_object(
            'task_id', v_task.id,
            'status', v_task.status,
            'idempotent', true
        );
    END IF;

    IF v_task.status NOT IN ('searching', 'offered', 'assigned') THEN
        RAISE EXCEPTION 'Task is already past acceptance (status: %)', v_task.status
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    UPDATE public.delivery_tasks
       SET status = 'accepted',
           assigned_at = COALESCE(assigned_at, now())
     WHERE id = v_task.id;

    PERFORM public.record_audit_log(
        v_uid, 'rider', 'delivery_task.accepted', 'delivery_tasks', v_task.id,
        jsonb_build_object('status', v_task.status),
        jsonb_build_object('status', 'accepted'),
        jsonb_build_object('order_id', v_task.order_id)
    );

    RETURN jsonb_build_object(
        'task_id', v_task.id,
        'status', 'accepted',
        'idempotent', false
    );
END;
$$;

COMMENT ON FUNCTION public.rider_accept_task(uuid) IS
  'Rider accepts a task assigned to them. The only path from assigned to accepted; '
  'enforces role, ownership and status, and is retry-safe.';

REVOKE ALL ON FUNCTION public.rider_accept_task(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rider_accept_task(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Confirm pickup
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rider_confirm_pickup(p_task_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $$
DECLARE
    v_uid  uuid := auth.uid();
    v_task public.delivery_tasks%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT public.has_role('rider') THEN
        RAISE EXCEPTION 'Rider role required' USING ERRCODE = 'insufficient_privilege';
    END IF;

    SELECT * INTO v_task
      FROM public.delivery_tasks
     WHERE id = p_task_id
       FOR UPDATE;

    IF NOT FOUND OR v_task.rider_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Task is not available to you' USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Retry-safe, and a second tap after the pickup is recorded is harmless.
    IF v_task.status = 'picked_up' THEN
        RETURN jsonb_build_object(
            'task_id', v_task.id,
            'status', v_task.status,
            'picked_up_at', v_task.picked_up_at,
            'idempotent', true
        );
    END IF;

    IF v_task.status NOT IN ('accepted', 'en_route_pickup') THEN
        RAISE EXCEPTION 'Pickup needs an accepted task (status: %)', v_task.status
            USING ERRCODE = 'invalid_parameter_value';
    END IF;

    UPDATE public.delivery_tasks
       SET status = 'picked_up',
           picked_up_at = now()
     WHERE id = v_task.id;

    PERFORM public.record_audit_log(
        v_uid, 'rider', 'delivery_task.picked_up', 'delivery_tasks', v_task.id,
        jsonb_build_object('status', v_task.status),
        jsonb_build_object('status', 'picked_up'),
        jsonb_build_object('order_id', v_task.order_id)
    );

    RETURN jsonb_build_object(
        'task_id', v_task.id,
        'status', 'picked_up',
        'picked_up_at', (SELECT picked_up_at FROM public.delivery_tasks WHERE id = v_task.id),
        'idempotent', false
    );
END;
$$;

COMMENT ON FUNCTION public.rider_confirm_pickup(uuid) IS
  'Rider confirms pickup of an accepted task. Stamps picked_up_at with the server '
  'clock, so a device with a wrong clock cannot backdate a payout dispute.';

REVOKE ALL ON FUNCTION public.rider_confirm_pickup(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rider_confirm_pickup(uuid) TO authenticated;

COMMIT;
