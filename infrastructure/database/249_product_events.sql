-- 249 — the product funnel, where it can be read
--
-- The app's analytics vocabulary (`core/analytics/events.ts`) is eight events and
-- every one of them used to die in an in-memory buffer: nothing installed a sink,
-- so `checkout_started` could not be compared with `order_placed` anywhere except
-- a unit test. A funnel nobody can query is a funnel that does not exist.
--
-- ## Why a second table
--
-- `app_events` (185) is a warn/error *log*: its `level` CHECK says so, admins read
-- it looking for crashes, and it stores a message. Product behaviour is a
-- different shape — an event name and a small JSON payload — so it gets its own
-- table with its own retention rather than widening a CHECK that exists to keep
-- payloads out of the log.
--
-- ## What is stored
--
-- The event name (closed set, mirrored from `EVENT_NAMES` at write time), the
-- payload the client already scrubbed (`track()` redacts phone numbers before
-- this runs, and the 2 KB CHECK stops a caller dumping an order into the row),
-- when the device says it happened, and `auth.uid()` — never a phone, a name, an
-- address or an order id. The same rule migration 185 states, and the id is
-- written by a trigger so the device cannot choose whose funnel it lands in.
--
-- ## Who can write
--
-- A signed-in device, insert-only, its own rows. `anon` gets nothing: this app has
-- no device identity yet, so a guest event has no owner to attach, and an open
-- INSERT policy on an unauthenticated role is a spam target. Guest browsing stays
-- client-side until a device-id scheme exists — stated, not quietly half-done.
--
-- Retention is 90 days: enough for a quarter-over-quarter read, short enough that
-- the table is not a growing disk bill.

CREATE TABLE IF NOT EXISTS public.product_events (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  occurred_at timestamptz,
  name        text NOT NULL CHECK (name IN (
    'app_open', 'view_item', 'add_to_cart', 'search',
    'search_no_results', 'checkout_started', 'order_placed', 'payment_failed'
  )),
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(payload) <= 2048),
  platform    text CHECK (platform IS NULL OR char_length(platform) <= 16),
  build       text CHECK (build IS NULL OR char_length(build) <= 32),
  user_id     uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

/*
 * Attribution is the database's decision, not the device's.
 *
 * A column `DEFAULT auth.uid()` looks right and is not: the default is evaluated
 * as the inserting role, which holds no USAGE on schema `auth`, so the insert
 * fails with a permission error that reads like a policy problem. A `SECURITY
 * DEFINER` trigger runs as the table owner and can read the JWT claim.
 *
 * It also settles the trust question the other way round from a refusal: a client
 * that sends someone else's id is corrected silently rather than losing its event,
 * so a client bug perturbs one row instead of the funnel. The service role, which
 * has no `auth.uid()`, may still insert unattributed rows (jobs, fixtures).
 */
CREATE OR REPLACE FUNCTION public.product_events_attribute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  new.user_id := coalesce(auth.uid(), new.user_id);
  RETURN new;
END
$$;

REVOKE ALL ON FUNCTION public.product_events_attribute() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS product_events_attribute ON public.product_events;
CREATE TRIGGER product_events_attribute
  BEFORE INSERT ON public.product_events
  FOR EACH ROW EXECUTE FUNCTION public.product_events_attribute();

COMMENT ON TABLE public.product_events IS
  'Product funnel (migration 249). Insert-only for a signed-in device, admin-readable.';

CREATE INDEX IF NOT EXISTS product_events_created_at_idx
  ON public.product_events (created_at DESC);
CREATE INDEX IF NOT EXISTS product_events_name_time_idx
  ON public.product_events (name, created_at DESC);

/*
 * Grants before policies, same order as 185: Supabase's default privileges hand
 * `anon` and `authenticated` ALL on a new table, and a grant survives a policy
 * change without appearing in the RLS screen. Strip, then give back.
 */
REVOKE ALL ON public.product_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.product_events_id_seq FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.product_events TO authenticated;
GRANT SELECT ON public.product_events TO authenticated;
GRANT USAGE ON SEQUENCE public.product_events_id_seq TO authenticated;

ALTER TABLE public.product_events ENABLE ROW LEVEL SECURITY;

/* Write-only for a signed-in device: it may add its own row, never read one. */
DROP POLICY IF EXISTS product_events_insert_own ON public.product_events;
CREATE POLICY product_events_insert_own ON public.product_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

/* Admins read the funnel; nobody else does. */
DROP POLICY IF EXISTS product_events_admin_read ON public.product_events;
CREATE POLICY product_events_admin_read ON public.product_events
  FOR SELECT TO authenticated
  USING ((select public.is_admin()));

-- No UPDATE or DELETE policy on purpose: a funnel that can be edited is not one.
-- No SELECT policy for a customer either, which is why the app never asks for the
-- row back: `INSERT ... RETURNING` needs SELECT on the new row and fails here by
-- design, so the sink sends and forgets.

/*
 * Retention: 90 days, service-role only.
 *
 * `REVOKE ... FROM PUBLIC` alone is not enough (221 learned this for
 * app_events_prune): Supabase grants EXECUTE to anon/authenticated explicitly, so
 * both API roles are revoked by name and only the service role keeps it.
 */
CREATE OR REPLACE FUNCTION public.product_events_prune(p_days int DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  removed integer;
BEGIN
  IF p_days < 1 THEN
    RAISE EXCEPTION 'retention must be at least one day';
  END IF;
  DELETE FROM public.product_events
   WHERE created_at < now() - make_interval(days => p_days);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$$;

REVOKE ALL ON FUNCTION public.product_events_prune(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.product_events_prune(int) TO service_role;

/*
 * Daily at 03:40 IST (22:10 UTC) — after the log's own sweep (186), never during
 * the dinner peak. Guarded so local/CI without pg_cron still applies the rest.
 */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('product_events_prune_daily')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'product_events_prune_daily');

    PERFORM cron.schedule(
      'product_events_prune_daily',
      '10 22 * * *',
      $cron$SELECT public.product_events_prune(90);$cron$
    );
  ELSE
    RAISE NOTICE '249: pg_cron not installed — product_events_prune(90) left unscheduled';
  END IF;
END
$$;
