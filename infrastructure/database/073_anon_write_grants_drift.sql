-- ════════════════════════════════════════════════════════════════════════════
-- 073 — anon write grants came back on nine tables (audit 2026-12-06, HIGH)
-- ════════════════════════════════════════════════════════════════════════════
--
-- FINDING (verified live 2026-12-06, project mglypwlmwzktxnvlomke)
--
--   065_anon_write_lockdown REVOKEd INSERT/UPDATE/DELETE from `anon` on every
--   public table and added a "verify — expect 0 rows" query at the bottom.
--   That query returns 9 rows today:
--
--     _security_audit_applied   medicine_order_items   medicine_orders
--     medicine_rate_card        promo_campaign_codes   promo_campaigns
--     promo_redemptions         sms_hook_attempts      zaffy_answer_cache
--
--   Two of those nine are ours: `sms_hook_attempts` (072) and
--   `zaffy_answer_cache` (070). We re-introduced the hole 065 had just closed,
--   while writing the migration that documented it.
--
-- WHY IT HAPPENED
--   065 fixed the tables that existed on 2026-12-02. It did not fix the rule
--   that grants them: Supabase's `postgres` role carries DEFAULT PRIVILEGES
--   giving `anon` ALL on every new table in `public`. So every CREATE TABLE
--   after 065 got the grant back, silently — the same single-point-of-failure
--   door 065's own header describes, on tables written after it.
--
--   `_security_audit_applied` is not in any migration file at all (it exists
--   only in production — see docs/security/PRE_LAUNCH_CHECKLIST.md step 8), so
--   it could not have come from applying the migrations either.
--
-- IS IT AN OPEN DOOR TODAY?
--   No. All nine have RLS enabled with zero anon-reachable write policy, so a
--   write is denied one layer lower. This is defence in depth, not an active
--   breach. But RLS would then be the ONLY thing standing between an
--   unauthenticated caller and rows the app trusts:
--
--     promo_campaign_codes  — a permissive future policy would let anyone mint
--                             or redeem a promo code.
--     medicine_orders       — order rows an unauthenticated caller could plant.
--     zaffy_answer_cache    — cache rows an attacker could pre-seed with wrong
--                             answers, poisoning what other users are served.
--
-- WHAT THIS DOES
--   1. REVOKEs anon write grants on every public base table — 065's query
--      again, so the verify query at the bottom actually returns 0.
--   2. Sets ALTER DEFAULT PRIVILEGES so tables created AFTER this migration
--      do not get the grant either. This is the part 065 was missing; without
--      it, the next CREATE TABLE reopens the hole and nobody notices.
--
--   SELECT grants are untouched: guest browsing, the catalogue and the
--   service-zone reads keep working. `authenticated` and `service_role` are
--   untouched: no signed-in flow changes.
--
-- WHY REVOKE FROM PUBLIC TOO
--   `anon` does not only inherit via its own grant. Supabase's default ACL
--   includes a grant to PUBLIC (`=arwdDxt/postgres`), and `anon` is a member of
--   PUBLIC. 065's header documents exactly this gotcha for functions — "the
--   leading `=X/postgres` is a grant to PUBLIC … a plain REVOKE … FROM anon
--   therefore leaves has_function_privilege returning TRUE". The same trap
--   applies to tables. Revoking from anon alone can leave the privilege in
--   place via PUBLIC, which is why this migration revokes from both and then
--   re-grants nothing.
--
--   `authenticated` gets its write grant back explicitly for the same reason:
--   revoking from PUBLIC would otherwise strip signed-in writes too.
--
-- ROLLBACK (single statement, if a guest write path is ever found):
--   GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon;
--
-- SAFETY: idempotent, no data change, no policy change, no function change.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- Record what is about to change, the same way 065 did — so the ops team can
-- compare the notice against the expect-0 query at the bottom.
DO $$
DECLARE
  v_affected INT;
BEGIN
  SELECT count(*) INTO v_affected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND (
      has_table_privilege('anon', c.oid, 'INSERT')
      OR has_table_privilege('anon', c.oid, 'UPDATE')
      OR has_table_privilege('anon', c.oid, 'DELETE')
    );
  RAISE NOTICE '073: anon had write grants on % public tables', v_affected;
END $$;

REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;
-- PUBLIC, not just anon: the default ACL grants to PUBLIC and `anon` inherits
-- it (the gotcha 065 documents for functions, applied to tables).
REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM PUBLIC;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Sequences, same reasoning as 065: anon never inserts, so it never needs
-- nextval, and leaving it lets an anonymous caller burn identity values.
REVOKE USAGE ON ALL SEQUENCES IN SCHEMA public FROM anon;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ── The part 065 was missing ───────────────────────────────────────────────
-- Fix the rule, not just today's rows. Everything below applies to tables and
-- sequences created LATER by the `postgres` role (all our migrations).
--
-- Note: DEFAULT PRIVILEGES only affect objects created by the role that ran
-- this statement. Our migrations run as postgres, which is the role that owns
-- the public tables, so this covers them. An object created by another role
-- (e.g. supabase_admin during a platform-side change) would not be covered —
-- which is exactly why the verify query below stays in the file.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE USAGE ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO authenticated;

COMMIT;

-- Verify (expect 0 rows):
--   SELECT c.relname
--   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--   WHERE n.nspname = 'public' AND c.relkind = 'r'
--     AND (has_table_privilege('anon', c.oid, 'INSERT')
--       OR has_table_privilege('anon', c.oid, 'UPDATE')
--       OR has_table_privilege('anon', c.oid, 'DELETE'));
--
-- Verify the rule is fixed (expect anon row absent, authenticated row present):
--   SELECT defaclrole::regrole, defaclnamespace::regnamespace, defaclobjtype, defaclacl
--   FROM pg_default_acl WHERE defaclnamespace = 'public'::regnamespace;
--
-- Verify signed-in writes still work (expect INSERT = true):
--   SELECT has_table_privilege('authenticated', 'public.orders', 'INSERT');
