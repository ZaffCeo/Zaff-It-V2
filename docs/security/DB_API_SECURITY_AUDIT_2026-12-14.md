# Database, API and secrets audit — 2026-12-14

**Scope.** The production Supabase project `mglypwlmwzktxnvlomke`, its 21 edge
functions, its secrets, and the repository's own handling of credentials.
**Method.** Every number in §1 was read from the live project with a read-only
query (the SQL is quoted so it can be re-run); every claim about an edge function
was checked against the function's source in `supabase/functions/`. Nothing here
is inferred from a migration file.

**What was not run, and why.** `gitleaks` is not installed in this environment,
so the secret scan below is a targeted pattern search over tracked files, not a
full git-history scan. The repository's own CI runs the real thing
(`.github/workflows/security.yml`, pinned gitleaks release with a checksum step,
rules in `.gitleaks.toml`), so the honest statement is: _pattern scan run here,
full scan runs in CI_. `npm audit` was not run either — this audit is about the
data and API surface, not dependency CVEs, which are a separate gate.

---

## 1. What the production database actually looks like

| Question                                                    | Answer                                                                                                                           | Query                                    |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Public tables                                               | **126**, of which **126 have RLS on, 0 off**                                                                                     | `pg_class` where `relkind='r'`           |
| Tables with RLS but no policy (deny-all)                    | **14**                                                                                                                           | `pg_policies` absence                    |
| Can `anon` write any table?                                 | **No — 0 tables**                                                                                                                | `role_table_grants` INSERT/UPDATE/DELETE |
| Tables `anon` may read                                      | **83** table grants; **24** have an `anon` SELECT policy (catalogue, zones, coupons, stores, reviews)                            | `pg_policies.roles`                      |
| `SECURITY DEFINER` functions without a pinned `search_path` | **0**                                                                                                                            | `prosecdef` + `proconfig`                |
| Functions executable by `anon`                              | **53**, of which money/admin-named: **2** (`is_admin`, `trg_rider_payout_on_assigned`)                                           | `has_function_privilege`                 |
| Extensions                                                  | `pg_cron, pg_net, pg_stat_statements, pg_trgm, pgcrypto, plpgsql, supabase_vault, uuid-ossp`                                     | `pg_extension`                           |
| Storage buckets                                             | **1** (`product-images`), **public** for reads, 5 MB cap, jpeg/png/webp only                                                     | `storage.buckets`                        |
| Storage policies                                            | `product_images_public_read` (SELECT), `product_images_auth_upload` (INSERT, with check), `product_images_owner_update` (UPDATE) | `pg_policies` on `storage.objects`       |
| Edge functions                                              | **21** active; **9** run with `verify_jwt = false`                                                                               | management API                           |
| Secrets                                                     | **26** named secrets in the project vault                                                                                        | management API                           |

The nine functions without platform JWT verification all authenticate
themselves, verified in source:

| Function             | How it authenticates                                                          |
| -------------------- | ----------------------------------------------------------------------------- |
| `razorpay-webhook`   | `x-razorpay-signature` HMAC with `RAZORPAY_WEBHOOK_SECRET`                    |
| `razorpay-reconcile` | `x-reconcile-token` compared to `ops_payment_reconcile_token`                 |
| `catalog-ingest`     | `x-ingest-token` vs `CATALOG_INGEST_TOKEN`                                    |
| `catalog-enrich`     | `x-enrich-token` vs `ENRICH_TOKEN`                                            |
| `notify-sweep`       | `Authorization: Bearer $NOTIFY_SWEEP_SECRET`                                  |
| `send-sms-hook`      | `SEND_SMS_HOOK_SECRET` (Supabase auth hook secret)                            |
| `parchi-ocr`         | caller's Supabase JWT via `auth.getUser()` → 401                              |
| `order-lifecycle`    | caller's Supabase JWT via `auth.getUser()` → 401, then role checks per action |
| `geocode-makrana`    | caller's Supabase JWT via `auth.getUser()` → 401                              |

So `verify_jwt = false` is not, in this project, an unauthenticated endpoint. It
is "the function does its own check", which three of them do by hand precisely
because the platform check would reject the cron/Stripe-style caller.

### The 14 deny-all tables are deliberate

