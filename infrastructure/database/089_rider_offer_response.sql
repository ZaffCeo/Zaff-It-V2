-- ============================================================================
-- 089_rider_offer_response.sql
-- A rider can accept or decline an offer — through the database, not around it
-- ============================================================================
--
-- ── THE THREE PROBLEMS THIS FIXES AT ONCE ───────────────────────────────────
--
-- 1. **There is no accept or decline.** An offer arrives with a 45-second
--    countdown and one button. If the rider is already carrying something, or
--    the shop is across town, or their bike is out of fuel, the only move is to
--    let it expire. The audit calls this §6.7.
--
-- 2. **The accept that exists CANNOT WORK.** `useRiderTask.acceptOffer` does
--
--        supabase.from('delivery_tasks').update({ status: 'accepted' })
--
--    and `005_security_hardening.sql:53` dropped the only policy that allowed a
--    rider to UPDATE `delivery_tasks`. What remains is
--    `delivery_tasks_admin_update` (admins only). PostgREST updates that match
--    no permitting policy affect zero rows and return no error, so the rider's
--    accept appears to succeed and changes nothing:
--
--        .update(...)  →  204, []                      (rows affected: 0)
--        feed.reload() →  still 'assigned'             (the countdown continues)
--
--    A silent no-op on a button labelled "Accept" is worse than a disabled
--    button, and it is the reason this migration is a pair: the RPC below AND
--    the hook rewrite that calls it.
--
-- 3. **`accepted` has never been written by anything.** The column CHECK allows
--    it, `auto_assign_delivery_task` stops at `assigned`, and no RPC or edge
--    function sets it. So `delivery_tasks.status = 'accepted'` — a state the
--    constraint, the dispatch queries and the rider screen all believe in — was
--    unreachable. After this migration it is the state a rider moves the task
--    into, and declining moves it back to `unassigned`, which is what "the offer
--    returns to the pool" means concretely.
--
-- ── WHY A SECURITY DEFINER RPC AND NOT A WIDER POLICY ───────────────────────
--
-- The obvious shortcut is to recreate `delivery_tasks_rider_or_admin_update`
-- from 002. That grants a rider UPDATE on their row, which means `status` of
-- their choosing: `delivered` without a handover, straight past the OTP vault
-- (`delivery_handover_otps`, deny-all, 005), straight past `record_delivery_failure`.
-- The policy was dropped for that reason and it must stay dropped.
--
-- A definer function is the opposite shape: the rider names an INTENT
-- ('accept' / 'decline'), and the transition it produces is fixed here — one
-- row, one known previous status, one known next status, RLS untouched. The
-- rider never gains write access to the table; they gain a verb.
--
-- ── WHAT DECLINE DOES, AND WHY IT IS NOT A CANCELLATION ─────────────────────
--
-- `status = 'unassigned'`, `rider_id = NULL`, `assigned_at = NULL`. The order
-- is untouched and stays `ready_for_pickup`, so the allocator can offer it to
-- the next rider. A decline is a rider saying "not me"; it is never a customer
-- losing their order, and this function has no path that can cancel one.
--
-- The declined rider is then skipped by `auto_assign_delivery_task` for that
-- task via `delivery_offer_declines`. Without it, decline is theatre: the
-- allocator's scoring is "most recently located / lowest active count", so the
-- same rider is the top candidate on the very next sweep and the offer comes
-- straight back. The row is per (task, rider), so a rider who declines one
-- order is still eligible for every other order in the pool.
--
-- ── ROLLBACK ────────────────────────────────────────────────────────────────
--   DROP FUNCTION IF EXISTS public.respond_to_delivery_offer(uuid, text);
--   DROP FUNCTION IF EXISTS public.auto_assign_delivery_task(uuid);  -- re-run 062e
--   DROP TABLE IF EXISTS public.delivery_offer_declines;
-- ============================================================================

-- ── 1. The decline ledger ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.delivery_offer_declines (
    task_id    UUID NOT NULL REFERENCES public.delivery_tasks(id) ON DELETE CASCADE,
    rider_id   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    declined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (task_id, rider_id)
);

/*
 * Internal bookkeeping. No client reads this table: the rider learns their
 * decline worked from the offer disappearing, and the allocator reads it inside
 * a definer function. RLS on with no policy is the correct shape for that
 * ("deny-all by design"), which `check-db-invariants` wants listed in
 * INTERNAL_ONLY — it is.
 */
ALTER TABLE public.delivery_offer_declines ENABLE ROW LEVEL SECURITY;

/*
 * A new table in `public` inherits Supabase's default privileges, which grant
 * ALL to anon and authenticated. RLS with no policy already makes that inert —
 * but "inert because of a second control" is not the same as "not granted", and
 * a future policy added in a hurry would light up a write path nobody meant to
 * open. The grants are removed explicitly.
 */
REVOKE ALL ON TABLE public.delivery_offer_declines FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_delivery_offer_declines_rider
    ON public.delivery_offer_declines (rider_id);

