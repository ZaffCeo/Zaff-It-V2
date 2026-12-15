-- ════════════════════════════════════════════════════════════════════════════
-- 156: security hardening — the reachable surface, the timeouts, the money
--      path, and the one storage policy that trusted the wrong thing.
--
-- WHAT THIS FILE IS
--   The findings from the 2026-12-15 production audit
--   (docs/security/EDGE_ABUSE_CONTROLS_2026-12-15.md and the open items in
--   docs/security/DB_API_SECURITY_AUDIT_2026-12-14.md) that can be closed from
--   inside the database, closed with a rule rather than a reminder.
--
-- WHAT IT DOES NOT CLAIM TO FIX
--   F3 (the SMS test OTP), F4 (password minimum 6, HIBP off), F5 (auth audit
--   trail off), captcha off, session timebox 0. Those live in GoTrue's config,
--   the connector does not expose them, and pretending otherwise would be a lie.
--   `security_posture()` below reports them as unknown rather than green, so the
--   gap stays visible.
--
-- 1. TRIGGER FUNCTIONS ARE NOT API ENDPOINTS
--    Twenty SECURITY DEFINER functions were executable by `anon`. Several of
--    them are trigger bodies (`trg_*`, `handle_new_user`, `orders_service_hours_guard`,
--    `record_price_change`, `referrals_on_first_order_delivered`): PostgREST
--    exposes every executable function as an RPC, so `POST /rest/v1/rpc/trg_order_coupon_guard`
--    was a reachable endpoint that ran a trigger body outside its trigger. They
--    are revoked here — by rule (`prorettype = 'trigger'`), not by list, so a
--    future trigger function cannot inherit the gap.
--
-- 2. MUTATING HELPERS THAT AN ANONYMOUS CALLER MUST NEVER REACH
--    `assign_zaff_product_id()` writes product identity and
--    `request_order_return()` opens a return against an order. Both were
--    anon-executable. Revoked from `anon`, kept for `authenticated` where the
--    body already checks ownership.
--
-- 3. TIMEOUTS THAT ARE ACTUALLY TIMEOUTS
--    Production ran `statement_timeout = 120s` for every API statement and
--    `idle_in_transaction_session_timeout = 0` with `max_connections = 60`.
--    Per-role settings make an abandoned transaction give its connection back
--    and stop one slow query from holding a slot for two minutes. `service_role`
--    and the migration role are untouched, so long jobs and deploys are not
--    affected.
--
-- 4. THE MONEY PATH GETS A LIMIT
--    Checkout had no limiter at all. A BEFORE INSERT guard on `orders` runs the
--    existing, atomic `check_rate_limit` for the customer, so every order path
--    (create_order, create_checkout_order, any future one) is covered in one
--    place. 20 orders per 10 minutes is far above a person and far below a script.
--
-- 5. THE STORAGE POLICY THAT TRUSTED "SOMEBODY IS LOGGED IN"
--    `product_images_auth_upload` let any authenticated user write any path in
--    the `product-images` bucket — a customer could write into a merchant's
--    folder. It now requires the first path segment to be a store the caller
--    owns, the caller's own uid, or an admin.
--
-- 6. `security_posture()` — the above, as one call
--    So "is this still true?" is a query, not a re-audit.
--
-- Idempotent. Rollback at the bottom.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. No trigger body is an RPC (by rule) ───────────────────────────────
DO $$
DECLARE
    r RECORD;
    v_count INTEGER := 0;
BEGIN
    FOR r IN
        SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prorettype = 'trigger'::regtype
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated',
                       r.proname, r.args);
        v_count := v_count + 1;
    END LOOP;
    RAISE NOTICE '156: revoked API access on % trigger functions', v_count;
END $$;

-- Functions that are triggers but were not SECURITY DEFINER are covered by the
-- rule above too: `prorettype = 'trigger'` does not care about definer rights.

-- ─── 2. Mutating helpers an anonymous caller must never reach ─────────────
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'public' AND p.proname = 'assign_zaff_product_id') THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public.assign_zaff_product_id() FROM PUBLIC, anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'public' AND p.proname = 'request_order_return') THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public.request_order_return(uuid, text, text) FROM PUBLIC, anon';
        EXECUTE 'GRANT EXECUTE ON FUNCTION public.request_order_return(uuid, text, text) TO authenticated';
    END IF;
END $$;

-- ─── 3. Timeouts that are actually timeouts ───────────────────────────────
-- Applied to the API roles only. Admin/migration sessions and service_role keep
-- their own budget, because a cron job is allowed to take longer than a person's
-- tap on "Pay".
-- Guarded: a bare `ALTER ROLE anon` fails where the role does not exist (the
-- local test harness creates only the roles Supabase creates), and a hardening
-- migration must not be the reason a rebuild stops.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'ALTER ROLE anon SET statement_timeout = ''5s''';
        EXECUTE 'ALTER ROLE anon SET idle_in_transaction_session_timeout = ''15s''';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'ALTER ROLE authenticated SET statement_timeout = ''10s''';
        EXECUTE 'ALTER ROLE authenticated SET idle_in_transaction_session_timeout = ''15s''';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
        EXECUTE 'ALTER ROLE authenticator SET idle_in_transaction_session_timeout = ''15s''';
    END IF;
END $$;

-- ─── 4. The money path gets a limit ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_order_rate_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_allowed BOOLEAN;
BEGIN
    /* Uses the same atomic, shared limiter as the edge functions (006/059), so
       the count survives a deploy and is not per-isolate. */
    v_allowed := public.check_rate_limit('order:' || NEW.customer_id::TEXT, 20, 600);
    IF NOT v_allowed THEN
        RAISE EXCEPTION 'RATE_LIMITED: too many orders in a short window'
            USING ERRCODE = 'P0001',
                  HINT = '20 orders per customer per 10 minutes. Nothing was charged.';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_order_rate_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_order_rate_limit ON public.orders;
