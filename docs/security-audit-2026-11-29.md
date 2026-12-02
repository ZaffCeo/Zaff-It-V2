# Security Audit — 2026-11-29 (Wave 18)

Scope: full repo (Expo RN app, Supabase Postgres/RLS/RPCs, 15 edge functions,
Cloudflare Worker web deploy, git history). Method: static sweep + live DB probing via
SQL role-simulation + config inspection. Every finding below is explained and
either FIXED (this PR) or explicitly deferred with the reason.

Legend: ✅ FIXED this PR · ✅ ALREADY-CLEAN (verified) · ⚠️ DEFERRED (reason)

## 1. Secrets & Environment

| Item | Status | Evidence |
| --- | --- | --- |
| No real secrets in git history | ✅ ALREADY-CLEAN | `git log --all -p` sweeps for `rzp_live`, `sk_live`, `AIzaSy`, `ghp_`, `xox`, service-role JWT literals → only `.env.example` placeholders ever committed. Zero hits. |
| No real `.env` tracked | ✅ ALREADY-CLEAN | `git ls-files` → only `.env.example` files (placeholder values). `.gitignore` covers `.env`, `.env.local`, `.env.*.local`. |
| Secrets live in platform vaults | ✅ ALREADY-CLEAN | Edge-fn secrets (GEMINI/GROQ/OPENROUTER/R2/RAZORPAY/QA_AUTH_TOKEN) are Supabase project secrets, read via `Deno.env.get` — never in repo. |
| Client-exposed vars are public-by-design | ✅ ALREADY-CLEAN | `EXPO_PUBLIC_*` set contains only anon key, Razorpay PUBLIC key id, Sentry DSN, Posthog key, app config. No `SERVICE_ROLE`/secret in any `EXPO_PUBLIC_*`. README explicitly bans secrets in `.env`. |
| Exposed files (dumps/backups) | ✅ ALREADY-CLEAN | No `.bak`/dump/service-account JSON tracked; SQL only under `infrastructure/database/` mirrors. |

## 2. Authentication & Access

| Item | Status | Explanation |
| --- | --- | --- |
| Password hashing | ✅ ALREADY-CLEAN / N/A | App is OTP-only (Supabase phone OTP + Demo OTP). No user password path exists. Only QA accounts (service-created, token-gated `qa-auth-bridge`, allowlisted phones) use deterministic passwords — managed server-side by Supabase (bcrypt), never typed by users. Nothing to hash client-side. |
| Role-based access control | ✅ ALREADY-CLEAN (server-enforced) | RBAC is enforced by **RLS**, not the client: `user_roles` select own-or-admin, write admin-only (`is_admin()`); 90/90 public tables have RLS ON; **zero** anon INSERT/UPDATE/DELETE policies exist (anon = read-only catalogue). Role escalation from the client is structurally impossible. |
| "Hide admin routes" | ✅ ALREADY-CLEAN | RootNavigator mounts admin/merchant/rider surfaces only when the session role matches (branch-swap). Demo `/admin` role-param login is dev-only (`EXPO_PUBLIC_ENV !== 'production'` gate, AUD-LOW-6; proven in `docs/security/attack-results.json`). Admin *data* is RLS-gated regardless of client routing. |
| JWT/session hardening | ✅ ALREADY-CLEAN | Auth config: JWT exp 3600s, refresh-token rotation ON, reuse interval 10s, anonymous users disabled, email signups irrelevant to app flow, SMS OTP rate-limit 30/h, OTP len 6 / exp 60s. |

## 3. Input & API Protection