COMMENT ON TABLE public.delivery_offer_declines IS
    'Per (task, rider) refusal log. Read only by auto_assign_delivery_task to skip a rider who already said no to this specific task. Deny-all RLS: written only by respond_to_delivery_offer.';

-- ── 2. The rider's verb ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.respond_to_delivery_offer(
    p_task_id UUID,
    p_intent  TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = 'public', 'auth'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_task    public.delivery_tasks%ROWTYPE;
    v_intent  TEXT := lower(btrim(coalesce(p_intent, '')));
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF NOT public.has_role('rider') THEN
        RAISE EXCEPTION 'Rider role required';
    END IF;
    IF v_intent NOT IN ('accept', 'decline') THEN
        RAISE EXCEPTION 'invalid_intent: % (expected accept|decline)', p_intent;
    END IF;

    /* FOR UPDATE: two taps, or a tap racing the allocator's re-offer, must not
     * both read 'assigned' and then write different things. */
    SELECT * INTO v_task FROM public.delivery_tasks WHERE id = p_task_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'delivery task % not found', p_task_id;
    END IF;

    /*
     * ── ACCEPT ──
     * `assigned` or `accepted` → `accepted`. Re-accepting is idempotent: a rider
     * whose tap timed out and who taps again should not get an error for already
     * having succeeded.
     */
    IF v_intent = 'accept' THEN
        IF v_task.rider_id IS DISTINCT FROM v_user_id THEN
            RAISE EXCEPTION 'not_your_offer: task is assigned to another rider';
        END IF;
        IF v_task.status = 'accepted' THEN
            RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'idempotent', true);
        END IF;
        IF v_task.status <> 'assigned' THEN
            RAISE EXCEPTION 'offer_not_acceptable: task is %', v_task.status;
        END IF;

        UPDATE public.delivery_tasks
        SET status = 'accepted',
            updated_at = now()
        WHERE id = v_task.id;

        PERFORM public.record_audit_log(
            v_user_id,
            'rider',
            'delivery.accept_offer',
            'delivery_tasks',
            v_task.id,
            jsonb_build_object('status', v_task.status, 'rider_id', v_task.rider_id),
            jsonb_build_object('status', 'accepted', 'rider_id', v_user_id),
            jsonb_build_object('order_id', v_task.order_id)
        );

        RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'idempotent', false);
    END IF;

    /*
     * ── DECLINE ──
     * Only an unstarted offer. Once the rider has picked goods up, "decline" is
     * not a thing that exists: the parcel is in their custody and the honest
     * path is `record_delivery_failure` (order-lifecycle), which is a different
     * function with a different consequence. Refusing here rather than quietly
     * unassigning is what keeps custody meaningful.
     *
     * Written as an explicit branch, not a fall-through from accept: the accept
     * arm ends in RETURN, so falling through would work today and would silently
     * become "accept continues into decline" the first time someone adds a step
     * after the accept RETURN.
     */
    IF v_intent <> 'decline' THEN
        RAISE EXCEPTION 'invalid_intent: %', v_intent;
    END IF;
    IF v_task.rider_id IS DISTINCT FROM v_user_id THEN
        RAISE EXCEPTION 'not_your_offer: task is assigned to another rider';
    END IF;
    IF v_task.status NOT IN ('assigned', 'accepted') THEN
        RAISE EXCEPTION 'offer_not_declinable: task is % (custody already taken; record a delivery failure instead)', v_task.status;
    END IF;

    INSERT INTO public.delivery_offer_declines (task_id, rider_id, declined_at)
    VALUES (v_task.id, v_user_id, now())
    ON CONFLICT (task_id, rider_id) DO UPDATE
        SET declined_at = now();

    UPDATE public.delivery_tasks
    SET status = 'unassigned',
        rider_id = NULL,
        assigned_at = NULL,
        updated_at = now()
    WHERE id = v_task.id;

    /*
     * The order status is deliberately NOT touched. It stays `ready_for_pickup`
     * so the next sweep can assign another rider; moving it back to `preparing`
     * or to `cancelled` would both be wrong, and the second would lose the sale.
     */

    PERFORM public.record_audit_log(
        v_user_id,
        'rider',
        'delivery.decline_offer',
        'delivery_tasks',
        v_task.id,
        jsonb_build_object('status', v_task.status, 'rider_id', v_task.rider_id),
        jsonb_build_object('status', 'unassigned', 'rider_id', NULL),
        jsonb_build_object('order_id', v_task.order_id)
    );

    RETURN jsonb_build_object('ok', true, 'status', 'unassigned', 'returned_to_pool', true);
END;
$function$;