`public._security_audit_applied, catalog_ingest_queue, delivery_handover_otps,
geocode_cache, notification_dispatches, notify_sweep_state,
ops_catalog_ingest_token, ops_payment_reconcile_token, product_provenance,
rate_limit_events, referral_tier_grants, sms_hook_attempts, wallet_first500_grants,
zaffy_answer_cache`

Twelve of the fourteen are on `INTERNAL_ONLY` in
`scripts/check-db-invariants.mjs` and are read only through `SECURITY DEFINER` RPCs
or the service role. The other two are F1 and F2 below — which is the point of
listing them: they are the two the invariant list does _not_ know about. That list is enforced in
CI: adding a zero-policy table without adding it there fails `npm run check:db`.

---

## 2. Findings

Ordered by what would hurt most, with the evidence and the fix. **Nothing in this
section has been changed in production** — see §5 for the approval rule.

### F1 — `geocode_cache` lost its read policy in production (medium, drift) — **FIXED 2026-12-14 by 150**

The repo's `038_geocode_cache.sql` creates `geocode_cache_read_auth`
(`SELECT` to `authenticated`). Production has RLS enabled on `geocode_cache` and
**zero policies**, so every authenticated read returns nothing. It is not a leak;
it is the opposite — the geocode cache is dead weight in prod, and the schema has
drifted from the migrations without a migration saying so.

_Fix:_ `create policy geocode_cache_read_auth on public.geocode_cache for select to
authenticated using (true);` — a one-line, no-data migration. Must be a migration,
not a console click, or the drift returns.

### F2 — `_security_audit_applied` exists only in production (medium, unmanaged object) — **FIXED 2026-12-14 by 150**

A table that no migration in this repository creates, with RLS on and no policy.
Someone ran an audit by hand. Unmanaged objects are how a schema stops being
reproducible from its migrations, and this one is in the public schema where the
API can see it.

_Fix:_ decide whether it is a real audit ledger. If yes, write the migration and
give it a policy for admins; if it was a one-off, drop it in a migration so the
drop is recorded.

### F3 — a production SMS test OTP is live until 2026-12-30 (high, auth bypass)

`get_auth_config` returns:

```
sms_test_otp: "123456=8320070695"
sms_test_otp_valid_until: "2026-12-30T18:30:00+00:00"
```

Anyone who knows that number can sign in as that user with `123456` until the end
of the year. This is a testing convenience that reached production and has a
calendar date on it.

_Fix:_ clear `sms_test_otp` now; re-add only for a bounded test window, on a
number that is not a real account.

### F4 — passwords: minimum length 6, no breached-password check (medium)

```
password_min_length: 6
password_hibp_enabled: false
security_update_password_require_current_password: false
security_update_password_require_reauthentication: false
```

Six characters with no HIBP check is below current baseline, and a session that
can change the password without re-authentication turns any stolen refresh token
into a permanent takeover.

_Fix:_ `password_min_length = 8` (12 preferred), `password_hibp_enabled = true`,
require current password on change.

### F5 — auth audit logging is disabled (medium, forensics)

