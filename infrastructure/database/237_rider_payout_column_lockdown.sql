-- 237_rider_payout_column_lockdown.sql
-- S-8 (SECURITY_FINDINGS.md): rider economics visible to customers.
--
-- `delivery_tasks_select_scoped` (002_rls_policies.sql) lets the order's
-- customer SELECT the whole task row — including rider_payout_paise, the
-- rider's per-delivery earnings. Not a payment control, but it discloses
-- rider economics to every customer who opens their tracking screen.
--
-- Correction (the finding's own prescription — customer-safe surface, payout
-- moved behind a scoped door):
--   * authenticated keeps row-level RLS exactly as today, but its column
--     privileges on delivery_tasks exclude rider_payout_paise. Customers,
--     merchants, riders and admins can still read every other column
--     (status, escalation, rider_id, ...) directly.
--   * The payout itself is reachable only through rider_task_payout(), a
--     SECURITY DEFINER RPC scoped to the task's own rider (or an admin).
--     Everyone else gets NULL — no existence leak, no value leak.
--   * my_rider_earnings() (032) already aggregates the payout server-side
--     for the rider dashboard and is unaffected.
--
-- Rollback: grant select on public.delivery_tasks to authenticated;
-- drop function public.rider_task_payout(uuid);
-- (Column-level grants are additive to a table-level grant; revoking the
-- table grant alone is what removes the column.)

REVOKE SELECT ON public.delivery_tasks FROM authenticated;

DO $$
DECLARE
  v_cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'delivery_tasks'
    AND column_name <> 'rider_payout_paise';
  EXECUTE format(
    'GRANT SELECT (%s) ON public.delivery_tasks TO authenticated', v_cols);
END $$;

CREATE OR REPLACE FUNCTION public.rider_task_payout(p_task_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
  SELECT dt.rider_payout_paise
  FROM public.delivery_tasks dt
  WHERE dt.id = p_task_id
    AND (dt.rider_id = auth.uid() OR public.is_admin());
$function$;

REVOKE ALL ON FUNCTION public.rider_task_payout(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rider_task_payout(uuid) TO authenticated;
