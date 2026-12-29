# ZAFF-IT — Security Findings

**Date:** 2026-12-09 · **Commit:** `d31af12` · **Classification:** Confirmed vs Theoretical is stated per item.
**Related:** `AUDIT_REPORT.md` (full findings), `TEST_COVERAGE_REPORT.md`, `PRIORITIZED_REMEDIATION_PLAN.md`.

## 0. Attack surface

| Surface | Entry points | Authentication |
|---|---|---|
| Supabase PostgREST | 117 tables, 105 functions | JWT + RLS; `anon` has SELECT-only grants (065) |
| Edge Functions | 17 functions | Supabase JWT, webhook HMAC, or a per-function secret |
| Cloudflare Worker | static web app | none; security headers + CSP |
| R2 bucket | presigned PUT | Supabase JWT + role check, 120 s URL |
| Razorpay | webhook + refund API | HMAC SHA-256; admin JWT for refunds |
| pg_cron | 10+ scheduled jobs | owner/service role only |

## 1. Confirmed security findings

### S-1 · HIGH (was CRITICAL) · Rider `delivery_tasks` writes — the RLS layer was already closed

**Corrected after the executable test.** `005_security_hardening.sql:53` drops
`delivery_tasks_rider_or_admin_update` (written in 002) and leaves only
`delivery_tasks_admin_update USING (is_admin())`. A rider has no UPDATE path on the table. On a
disposable database the attack below affects **0 rows** and changes nothing
(`infrastructure/tests/financial_authority_tamper.sql`, checks A1 and A2).

**Exploit attempt (the text below is what the test sends, not a working attack):**
```
PATCH /rest/v1/delivery_tasks?id=eq.<own-task>
Authorization: Bearer <rider jwt>
{"rider_payout_paise": 50000, "status": "delivered"}
```

**The real defect on this table is the opposite one.** The shipped rider app
(`useRiderTask.ts`) writes `status: 'accepted'` and `status: 'picked_up'` directly, and no rider UPDATE
policy exists, so both writes land on 0 rows. `.throwOnError()` does not raise on 0 rows, so the app
reports success and the task never moves. See `AUDIT_REPORT.md` **C-1**.

**Status:** defence in depth kept — migration 091 rejects client writes to `rider_payout_paise`,
assignment, distance and the terminal statuses, proven by tamper checks G1, G2 and G4 with a
rider-scoped policy restored inside the test transaction. The rider RPC/policy gap is open.

### S-1a · HIGH · Migration 091 first draft raised on every app-role `delivery_tasks` write

It named `NEW.pickup_otp` / `NEW.delivery_otp`, columns that 005 dropped, so Postgres raised
`record "new" has no field "pickup_otp"` before any check ran. Fixed; the guard now names only existing
columns. Found by tamper check G3 on a disposable database, not by any static gate.

### S-1b · HIGH · Migration 091 first draft blocked the service-role delivery commit

The exemption required `request.jwt.claim.role IS NULL`, but PostgREST sets that claim to
`service_role` on a service-key request. Every `order-lifecycle` delivery write would have failed.
Fixed: the exemption is now by role (`current_user IN ('postgres','supabase_admin','service_role')`).
Proven by tamper check S1 with the realistic claim present.

---

### S-2 · CRITICAL · Merchant can forge delivery and seller settlement

Full evidence: `AUDIT_REPORT.md` **C-2**. A store owner holds table-wide `UPDATE` on their orders; the
settlement trigger fires on `status='delivered'`.

**Exploit (pre-091):**
```
PATCH /rest/v1/orders?id=eq.<own-order>
Authorization: Bearer <merchant jwt>
{"status": "delivered"}
```

**Status:** fixed in source — `REVOKE UPDATE ON public.orders FROM authenticated, anon` (091).

---

### S-3 · HIGH · Financial authority gap: refunds have no executor

Not an intrusion, but a security-control failure: state can reach `refund_pending` with no path to
`refunded` (`AUDIT_REPORT.md` **H-1**). In threat terms, the system records an obligation it cannot
discharge, and there is no compensating control except a human reading the admin screen.

---

### S-4 · HIGH · Refund double-payout through missing seller reversal

Full evidence: `AUDIT_REPORT.md` **H-7**. Confirmed by absence: `entry_type='refund_debit'` is allowed by
the schema and written by no function. Every refund pays the customer **and** leaves the seller credit
intact. This is a financial-integrity vulnerability, not a code-style issue.

---

### S-5 · MEDIUM · Unbounded authenticated endpoints (denial of service / cost)

`checkout-create-order`, `cart-preview`, `order-lifecycle`, `razorpay-create-refund` and
`r2-presign-upload` do not call `check_rate_limit` (only Zaffy, OCR and geocode do).
`order-lifecycle` also parses JSON without a byte cap.

**Impact:** an authenticated account can exhaust database connections, inflate Razorpay order creation,
fill `audit_logs`, and trigger push/notification work.
**Correction:** per-user DB rate limit on each endpoint; body cap in `order-lifecycle`.
**Status:** fixed — `check_rate_limit` (fail-open) on checkout-create-order (12/min),
cart-preview (60/min), order-lifecycle (30/min, plus a 64 KB body cap answering 413),
razorpay-create-refund (10/min) and r2-presign-upload (30/min).

---

### S-6 · MEDIUM · Unbounded object upload

`supabase/functions/r2-presign-upload/index.ts` signs `content-type` and `host` only. There is no
`content-length` in the signed request and no declared size in `uploadRequestSchema`.