CREATE TRIGGER trg_enforce_order_rate_limit
    BEFORE INSERT ON public.orders
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_order_rate_limit();

-- ─── 5. Uploads belong to a store you own ─────────────────────────────────
-- `product-images` is public-read (products are public); writing is the part
-- that must be scoped. The first path segment is the only scoping information
-- Storage gives us, so that is what the policy reads.
CREATE OR REPLACE FUNCTION public.safe_uuid(p_text TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
AS $function$
BEGIN
    IF p_text IS NULL OR p_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
        RETURN NULL;
    END IF;
    RETURN p_text::UUID;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.safe_uuid(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.safe_uuid(TEXT) TO anon, authenticated, service_role;

DO $$
BEGIN
    /* Storage is Supabase runtime; skip cleanly where the table is absent. */
    IF to_regclass('storage.objects') IS NULL THEN
        RAISE NOTICE '156: storage.objects absent, storage policies skipped';
        RETURN;
    END IF;

DROP POLICY IF EXISTS "product_images_auth_upload" ON storage.objects;
CREATE POLICY "product_images_auth_upload"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'product-images'
        AND owner = auth.uid()
        AND (
            public.is_admin()
            OR split_part(name, '/', 1) = auth.uid()::TEXT
            OR public.is_merchant_owner_of_store(public.safe_uuid(split_part(name, '/', 1)))
        )
    );

/* These policies existed in production and in no migration — a rebuild from
   this repo produced a bucket with no policies. Defined here so the repo is the
   source of truth, with the upload rule hardened. */
DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
CREATE POLICY "product_images_public_read"
    ON storage.objects FOR SELECT
    TO public
    USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "product_images_owner_update" ON storage.objects;
CREATE POLICY "product_images_owner_update"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'product-images'
        AND (owner = auth.uid() OR public.is_admin())
    )
    WITH CHECK (
        bucket_id = 'product-images'
        AND (owner = auth.uid() OR public.is_admin())
    );
END $$;

-- ─── 6. The posture, as one call ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.security_posture()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_trigger_fns_anon INTEGER;
    v_anon_mutators INTEGER;
    v_api_no_timeout INTEGER;
    v_orders_guard INTEGER;
    v_upload_policy INTEGER;
    v_unpinned INTEGER;
    v_rls_missing INTEGER;
BEGIN
    -- Trigger bodies reachable over the API
    SELECT count(*) INTO v_trigger_fns_anon
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype
       AND has_function_privilege('anon', p.oid, 'EXECUTE');

    -- Mutating helpers reachable anonymously
    SELECT count(*) INTO v_anon_mutators
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('assign_zaff_product_id', 'request_order_return')
       AND has_function_privilege('anon', p.oid, 'EXECUTE');

    -- API roles without a statement timeout
    SELECT count(*) INTO v_api_no_timeout
      FROM pg_roles r
     WHERE r.rolname IN ('anon', 'authenticated')
       AND NOT EXISTS (
           SELECT 1 FROM unnest(coalesce(r.rolconfig, ARRAY[]::TEXT[])) c
           WHERE c LIKE 'statement_timeout=%'
       );

    SELECT count(*) INTO v_orders_guard
      FROM pg_trigger WHERE tgname = 'trg_enforce_order_rate_limit' AND NOT tgisinternal;

    SELECT count(*) INTO v_upload_policy
      FROM pg_policies
     WHERE schemaname = 'storage' AND policyname = 'product_images_auth_upload'
       AND with_check LIKE '%is_merchant_owner_of_store%';

    -- SECURITY DEFINER functions with a caller-controlled search_path
    SELECT count(*) INTO v_unpinned
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef
       AND (p.proconfig IS NULL OR NOT EXISTS (
              SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%'
           ));

    -- RLS enabled but no policy at all (deny-all by design, reported so a new
    -- table with a missing policy is visible rather than silently closed)
    SELECT count(*) INTO v_rls_missing
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname);

    RETURN jsonb_build_object(
        'checked_at', now(),
        'trigger_functions_exposed_to_anon', v_trigger_fns_anon,
        'anon_can_call_mutators', v_anon_mutators,
        'api_roles_without_statement_timeout', v_api_no_timeout,
        'order_rate_limit_trigger', v_orders_guard,
        'upload_policy_scoped_to_store', v_upload_policy,
        'definer_functions_unpinned_search_path', v_unpinned,
        'tables_rls_no_policy', v_rls_missing,
        'auth_config_not_checkable_here', jsonb_build_array(
            'sms_test_otp (F3 — dashboard only)',
            'password_min_length / password_hibp_enabled (F4 — dashboard only)',
            'audit_log_disable_postgres (F5 — dashboard only)',
            'security_captcha_enabled (dashboard only)'
        ),
        'ok', (v_trigger_fns_anon = 0 AND v_anon_mutators = 0 AND v_api_no_timeout = 0
               AND v_orders_guard = 1 AND v_upload_policy = 1 AND v_unpinned = 0)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.security_posture() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.security_posture() TO service_role;

COMMIT;

-- ROLLBACK
--   drop trigger if exists trg_enforce_order_rate_limit on public.orders;
--   drop function if exists public.enforce_order_rate_limit();
--   drop function if exists public.security_posture();
--   alter role anon reset statement_timeout; alter role anon reset idle_in_transaction_session_timeout;
--   alter role authenticated reset statement_timeout; alter role authenticated reset idle_in_transaction_session_timeout;
--   alter role authenticator reset idle_in_transaction_session_timeout;
--   drop policy if exists "product_images_auth_upload" on storage.objects;
--   -- and re-create it from 021 verbatim