-- Revoke AFTER the create (a CREATE resets the ACL), then state the grant.
REVOKE ALL ON FUNCTION public.respond_to_delivery_offer(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_delivery_offer(UUID, TEXT) TO authenticated;

COMMENT ON FUNCTION public.respond_to_delivery_offer(UUID, TEXT) IS
    'The only rider write path to delivery_tasks. intent: accept (assigned→accepted, idempotent) | decline (assigned|accepted→unassigned + rider_id NULL, returns the task to the pool and records the refusal so the allocator skips this rider for this task).';

-- ── 3. The allocator must skip a rider who already declined ─────────────────
-- 062e's v4 body is reused in full; the only change is the first-candidate
-- query gaining `and not exists (... delivery_offer_declines ...)`.
CREATE OR REPLACE FUNCTION public.auto_assign_delivery_task(p_task_id uuid)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_task public.delivery_tasks%ROWTYPE;
  v_rider uuid;
BEGIN
  SELECT * INTO v_task FROM public.delivery_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'delivery task % not found', p_task_id;
  END IF;
  IF v_task.status <> 'unassigned' OR v_task.rider_id IS NOT NULL THEN
    RETURN jsonb_build_object('assigned', false, 'reason', 'already_assigned');
  END IF;

  -- primary: on-duty rider, no SOS exclusion for this task, holding NOTHING
  -- active, and has not already declined THIS task (089).
  SELECT ur.user_id INTO v_rider
  FROM public.user_roles ur
  WHERE ur.role = 'rider' AND ur.is_active
    AND NOT public.rider_has_overdue_cod(ur.user_id)
    AND EXISTS (
      SELECT 1 FROM public.rider_duty_state ds
      WHERE ds.rider_id = ur.user_id AND ds.is_on_duty
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.rider_sos_events e
      WHERE e.delivery_task_id = v_task.id
        AND e.rider_id = ur.user_id
        AND e.handover_outcome = 'released_to_pool'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_offer_declines d
      WHERE d.task_id = v_task.id
        AND d.rider_id = ur.user_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_tasks dt
      WHERE dt.rider_id = ur.user_id
        AND dt.status IN ('assigned', 'accepted', 'arrived_store', 'picked_up', 'arrived_customer')
    )
  ORDER BY (
    SELECT max(rl.recorded_at) FROM public.rider_locations rl
    WHERE rl.rider_id = ur.user_id AND rl.recorded_at >= now() - interval '30 minutes'
  ) DESC NULLS LAST
  LIMIT 1;

  -- fallback (last resort): on-duty, custody-free, SOS-excluded and
  -- decline-excluded riders skipped; paper-task holders still eligible but
  -- ranked by active-task count.
  IF v_rider IS NULL THEN
    SELECT ur.user_id INTO v_rider
    FROM public.user_roles ur
    WHERE ur.role = 'rider' AND ur.is_active
      AND NOT public.rider_has_overdue_cod(ur.user_id)
      AND EXISTS (
        SELECT 1 FROM public.rider_duty_state ds
        WHERE ds.rider_id = ur.user_id AND ds.is_on_duty
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.rider_sos_events e
        WHERE e.delivery_task_id = v_task.id
          AND e.rider_id = ur.user_id
          AND e.handover_outcome = 'released_to_pool'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.delivery_offer_declines d
        WHERE d.task_id = v_task.id
          AND d.rider_id = ur.user_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.delivery_tasks dt
        WHERE dt.rider_id = ur.user_id
          AND dt.status IN ('picked_up', 'arrived_customer')
      )
    ORDER BY (
      SELECT count(*) FROM public.delivery_tasks dt
      WHERE dt.rider_id = ur.user_id
        AND dt.status IN ('assigned', 'accepted', 'arrived_store', 'picked_up', 'arrived_customer')
    ) ASC,
    (
      SELECT max(rl.recorded_at) FROM public.rider_locations rl
      WHERE rl.rider_id = ur.user_id
    ) DESC NULLS LAST
    LIMIT 1;
  END IF;

  IF v_rider IS NULL THEN
    RETURN jsonb_build_object('assigned', false, 'reason', 'no_riders_available');
  END IF;

  UPDATE public.delivery_tasks
  SET rider_id = v_rider,
      status = 'assigned',
      assigned_at = now(),
      updated_at = now()
  WHERE id = v_task.id;

  UPDATE public.orders
  SET status = 'rider_assigned'
  WHERE id = v_task.order_id AND status = 'ready_for_pickup';

  PERFORM public.record_audit_log(
    NULL,
    'system',
    'delivery.auto_assign',
    'delivery_tasks',
    v_task.id,
    jsonb_build_object('rider_id', v_task.rider_id, 'status', v_task.status),
    jsonb_build_object('rider_id', v_rider, 'status', 'assigned'),
    jsonb_build_object('order_id', v_task.order_id)
  );

  RETURN jsonb_build_object('assigned', true, 'rider_id', v_rider, 'task_id', v_task.id);
END;
$function$;

/*
 * `auto_assign_delivery_task` is called from the order-lifecycle EDGE FUNCTION
 * with the service-role client (it is not reachable from the app), so its grant
 * stays where 062e put it. Re-issuing it here by accident would open a system
 * function to the API, so the grants are asserted rather than restated.
 */
REVOKE ALL ON FUNCTION public.auto_assign_delivery_task(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_assign_delivery_task(uuid) TO service_role;