**Impact:** a merchant/rider account can store arbitrarily large objects at the platform's cost.
**Correction:** require `size_bytes` (≤ 5 MB images, ≤ 10 MB PDF), sign `content-length`, reject mismatch at R2.
**Status:** fixed — `r2-presign-upload` now requires a declared `size_bytes`
(5 MB images / 10 MB PDF caps), signs `content-length` alongside
`content-type;host`, and returns `required_headers` so the client must send the
exact length it declared. Sole app caller (`RequestItScreen`) updated to match.

---

### S-7 · LOW · Non-constant-time secret comparison

`supabase/functions/notify-sweep/index.ts:221-226` compares `Bearer <secret>` with `!==`.
`razorpay-webhook` already implements `timingSafeEqual`; reuse it.
**Exploitability:** practical timing attack over the public internet against a 32+ byte secret is very low.
**Status:** fixed — `notify-sweep` compares with a module-level constant-time
`secretsEqual` (same shape as razorpay-webhook) and still fails closed when
`NOTIFY_SWEEP_SECRET` is unset.

---

### S-8 · LOW · Business data exposed to customers

`delivery_tasks_select_scoped` (`002_rls_policies.sql:401`) lets the order’s customer read the rider’s
`rider_payout_paise`. It is not a payment control, but it discloses rider economics to every customer.
**Correction:** expose a customer-safe view or move payout to a separate table.
**Status:** fixed — migration 237: column-level SELECT for `authenticated` excludes
`rider_payout_paise` (all other columns + RLS row scoping unchanged); the payout is
reachable only via the definer RPC `rider_task_payout()` scoped to the task's rider
(or an admin). `useRiderTask` repointed to the RPC. Regression test in
`scripts/test-backend-delivery.mjs` ("S-8: rider_payout_paise is not customer-readable").

---

## 2. Theoretical risks (not confirmed)

| ID | Risk | Why it is theoretical here |
|---|---|---|
| T-1 | XSS steals the web session from `localStorage` | `worker/index.ts` sets a CSP with `object-src 'none'`, no `unsafe-eval`, `frame-ancestors 'none'`. `unsafe-inline` is required by the Expo bootstrap, so a DOM-XSS would still work — no XSS sink was found in this review. |
| T-2 | JWT replay after sign-out | Tokens are short-lived Supabase JWTs; server-side revocation is not used. Standard for the platform. |
| T-3 | Timing attack on `notify-sweep` (S-7) | Needs many samples against a service-to-service endpoint; no evidence of exploit. |
| T-4 | SQL injection | All application queries are parameterized through `supabase-js`/PostgREST; dynamic SQL exists only in migrations using `format()` with catalog identifiers. No user input reaches it. |
| T-5 | IDOR on addresses/orders/carts | Ownership is checked in RLS **and** in the RPC (`user_id = auth.uid()`). `cart-preview` re-checks `addresses.user_id`. The 4 cross-tenant SQL suites exist but do not run in CI (M-3). |
| T-6 | Webhook forgery | HMAC over the raw body, timing-safe, secret from env, amount and currency checked against the payment row. No bypass found. |
| T-7 | Service-role key leak | No key in the tree; `.env` files are not committed; only Edge env holds it. `gitleaks`, CodeQL, Semgrep and Trivy run in `security.yml`. |
| T-8 | Dependency supply chain | `npm audit --omit=dev`: 3 moderate, all `minimatch` through `@expo/fingerprint` (build tooling, not runtime). The offered fix is a breaking downgrade to `expo@52`; accepted risk. |

## 3. Controls verified working

- **RLS coverage:** 117 tables, every table has RLS or is deny-all by design (`check-db-invariants`).
- **Function hardening:** 94 `SECURITY DEFINER` functions, all with a pinned `search_path`.
- **Anon lockdown:** 065 revokes `INSERT/UPDATE/DELETE` and sequence usage from `anon` on every public table,
  and revokes `EXECUTE` on the admin/money RPCs from `PUBLIC` **and** `anon` (the PUBLIC-grant trap is documented).
- **Role writes:** `user_roles` is admin-only; a user cannot grant themselves a role.
- **Verification forgery:** `verification_requests` direct insert was revoked in 060.
- **Impersonation guards:** `guard_order_item_immutable` and `guard_order_amounts_immutable` use SECURITY INVOKER
  (a DEFINER version was a proven no-op in 081).
- **Webhook idempotency:** `webhook_events` is deny-all, unique per `(provider, event_type, entity_id)`.
- **OTP:** SHA-256 hashes, attempt cap, TTL, consumption, customer-only disclosure (085).
- **Refund claim-before-call:** Razorpay refunds are claimed in the DB before the network call; unknown
  outcomes stay `pending` so nobody retries into a double payout.
- **Web security headers:** HSTS, CSP, nosniff, DENY framing, `no-cache` for HTML.
- **Checkout idempotency:** UUID header required; canonical payload hash; conflicting replay → 409.

## 4. Logging and sensitive data

- No `console.log` in shipped source. Five tagged `console.warn/error` diagnostics.
- `razorpay-webhook` stores the full webhook payload in `payments.webhook_payload` — contains payment ids and
  amounts, no card data. Access is RLS-scoped to the customer, merchant and admin.
- `auth-delete-account` anonymizes name/phone/email and bans the auth user when financial history exists.
- Error envelopes carry `request_id`, never stack traces or SQL text.

## 5. What was not verified

- No penetration test was run against a live deployment.
- No RLS policy was executed; all policy claims are static reads.
- No browser exploit was attempted; the CSP claim is from the header definition, not from a rendered page.
- No secret scan of git history beyond the repo's configured `gitleaks` rules.
