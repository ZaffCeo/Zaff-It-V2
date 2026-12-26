-- 250 — the funnel, as a number an admin can read
--
-- 249 made the events land. Landing is not reading: `product_events` has an
-- admin-only SELECT policy but no shape, and the question the table exists for —
-- "how many started checkout, how many placed an order, per day?" — is a GROUP BY
-- every reader would write slightly differently (UTC or IST, which days count,
-- whether empty days appear). One function, one answer.
--
--   * Days are IST, because that is the day the shop trades in. A count that flips
--     at 05:30 IST is a count nobody trusts.
--   * The window is closed to 1..90 days (default 7) so a caller cannot ask for a
--     year and scan the table in the request path.
--   * A day with no events is absent, not a zero row. The funnel is drawn from the
--     days that exist; inventing rows would make a quiet day look like a bug.
--
-- `SECURITY DEFINER` bypasses RLS, so the admin check is *inside* the function.
-- Without it this would be a public read of every customer's funnel, with the
-- policy above doing nothing. Grants go to `authenticated` (the gate is the role
-- check, not the grant) and to `service_role` for reporting jobs; `anon` gets
-- nothing.

CREATE OR REPLACE FUNCTION public.admin_funnel_daily(p_days int DEFAULT 7)
RETURNS TABLE (day date, event_name text, events bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_days int := least(greatest(coalesce(p_days, 7), 1), 90);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT (e.created_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
           e.name AS event_name,
           count(*)::bigint AS events
      FROM public.product_events e
     WHERE e.created_at >= now() - make_interval(days => v_days)
     GROUP BY 1, 2
     ORDER BY 1 DESC, 2 ASC;
END
$$;

COMMENT ON FUNCTION public.admin_funnel_daily(int) IS
  'Per-day, per-event counts in IST for admins (migration 250). Window clamped to 1..90 days.';

REVOKE ALL ON FUNCTION public.admin_funnel_daily(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_funnel_daily(int) TO authenticated, service_role;
