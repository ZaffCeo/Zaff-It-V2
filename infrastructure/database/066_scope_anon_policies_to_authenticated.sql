-- ============================================================================
-- 066 — scope user-data policies to `authenticated` (audit 2026-12-02)
-- ============================================================================
--
-- FINDING
-- -------
-- 11 tables carried SELECT/INSERT/UPDATE/DELETE policies whose role set is
-- PUBLIC (pg_policy.polroles = '{0}'), i.e. they apply to `anon` as well as
-- `authenticated`. Their expressions are all built on auth.uid():
--
--     rr_select            USING (auth.uid() = customer_id OR …)
--     zaffy_conv_select_own USING (auth.uid() = user_id OR has_role('admin'))
--     …
--
-- For `anon`, auth.uid() is NULL, so these predicates are NULL → no rows. They
-- are therefore not an open door today — but they are almost entirely
-- `true`-shaped denial with a security guarantee resting on one subtlety
-- (`NULL = NULL` yields NULL, not TRUE). Every one of them is one careless
-- migration away from `USING (true)` as a "harmless test fix".
--
-- WHY THESE ARE SAFE TO SCOPE
-- ---------------------------
-- Nothing in the codebase touches these tables as an anonymous role:
--   * rider_ratings / rider_tips / store_ratings → customer screens, post-auth
--   * zaffy_* → the assistant authenticates via `getUser()` and uses either the
--     user-JWT client (`ctx.user`) or the service_role client (`admin`)
--   (verified in supabase/functions/zaffy-ai-assistant/index.ts:1362-1374)
--
-- FIX
-- ---
-- ALTER POLICY … TO authenticated. This changes ONLY the role scope; the USING
-- and WITH CHECK expressions are preserved verbatim (verified live). Access for
-- authenticated users is therefore bit-identical — RLS behaviour changes for
-- exactly one role: anon, which loses rows it could never read anyway.
--
-- NOT a DROP. Drop-then-recreate would risk a window with no policy and would
-- have to reproduce every expression (and admin-visibility subquery) by hand.
--
-- WHY NOT `TO PUBLIC` ON THE REST
-- -------------------------------
-- Every other policy in this schema names its roles explicitly; PUBLIC-role
-- policies are the outlier. This migration makes the user-data surface uniform.
-- ============================================================================

DO $$
DECLARE
  -- (table, policy) pairs verified live on 2026-12-02 to have polroles = '{0}'
  -- and to be reachable only by authenticated callers.
  v_targets text[][] := ARRAY[
    ['rider_ratings',        'rr_insert_own'],
    ['rider_ratings',        'rr_select'],
    ['rider_ratings',        'rr_update_own'],
    ['rider_tips',           'rt_insert_own'],
    ['rider_tips',           'rt_select'],
    ['rider_tips',           'rt_update_settle'],
    ['store_ratings',        'sr_insert_own'],
    ['store_ratings',        'sr_select'],
    ['zaffy_action_proposals', 'zaffy_prop_insert_own'],
    ['zaffy_action_proposals', 'zaffy_prop_select_own'],
    ['zaffy_conversations',  'zaffy_conv_insert_own'],
    ['zaffy_conversations',  'zaffy_conv_delete_own'],
    ['zaffy_conversations',  'zaffy_conv_select_own'],
    ['zaffy_conversations',  'zaffy_conv_update_own'],
    ['zaffy_feedback',       'zaffy_fb_insert_own'],
    ['zaffy_feedback',       'zaffy_fb_select_own'],
    ['zaffy_messages',       'zaffy_msg_select_own'],
    ['zaffy_tool_audit_logs', 'zaffy_audit_select_own'],
    ['zaffy_usage_logs',     'zaffy_usage_select_own'],
    ['zaffy_user_memories',  'zaffy_mem_write_own'],
    ['zaffy_user_memories',  'zaffy_mem_delete_own'],
    ['zaffy_user_memories',  'zaffy_mem_select_own'],
    ['zaffy_user_memories',  'zaffy_mem_update_own'],
    ['zaffy_user_settings',  'zaffy_settings_own_write'],
    ['zaffy_user_settings',  'zaffy_settings_own_select'],
    ['zaffy_user_settings',  'zaffy_settings_own_update']
  ];
  v_pair   text[];
  v_exists boolean;
  v_done   int := 0;
  v_skip   int := 0;
BEGIN
  FOREACH v_pair SLICE 1 IN ARRAY v_targets LOOP
    -- Idempotent + safe on a DB that never had the policy: skip, don't raise.
    SELECT EXISTS (
      SELECT 1
      FROM pg_policy p
      JOIN pg_class c      ON c.oid = p.polrelid
      JOIN pg_namespace n  ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_pair[1]
        AND p.polname = v_pair[2]
    ) INTO v_exists;

    IF NOT v_exists THEN
      v_skip := v_skip + 1;
      CONTINUE;
    END IF;

    -- ALTER POLICY keeps polqual / polwithcheck untouched.
    EXECUTE format(
      'ALTER POLICY %I ON public.%I TO authenticated',
      v_pair[2], v_pair[1]
    );
    v_done := v_done + 1;
  END LOOP;

  RAISE NOTICE '066: scoped % policies to authenticated, skipped % (absent)',
    v_done, v_skip;
END $$;

-- ---------------------------------------------------------------------------
-- Guard: no user-data table may be left with a PUBLIC-role policy.
-- Reads pg_policy rather than trusting the loop above.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_left text;
BEGIN
  SELECT string_agg(DISTINCT c.relname, ', ' ORDER BY c.relname)
  INTO v_left
  FROM pg_policy p
  JOIN pg_class c     ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND p.polroles = '{0}';

  IF v_left IS NOT NULL THEN
    RAISE WARNING
      '066: PUBLIC-role policies still present on: %. Review each one — a '
      'PUBLIC policy on a user-data table is reachable by anon.', v_left;
  ELSE
    RAISE NOTICE '066: no PUBLIC-role policies remain in public schema.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- ROLLBACK (manual, if ever needed)
-- ---------------------------------------------------------------------------
-- There is no data change here, so reverting is a pure metadata edit. For each
-- pair above:
--
--     ALTER POLICY <policy> ON public.<table> TO PUBLIC;
--
-- IMPORTANT: after a revert, anon regains a policy that evaluates auth.uid()
-- against NULL. That yields no rows, but it is exactly the fragile state this
-- migration exists to remove. Prefer fixing forward.