`audit_log_disable_postgres: true`. Sign-in, password-change and token events are
not being written to Postgres. `audit_logs` (the application's own table) is
separate and still written by RPCs, but the auth-side trail — the one you need
after an account takeover — is off.

_Fix:_ enable it, then watch the table's growth for a week before deciding
retention.

### F6 — anon can execute a trigger function (low, hygiene) — **FIXED 2026-12-14 by 150**

`has_function_privilege('anon', …)` shows `public.trg_rider_payout_on_assigned`
executable by `anon`. PostgreSQL refuses to call a trigger function directly, so
this is not exploitable today; it is a grant that should not exist.

_Fix:_ `revoke execute on function public.trg_rider_payout_on_assigned() from public, anon, authenticated;`

### F7 — 53 functions and 83 table grants open to `anon` (informational)

The catalogue is meant to be readable before sign-in (products, prices, zones,
stores, coupons), and the 24 `anon` SELECT policies are all catalogue-shaped. RLS
still applies, and `anon` can write nothing. Recorded here so the next auditor
does not have to re-derive the intent. The one to watch is `reviews_read_all`:
reviewer display names on a public surface — fine today, worth revisiting before
reviews carry order detail.

### F8 — public bucket, write policy keyed on `authenticated` only (informational)

`product-images` is public by design (product photos are public). Uploads are
gated by `product_images_auth_upload` for any `authenticated` user, with a check
expression. That means any signed-in user may attempt an upload; the bucket's
MIME/size limits are the only quality bar. If catalogue writes are to be
merchant-only, the check should assert store ownership, not merely `auth.role()`.

---

## 3. What is already right (so it is not re-litigated)

1. **No public table without RLS.** 126 of 126.
2. **No `SECURITY DEFINER` function unpinned `search_path`.** This is the exact
   class of bug that turns a definer function into privilege escalation; CI checks
   it statically too.
3. **`anon` cannot write.** Zero write grants across the schema.
4. **Deny-all tables are listed deliberately** and enforced by `npm run check:db`.
5. **Money RPCs are not anon-executable.** `has_function_privilege` finds only
   `is_admin` and one trigger function among money/admin-named functions.
6. **Secrets live in the project vault, not the repo.** The repository contains
   exactly one real credential: the `anon` key in `apps/mobile/.env.production`
   and in the tracked web bundle. That key is public by definition (it ships to
   every browser); its safety is RLS, which §1 shows is on everywhere. No
   `service_role` key, no Razorpay live key, no webhook secret in tracked files —
   the pattern scan found none, and `.gitleaks.toml` has project-specific rules for
   exactly those three.
7. **`apps/mobile/dist/` is tracked on purpose.** `.gitignore` documents why: the
   Cloudflare Worker serves it as static assets, so a deployed Worker with a stale
   asset directory is worse than a 14 MB repo. Consequence worth stating: the
   bundle embeds the `anon` key and the project URL, which is expected.

### Secrets inventory (names only)

`SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_PUBLISHABLE_KEYS,
SUPABASE_SECRET_KEYS, SUPABASE_DB_URL, SUPABASE_JWKS, GEMINI_API_KEY, GEMINI_MODEL,
GROQ_API_KEY, GROQ_MODEL, OPENROUTER_API_KEY, OPENROUTER_MODEL,
OPENROUTER_MODEL_FALLBACK, ALLOW_ZAFFY_ANON, ENRICH_TOKEN, CATALOG_INGEST_TOKEN,
RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, NOTIFY_SWEEP_SECRET,
SEND_SMS_HOOK_SECRET, FAST2SMS_API_KEY, EXPO_PROJECT_ID, DIAG_TOKEN, SEND_TEST_TOKEN`

Rotation rules that follow from this list: `RAZORPAY_KEY_SECRET` and
`RAZORPAY_WEBHOOK_SECRET` rotate together with the dashboard, and a rotation is not
done until one webhook has been replayed successfully; `DIAG_TOKEN` and
`SEND_TEST_TOKEN` are test scaffolding — F3 is the same class of problem and both
should be deleted rather than rotated when the testing they serve is over.

---

## 4. Re-running this audit

```sql
-- RLS coverage and deny-all tables
select count(*) filter (where relrowsecurity) as rls_on,
       count(*) filter (where not relrowsecurity) as rls_off
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r';

select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  and not exists (select 1 from pg_policies p
                   where p.schemaname = 'public' and p.tablename = c.relname)
order by 1;

-- definer functions without a pinned search_path
select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where p.prosecdef and n.nspname in ('public','private')
  and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=%';

-- what anon can reach
select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE');

select tablename, policyname, cmd, roles::text from pg_policies
where schemaname = 'public' and roles::text like '%anon%';

-- auth posture
select * from auth.config;  -- or get_auth_config through the connector
```

Repeat quarterly, and after every migration batch.

---

## 5. Approval rule

F1, F2 and F6 were applied on 2026-12-14 as `150_security_audit_reconciliation.sql`
after a snapshot (`docs/DEPLOY_LOG_2026-12-14.md`). **F3 was not, and could not be,
cleared from this environment** — `auth` exposes no such column and the connector's
auth-config tool does not carry the field. It needs the dashboard
(Authentication → Providers → Phone → test OTP) or
`PATCH /v1/projects/<ref>/config/auth`. Until then the bypass is live.