| Item | Status | Explanation |
| --- | --- | --- |
| XSS | ✅ ALREADY-CLEAN | No `dangerouslySetInnerHTML`/`innerHTML`/`eval` in app code. The only HTML surface (invoice print/export) escapes all dynamic fields via `escHtml` (7 call-sites, PR #68). |
| Form sanitization | ✅ ALREADY-CLEAN | All inputs are RN `TextInput`s (no DOM injection); server paths re-validate (`cart-preview` zod-free explicit checks, `checkout-create-order` zod schema, OCR clamps name≤80/qty 1-50/items≤40, geocode query≤120 chars). |
| Rate limiting — **geocode-makrana** | ✅ FIXED (v2 LIVE) | Was: JWT-verified but unlimited → free-OSM proxy-hammering. Now: `check_rate_limit('geocode:<uid>', 20/min, DB-authoritative)` → `429 RATE_LIMITED`. |
| Rate limiting — **parchi-ocr** | ✅ FIXED (v2 LIVE) | Was: JWT-verified but unlimited → Gemini cost abuse. Now: `check_rate_limit('parchi:<uid>', 10/min)` → `429 RATE_LIMITED`. |
| Rate limiting — zaffy | ✅ ALREADY-CLEAN | In-memory + DB `check_rate_limit` (10/min user, 120/min global). |
| Endpoint auth matrix | ✅ ALREADY-CLEAN | 8 fns `verify_jwt=true`; the 7 with `verify_jwt=false` each carry their own verified gate: razorpay-webhook (HMAC-SHA256 signature), catalog-ingest (`x-ingest-token`), catalog-enrich (`x-enrich-token`; query-string token removed earlier), qa-auth-bridge (`x-qa-token` + phone allowlist), order-lifecycle/parchi-ocr/geocode-makrana (manual `auth.getUser()` → 401). |

## 4. Configuration & Headers

| Item | Status | Explanation |
| --- | --- | --- |
| Security headers (web) | ✅ FIXED | `worker/index.ts` now sets HSTS (2y, preload), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/mic/geo/payment self), DNS-prefetch. (Originally via `vercel.json`; moved to the Worker when hosting moved to Cloudflare.) |
| Content-Security-Policy | ⚠️ DEFERRED | Expo web bundles require inline scripts/styles; a wrong CSP breaks the deployed app and cannot be verified from this sandbox (no egress to the live site). Ship CSP **after** a device-test pass; exact candidate documented in this file's section below. |
| CORS on edge functions | ✅ ALREADY-CLEAN (documented decision) | All 15 fns send `Access-Control-Allow-Origin: *` — safe here because every state-changing fn requires a Bearer JWT / HMAC signature / secret header (CORS is not the security layer for token-authed APIs; Supabase's own hosted API does the same). Native apps send no `Origin` header and are unaffected by CORS. Restricting origins adds breakage risk (preview domains) with no real gain while tokens gate everything. |
| Debug mode | ✅ ALREADY-CLEAN | Demo OTP double-gated (`EXPO_PUBLIC_ENV !== 'production'` && `EXPO_PUBLIC_DEMO_OTP !== 'false'`). Sandbox/preview harness stubs never ship (`tsconfig` excludes tests). |

## 5. Database & Dependencies

| Item | Status | Explanation |
| --- | --- | --- |
| **wallet_spendable cross-user read (Medium)** | ✅ FIXED (058 + 058b, applied live) | Was: granted to `authenticated` with NO ownership check — any logged-in user could read ANY user's coin balance by uuid. Now: self / admin / `service_role` / claims-less SECURITY DEFINER (cron expiry sweep) only. Live-verified: self ✅ (5807), cross-user → exception, anon → permission denied, service-role claims → ok, claims-less definer → ok. 058b fixed 058's own bug (`auth.uid()` cast crash on sub-less service JWTs — caught before it broke `cart-preview`). |
| RLS coverage | ✅ ALREADY-CLEAN | 90/90 tables RLS ON. 8 tables with zero policies (rate_limit_events, geocode_cache, ops tokens, wallet grants…) = deny-by-default service-only tables — correct pattern. |
| Client write surface | ✅ ALREADY-CLEAN | `wallet_ledger` has NO insert/update/delete grants for clients (coins move only via SECURITY DEFINER RPCs or service role). Money math remains integer-paise. |
| Dependencies | ✅ ALREADY-CLEAN (documented) | `npm audit --omit=dev`: 0 high/critical; 3 moderate = transitive `minimatch` inside `@expo/fingerprint` (fix requires Expo 58 major upgrade — deferred). Outdated majors (expo 58, flash-list 2.3, async-storage 3) deferred: majors need EAS rebuild + regression pass, not a security-panic change. |
| Unused packages | ✅ ALREADY-CLEAN (documented) | Import-scan flagged `expo-location`, `expo-constants`, `expo-linking`, `expo-build-properties`, `react-dom`, `react-native-web`, `react-native-screens`, `react-native-svg`, `react-native-worklets` — all are app.json config-plugin requirements or platform-runtime requirements (web render, navigation, lucide→svg, reanimated→worklets). No provably-dead package removed. |
| Database access posture | ✅ ALREADY-CLEAN | Service key exists only in edge-fn env; clients hold anon key + JWT; RLS is the authorization layer. |

## Deferred work (explicit, with reasons)

1. **CSP header** — needs a live preview to tune script/style/img/connect sources without breaking expo web. Candidate (to verify on device): `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.razorpay.com https://checkout.razorpay.com https://*.sentry.io https://*.posthog.com; frame-ancestors 'none'; base-uri 'self'`.
2. **Expo 58 upgrade** (removes the 3 moderate audit findings transitively) — major-version migration with EAS rebuild + device regression; scheduled, not urgent (no high/critical).
3. **Anonymous/global (per-IP) limits** for unauthenticated flood — current limits are per-uid (JWT required on all cost-bearing paths anyway); per-IP needs an edge CDN layer decision.

## Verification log (this PR)

- 058/058b applied via create_migration; live role-simulation probes (authenticated/self, authenticated/cross-user, anon, service_role, claims-less definer) — all 5 behave as designed.
- geocode-makrana v2 + parchi-ocr v2 deployed (deno check passes; repo mirrors match deployed bodies).
- `tsc --noEmit` 0 errors; harness `HOME_SMOKE_OK` + `LOGIN_SESSION_OK` + `TIERS_OK` all green.

## 6. Post-report additions — findings in the audit fixes themselves (PR #72 CR rounds, all fixed)

CodeRabbit disposition rounds on PR #72 surfaced 3 security issues in the
Wave-18 fixes. Every one is explained, fixed, deployed/applied live, and
re-verified:

1. **CWE-799 (Major) — caller-chosen GC window wiped GLOBAL rate-limit history.**
   `check_rate_limit` was granted to `authenticated`; its cleanup deleted
   `rate_limit_events` older than the CALLER-passed `p_window_sec` for EVERY
   key. Any logged-in user could call it directly with `p_window_sec: 1` and
   erase geocode/parchi/zaffy/zaffid/ad_event history, then reset their own
   quota. **Fix (059, live):** EXECUTE revoked from authenticated — every
   caller is an edge fn on the service key, windows live in server-side fn
   code only; GC now scoped to THIS key's rows.
2. **CWE-362 — count+insert race.** Concurrent calls for the same key could
   all read the same count and each insert, exceeding `p_max`. **Fix (059 +
   059b, live):** per-key `pg_advisory_xact_lock` before the count; admission
   stamped with `clock_timestamp()` AFTER the lock (a plain `now()` would
   record txn-start time and let queued requests overshoot the window).
3. **CWE-636 — fail-open rate limiting.** geocode-makrana/parchi-ocr rejected
   only `false`; an RPC ERROR (`{data:null,error}`) passed through with no
   admission record. **Fix (v3 deployed both fns):** proceed ONLY on explicit
   `true`; RPC error → `503 RATE_LIMIT_UNAVAILABLE` (fail-closed).

Live probes after fixes: authenticated → `permission denied for function
check_rate_limit`; service_role → `true`; wallet_spendable cross-user →
exception; self/admin/service/claims-less-definer → allowed as designed.
Client-facing summary: WalletScreen additionally got stale-run guards,
honest tier-retry state, and a seed/loaded/error ledger state so demo rows
can never pose as the real statement.
