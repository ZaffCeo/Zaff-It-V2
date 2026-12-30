-- 257 — revoke the client grants 254 left on the ReUse certificate tables
--
-- `254_reuse_certificate.sql` creates three public tables and enables RLS on
-- each, but never revoked the default privileges Supabase gives every new table
-- (`anon` and `authenticated` get ALL). RLS with no policy already denies every
-- row, so no data leaks — but the grant itself is a hole the grant-hygiene gate
-- refuses, and one accidentally-added policy would turn it into a write path.
--
-- 254 now carries the same three `revoke` lines for fresh databases. This file
-- exists for databases that already applied 254 before its revoke lines were
-- added: it is idempotent and does nothing on a database that already revoked.
--
-- The three tables are read and written only by SECURITY DEFINER RPCs
-- (`reuse_issue_certificate`, `reuse_request_certificate`,
-- `reuse_certificate_for_listing`), never by a client query. Deny-all RLS is
-- the intended lock; see INTERNAL_ONLY in `scripts/check-db-invariants.mjs`.
--
-- SAFE TO RE-RUN.
--
-- ROLLBACK: none needed — restoring the grants would only re-open the hole.

revoke all on public.reuse_inspectors from public, anon, authenticated;
revoke all on public.reuse_certificates from public, anon, authenticated;
revoke all on public.reuse_revenue_ledger from public, anon, authenticated;
