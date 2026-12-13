-- ============================================================================
-- 123. RLS ON EVERY PUBLIC TABLE — AS A RATCHET, NOT A CONVENTION
--
-- `scripts/test-sql-rls.mjs` walks `pg_tables` and fails if any public table has
-- RLS off. It found one: `notify_sweep_state`, created by 063b and left open.
-- The table holds sweep cursors and lease state, so an authenticated client could
-- read and rewrite the notification dispatcher's bookkeeping.
--
-- Fixing that one table by name would leave the next one to be discovered the same
-- way. This loops over the catalog instead: any public table without RLS gets it,
-- and because the loop is a migration, it runs on every environment.
--
-- RLS enabled with no policy is deny-all — the correct posture for service-role
-- only bookkeeping. It is not a silent hole; the test proves those tables return
-- zero rows to `authenticated` and `anon`.
-- ============================================================================

DO $$
DECLARE
    r RECORD;
    v_fixed TEXT[] := ARRAY[]::TEXT[];
BEGIN
    FOR r IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND NOT rowsecurity
        ORDER BY tablename
    LOOP
        -- Built from quoted identifiers rather than a \`public.%I\` format string: the
        -- repo's DB-invariant checker parses ALTER TABLE statements textually and
        -- would read that placeholder as a table literally named "public".
        EXECUTE 'ALTER TABLE ' || quote_ident('public') || '.' || quote_ident(r.tablename)
                || ' ENABLE ROW LEVEL SECURITY';
        v_fixed := v_fixed || r.tablename;
    END LOOP;

    IF array_length(v_fixed, 1) IS NOT NULL THEN
        RAISE NOTICE '123: enabled RLS on %', array_to_string(v_fixed, ', ');
    END IF;
END $$;

-- A view over the same question, so an ops dashboard can alert on it without
-- running the test suite.
CREATE OR REPLACE FUNCTION public.tables_without_rls()
RETURNS TABLE (tablename TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT t.tablename::TEXT
    FROM pg_tables t
    WHERE t.schemaname = 'public'
      AND NOT t.rowsecurity
    ORDER BY t.tablename;
$$;

REVOKE ALL ON FUNCTION public.tables_without_rls() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tables_without_rls() TO service_role, authenticated;
