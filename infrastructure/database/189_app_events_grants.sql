-- 189 — the grants 185 should have revoked, applied to the database that already has it
--
-- 185 was applied to production before CI's grant-hygiene test ran, and that test is
-- right: Supabase's DEFAULT PRIVILEGES give `anon` and `authenticated` ALL on every new
-- table. RLS is not the whole story — a grant outlives a policy change and never shows
-- up in the RLS screen, so `anon` could have INSERTed rows into our error log and read
-- other people's back.
--
-- 185 is corrected for fresh builds; this is the same fix for the database that is
-- already running. Revokes are idempotent, so both files can run in any order.

REVOKE ALL ON public.app_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.app_events_id_seq FROM PUBLIC, anon, authenticated;

-- Exactly two doors: a signed-in device may add a row, and the admin policy may read.
GRANT INSERT ON public.app_events TO authenticated;
GRANT SELECT ON public.app_events TO authenticated;
GRANT USAGE ON SEQUENCE public.app_events_id_seq TO authenticated;

COMMENT ON TABLE public.app_events IS
  'In-app warn/error log (migration 185/189). Write-only for devices, admin-readable, grants revoked from anon first.';
