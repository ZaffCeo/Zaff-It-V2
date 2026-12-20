-- 204_scratch_table_lockdown.sql
--
-- Why this file exists: five `_`-prefixed objects live in production. Four are
-- governed. One is not, and it is readable and writable with the anon key.
--
-- ── What the audit found (live, 2026-12-20) ────────────────────────────────
--
--   | object                    | state                                                |
--   | ------------------------- | ---------------------------------------------------- |
--   | `_img_probe2`             | **RLS off**, grants to `anon` and `authenticated` ❌  |
--   | `_off_req`                | RLS on, no policy, `service_role` only — correct      |
--   | `_off_stage`              | RLS on, no policy, `service_role` only — correct      |
--   | `_off_candidates` (view)  | `security_invoker=true`, `service_role` only — correct|
--   | `_security_audit_applied` | RLS on, one admin-read policy (150) — by design       |
--
-- `_img_probe2` has no migration, no code reference anywhere in this repository and
-- no documentation: a leftover from an image-pipeline probe (`sku text`,
-- `request_id bigint`, 12 rows of probe output). Supabase's default privileges hand
-- every new table to `anon`, so the moment it was created outside a migration, it
-- became a table anybody holding the public key could read and write — the exact
-- hole 073 and 150 were written for.
--
-- ── What is deliberately NOT touched, and why ──────────────────────────────
--
-- The same sweep flagged two views and six tables as "granted to anon/authenticated
-- without a policy". Checked one by one rather than revoked in bulk, because a bulk
-- revoke here would have broken the storefront:
--
--   * `store_product_photos` — deliberately anon-readable. A shop's photo has to
--     load for a visitor who has not signed in, and
--     `infrastructure/tests/store_product_photo.sql` asserts exactly that
--     ("anonymous sees 1 row"). It is `security_invoker=true`, so the RLS of
--     `store_products` and `media_assets` still applies underneath.
--   * `catalog_review_queue` — granted to `authenticated` by 187 on purpose; the
--     admin review screen reads it and its own comment says access is RLS-guarded.
--     Also `security_invoker=true`.
--   * `delivery_handover_otps`, `notification_dispatches`, `rate_limit_events`,
--     `referral_tier_grants`, `sms_hook_attempts`, `wallet_first500_grants` — RLS
--     is on with **no policy**, which denies every row; the standing grants are
--     inert. `check-db-invariants` lists four of them as "deny-all by design". They
--     stay as they are: revoking grants that return nothing anyway is churn in the
--     money-adjacent part of the schema, and the deny-all state is what several RPCs
--     document as their security model.
--
-- ── The decision, stated ───────────────────────────────────────────────────
--
-- The table is made inert, not deleted. Twelve rows of probe output are worth
-- nothing, but dropping a table in production is irreversible and this migration
-- does not have to spend that to close the hole: RLS with no policy denies every
-- row to `anon` and `authenticated`, and the revoke removes the standing grant so a
-- future permissive policy cannot quietly re-open it. If the object should be gone,
-- that is one line, taken deliberately, on its own.
--
-- ── Re-runnable ────────────────────────────────────────────────────────────
--
-- Guarded by `to_regclass`, so a second pass — or a database restored from a backup
-- that never had the table — is a clean no-op instead of an aborted transaction.
--
-- Verification:
--
--   select relrowsecurity from pg_class where relname = '_img_probe2';        -- t
--   select count(*) from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = '_img_probe2'
--      and grantee in ('anon', 'authenticated');                             -- 0
--   select count(*) from public._img_probe2;                                 -- 12, kept

begin;

do $$
begin
  if to_regclass('public._img_probe2') is not null then
    execute 'alter table public._img_probe2 enable row level security';
    execute 'revoke all on public._img_probe2 from public, anon, authenticated';
    /* No policy, on purpose: `service_role` (SQL editor, worker jobs) still reads
       it, and nothing else ever should. */
  end if;
end $$;

commit;
