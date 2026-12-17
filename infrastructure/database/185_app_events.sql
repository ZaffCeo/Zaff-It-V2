-- 185 — our own error/event log
--
-- Tier 1 of `docs/INFRA_WE_OWN.md`: the app already has a logger seam
-- (`core/logging/logger.ts`) that scrubs and prints. Printing is not observation —
-- when a customer says "kuch nahi hua", nobody can look. A third-party SDK would
-- answer it, and would also send our customers' data to someone else's servers.
--
-- So: one table, our database, RLS.
--
-- ## What is stored
--
-- level, a short code, the screen, a build fingerprint, and a *scrubbed* message.
-- Never a phone number, an address, a token or an order payload — the logger's
-- scrubber runs before the row is written, and this table adds a CHECK on length so a
-- caller cannot dump a payload into it by accident.
--
-- ## Who can read it
--
-- Admins only. A customer's device can *write* (that is the point) and can never read
-- back — not even its own rows, which would let a modified client enumerate codes.

CREATE TABLE IF NOT EXISTS public.app_events (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  level       text        NOT NULL CHECK (level IN ('warn', 'error')),
  code        text        NOT NULL CHECK (char_length(code) BETWEEN 1 AND 64),
  screen      text        CHECK (screen IS NULL OR char_length(screen) <= 64),
  build       text        CHECK (build IS NULL OR char_length(build) <= 32),
  message     text        NOT NULL CHECK (char_length(message) <= 500),
  user_id     uuid        REFERENCES auth.users (id) ON DELETE SET NULL,
  platform    text        CHECK (platform IS NULL OR char_length(platform) <= 16)
);

COMMENT ON TABLE public.app_events IS
  'In-app warn/error log (migration 185). Scrubbed at the client, admin-readable only.';

CREATE INDEX IF NOT EXISTS app_events_created_at_idx ON public.app_events (created_at DESC);
CREATE INDEX IF NOT EXISTS app_events_code_idx       ON public.app_events (code, created_at DESC);

/*
 * Grants before policies.
 *
 * Supabase's default privileges hand `anon` and `authenticated` ALL on every new table,
 * so RLS is not the whole story: a grant survives a policy change and does not show up
 * in the RLS screen. Strip everything, then give back exactly two things —
 * INSERT for a signed-in device, SELECT for the admin policy to gate.
 */
REVOKE ALL ON public.app_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.app_events_id_seq FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.app_events TO authenticated;
GRANT SELECT ON public.app_events TO authenticated;
GRANT USAGE ON SEQUENCE public.app_events_id_seq TO authenticated;

ALTER TABLE public.app_events ENABLE ROW LEVEL SECURITY;

-- Write-only for a signed-in device: it may add a row, never read one.
DROP POLICY IF EXISTS app_events_insert_own ON public.app_events;
CREATE POLICY app_events_insert_own ON public.app_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

-- Admins read the log; nobody else does.
DROP POLICY IF EXISTS app_events_admin_read ON public.app_events;
CREATE POLICY app_events_admin_read ON public.app_events
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- No UPDATE or DELETE policy exists on purpose: a log that can be edited is not a log.
-- Retention is the database's job (see below), not a client's.

/*
 * Retention: 30 days.
 *
 * Runs as a SECURITY DEFINER function so pg_cron can call it without a role that has
 * DELETE rights on the table. Thirty days is longer than any bug report takes to
 * arrive and shorter than the free-tier disk wants to keep.
 */
CREATE OR REPLACE FUNCTION public.app_events_prune(p_days int DEFAULT 30)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.app_events
   WHERE created_at < now() - make_interval(days => GREATEST(p_days, 1));
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.app_events_prune(int) FROM PUBLIC;

COMMENT ON FUNCTION public.app_events_prune(int) IS
  'Deletes app_events older than N days (default 30). Safe to call from pg_cron.';
