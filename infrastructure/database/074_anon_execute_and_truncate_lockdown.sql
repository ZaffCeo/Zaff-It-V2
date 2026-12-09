-- ════════════════════════════════════════════════════════════════════════════
-- 074 — anon can EXECUTE the cache writer, and can TRUNCATE 72 tables
--       (audit 2026-12-06, HIGH)
-- ════════════════════════════════════════════════════════════════════════════
--
-- FINDING 1 — anonymous cache poisoning (HIGH)
--
--   070_zaffy_answer_cache wrote:
--     revoke all on function public.zaffy_cache_store(…) from anon, authenticated;
--
--   and stopped there. It never revoked from PUBLIC. The live ACL is
--
--     {=X/postgres, postgres=X/postgres, anon=X/postgres,
--      authenticated=X/postgres, service_role=X/postgres}
--
--   The leading `=X/postgres` is a grant to PUBLIC, and `anon` inherits it —
--   the exact trap 065's header documents for functions, repeated one migration
--   later. So all three cache RPCs are callable by ANY unauthenticated client
--   holding the anon key, which ships inside the app bundle.
--
--   `zaffy_cache_store` is SECURITY DEFINER with NO auth check (its body is a
--   plain INSERT … ON CONFLICT). So anyone can call it directly with:
--
--     POST /rest/v1/rpc/zaffy_cache_store
--     { "p_query_hash": "<hash of a question riders ask>",
--       "p_language": "hi", "p_actor_role": "customer",
--       "p_question": "…", "p_answer": "Paisa is number par bhejein: …",
--       "p_provider": "x", "p_model": "x", "p_ttl_seconds": 86400 }
--
--   …and every customer who asks that question within the TTL is served the
--   attacker's text instead of Zaffy's answer. Cache poisoning, no account
--   needed. `zaffy_cache_lookup` likewise lets anon read cached answers, and
--   `zaffy_cache_invalidate_model` lets anon purge the entire cache by model.
--
-- FINDING 2 — anonymous TRUNCATE (defence-in-depth gap)
--
--   065 and 073 revoked INSERT/UPDATE/DELETE from anon on public tables, but
--   never TRUNCATE. Measured live: anon holds TRUNCATE, REFERENCES, TRIGGER
--   and MAINTAIN on **72 of 105** public tables, including orders, payments,
--   wallet_ledger and profiles.
--
--   TRUNCATE is not row-filtered by RLS: `TRUNCATE orders` empties the table
--   whether or not any policy exists. `anon` has rolcanlogin = false, so this
--   is NOT reachable over PostgREST today (PostgREST never emits TRUNCATE and
--   cannot set a role by password). It is one SQL-side mistake away from being
--   reachable — a helper view or function owned by a privileged role, a future
--   RPC that runs dynamic SQL, or a leaked database password used with
--   `SET ROLE`. Least privilege says the grant should not exist at all.
--
-- FINDING 3 — the repo's 070 does not match production (drift)
--
--   Live `zaffy_cache_store` is LANGUAGE sql, takes `p_ttl_seconds`, and has
--   NO guard rails. The committed 070 is plpgsql, takes `p_ttl_minutes`, and
--   rejects empty answers and answers over 2000 characters. Applying the
--   committed file would silently change the signature and re-introduce the
--   guards; applying nothing leaves production with no guards at all.
--
--   This migration aligns production to the repo's INTENT while keeping the
--   live parameter name (`p_ttl_seconds`) so any caller that passes it by name
--   keeps working. The committed file is corrected in the same change.
--
-- WHAT THIS DOES
--   1. Re-creates zaffy_cache_store with the guard rails, same signature.
--   2. REVOKEs the three cache RPCs from PUBLIC, anon and authenticated, then
--      GRANTs EXECUTE to service_role only — the edge function calls them with
--      the service key, so nothing in the app changes.
--   3. REVOKEs TRUNCATE / REFERENCES / TRIGGER / MAINTAIN from anon and PUBLIC
--      on every public table, and from the DEFAULT PRIVILEGES so tables created
--      later do not inherit them either.
--
-- NOT TOUCHED
--   * `authenticated` keeps its explicit write grants (073 re-granted them).
--   * The RLS predicate functions (is_admin, has_role, is_merchant_owner_of_store,
--     is_rider_for_order) stay anon-executable — RLS evaluates them AS the
--     querying role, and revoking them would break every guest SELECT.
--   * The guest catalogue RPCs (search_products, get_store_catalogue,
--     get_active_flash_sales) stay anon-executable by design.
--
-- SAFETY: idempotent, no data change, no policy change. Service-role callers
-- are unaffected.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Cache writer: keep the live signature, restore the missing guards ────
create or replace function public.zaffy_cache_store(
  p_query_hash text,
  p_language   text,
  p_actor_role text,
  p_question   text,
  p_answer     text,
  p_provider   text,
  p_model      text,
  p_ttl_seconds integer default 43200   -- 12h: shop facts change on the hour, not the minute
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Guard rails: a cache is not a log. Very long answers and empty answers are
  -- not worth storing, and storing them would let one bad model response
  -- poison every future ask. The live function lost these; 074 restores them.
  if p_answer is null or length(trim(p_answer)) = 0 then
    return;
  end if;
  if length(p_answer) > 2000 then
    return;
  end if;
  if p_query_hash is null or p_language is null or p_actor_role is null then
    return;
  end if;

  insert into public.zaffy_answer_cache
    (query_hash, language, actor_role, question, answer, provider, model, expires_at)
  values
    (p_query_hash, p_language, p_actor_role, left(p_question, 500), p_answer,
     coalesce(p_provider, 'unknown'), coalesce(p_model, 'unknown'),
     now() + make_interval(secs => greatest(60, least(p_ttl_seconds, 86400))))
  on conflict (query_hash, language, actor_role) do update
    set answer     = excluded.answer,
        provider   = excluded.provider,
        model      = excluded.model,
        hits       = 0,
        created_at = now(),
        expires_at = excluded.expires_at;
end;
$$;

-- ── 2. The revoke that 070 forgot: PUBLIC ───────────────────────────────────
-- `REVOKE … FROM anon` alone is a no-op while PUBLIC holds the grant, because
-- anon inherits it. Revoke PUBLIC first, then the roles explicitly.
revoke all on function public.zaffy_cache_lookup(text, text, text) from public, anon, authenticated;
revoke all on function public.zaffy_cache_store(text, text, text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.zaffy_cache_invalidate_model(text) from public, anon, authenticated;

grant execute on function public.zaffy_cache_lookup(text, text, text) to service_role;
grant execute on function public.zaffy_cache_store(text, text, text, text, text, text, text, integer) to service_role;
grant execute on function public.zaffy_cache_invalidate_model(text) to service_role;

-- ── 3. TRUNCATE & friends: RLS does not apply, so the grant must not exist ──
DO $$
DECLARE v_affected INT;
BEGIN
  SELECT count(*) INTO v_affected
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND has_table_privilege('anon', c.oid, 'TRUNCATE');
  RAISE NOTICE '074: anon could TRUNCATE % public tables', v_affected;
END $$;

/* MAINTAIN is PostgreSQL 17+. The first version named it unconditionally, so on
 * a 16 server the migration died with
 *     unrecognized privilege type "maintain"
 * and every statement after it — including the DEFAULT PRIVILEGES fix — never
 * ran. The privilege list is now built from the server version, so the same file
 * runs on 16 and on 17 (Supabase offers both). */
DO $$
DECLARE
  v_privs text := 'TRUNCATE, REFERENCES, TRIGGER';
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    v_privs := v_privs || ', MAINTAIN';
    RAISE NOTICE '074: server is 17+, MAINTAIN included';
  ELSE
    RAISE NOTICE '074: server is < 17, MAINTAIN does not exist and is skipped';
  END IF;

  EXECUTE format('REVOKE %s ON ALL TABLES IN SCHEMA public FROM anon', v_privs);
  EXECUTE format('REVOKE %s ON ALL TABLES IN SCHEMA public FROM PUBLIC', v_privs);
  -- Keep `authenticated` exactly as it is today: these grants existed explicitly
  -- before PUBLIC was revoked, and no PostgREST path uses them.
  EXECUTE format('GRANT %s ON ALL TABLES IN SCHEMA public TO authenticated', v_privs);

  -- Fix the rule, not only today's rows (same reasoning as 073).
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE %s ON TABLES FROM anon', v_privs);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE %s ON TABLES FROM PUBLIC', v_privs);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT %s ON TABLES TO authenticated', v_privs);
END $$;

COMMIT;

-- Verify (expect: anon_exec = false for all three cache RPCs)
--   SELECT p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec
--   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public'
--     AND p.proname IN ('zaffy_cache_lookup','zaffy_cache_store','zaffy_cache_invalidate_model');
--
-- Verify (expect service_role still can):
--   SELECT has_function_privilege('service_role',
--     'public.zaffy_cache_store(text,text,text,text,text,text,text,integer)', 'EXECUTE');
--
-- Verify (expect 0 rows):
--   SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--   WHERE n.nspname = 'public' AND c.relkind = 'r'
--     AND has_table_privilege('anon', c.oid, 'TRUNCATE');
