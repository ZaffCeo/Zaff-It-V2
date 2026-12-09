# ZAFF-IT — Test Coverage Report

**Date:** 2026-12-09 · **Commit:** `d31af12` (+ Phase 1 changes in working tree)
**Measured:** `npm test` → **592 pass, 0 fail, 0 skipped**, 62 test files, 15.1 s.
**Runner:** `node --test` over `apps/mobile/__tests__/*.test.ts` and `packages/shared/__tests__/*.test.ts`.

## 1. What the suite is

| Layer | Files (examples) | How it tests |
|---|---|---|
| Pure logic | `money-formatting`, `pricing-parity`, `pricing-security`, `feed-plan`, `serviceability`, `cart-promo`, `wallet-rewards`, `zaffy-*` | Calls the function, asserts output |
| Hook behaviour | `use-async-data`, `use-screen-load`, `web-session-storage` | Instantiates the hook/store with fake inputs; checks races, unmount and storage |
| Source contracts | `refund-function-contract`, `order-lifecycle-contract`, `shield-invariants`, `financial-authority-guards`, `migration-drift`, `grant-hygiene`, `variant-isolation`, `icon-font-budget` | Reads source/migrations as text and asserts invariants |
| Static quality | `a11y-pressable-labels`, `i18n-parity`, `i18n-audit-coverage`, `architecture-boundaries`, `dead-exports`, `style-tokens` | Counts/compares over the tree |
| Browser smoke (CI only) | `scripts/smoke-web.mjs` | Serves `apps/mobile/dist`, checks feed geometry and that all four tabs switch |

There are **no component render tests** (no React Native Testing Library), **no Edge Function handler tests**
(the Deno functions are checked for type/syntax only), and **no database execution** in the default gate.

## 2. Database and RLS coverage

| Suite | Exists | Runs in CI | What it proves |
|---|---|---|---|
| `infrastructure/tests/cross_tenant_rls.sql` | yes | **no** | Customer/merchant/rider cannot read or write another tenant's rows |
| `infrastructure/tests/cross_tenant_merchant_rider.sql` | yes | **no** | Merchant/rider takeover attempts, unassigned-pool reach |
| `infrastructure/tests/pricing_tamper.sql` | yes | **no** | Client cannot rewrite price/total |
| `infrastructure/tests/shield_tamper.sql` | yes | **no** | OTP replay, COD ledger mutation, risk-score tampering |
| `infrastructure/tests/financial_authority_tamper.sql` | yes | **no** | 091: rider payout/`delivered` writes, merchant `orders.status`, `service_role` delivery path, all five shipped locales; 092: accept/pickup RPCs (X succeeds, Y refused, retry idempotent, signed-in non-rider refused by both with the status unchanged) |
| `apps/mobile/__tests__/grant-hygiene.test.ts` | yes | **yes** | Static grant rules (PUBLIC revoke, CREATE OR REPLACE ordering) |
| `apps/mobile/__tests__/shield-invariants.test.ts` | yes | **yes** | Static properties of 082–086 (not execution) |

**Conclusion:** the tests that can prove an RLS policy is correct now run in CI. The `sql-tamper` job in
`.github/workflows/ci.yml` builds a throwaway PostgreSQL 16 database from the migrations and runs all
five suites; a red suite fails the build. Before that job, `schema`, grants and function bodies were
reviewed as text only — exactly where C-1 and C-2 lived.

### 2a. First real execution of a tamper suite (2026-12-09)

`financial_authority_tamper.sql` was written and executed against a disposable PostgreSQL 16.16 cluster
(bare Postgres plus a small Supabase shim: `auth.users`, `auth.uid()`, roles, `pg_cron`). It runs green, and
it found two defects that every static gate missed: the 091 guard named columns that 005 had dropped, and
the 091 service-role exemption would have blocked real delivery commits. Both are fixed. Mutation runs
(drop the trigger, re-grant `orders` UPDATE, replace the guard body with `RETURN NEW`) each make the suite
fail, so it is not a test that passes for the wrong reason.

It also showed that the rider RLS policy was dropped by 005, which corrects the first pass of the audit
(C-1) and exposes the rider app's zero-row writes. Reproduction steps: `AUDIT_REPORT.md` Appendix A.

After that run, all five SQL suites execute on the disposable database and pass:

```
infrastructure/tests/disposable/run.sh test
PASS  cross_tenant_merchant_rider.sql
PASS  cross_tenant_rls.sql
PASS  financial_authority_tamper.sql
PASS  pricing_tamper.sql
PASS  shield_tamper.sql
suites failed: 0
```

Getting there needed six fixture fixes in the three suites that had never run: a `stores.area` column that
does not exist, two missing `auth.users` rows in `cross_tenant_rls`, a `rider_locations` insert that RLS
refuses (now caught), an `orders` UPDATE that 091 turns into `42501` (now accepted as a refusal), A9's
hard-coded `8000` baseline, and A10's `UPDATE … SET 1=1`, which is a parse error and had never executed.

## 3. Coverage against the required test classes

| Required class | Status | Evidence |
|---|---|---|
| Unit tests | **Good** | 592 passing; money, pricing, promo, wallet, Zaffy, i18n, hooks |
| Integration tests (function handler + DB) | **Missing** | No test invokes an Edge Function handler or a real Postgres |
| RLS authorization tests | **Exists, runs in CI** | 5 SQL suites via `infrastructure/tests/disposable/run.sh all`, job `sql-tamper` in `.github/workflows/ci.yml`; `scripts/run-rls-tests.mjs` also works but needs `DATABASE_URL` |
| End-to-end tests | **Partial** | Web smoke only (render + tabs). No purchase, refund or rider flow |
| Duplicate payment/order tests | **Static only** | Idempotency contract is pinned by text; no concurrent replay test |
| Concurrent inventory tests | **Missing** | `FOR UPDATE` logic is reviewed, never stressed |
| Network timeout / retry tests | **Missing** | Checkout and refund fetches have no timeout/TL test |
| Regression tests for fixed bugs | **Good** | Each historical bug has a named test (`refund-function-contract`, `shield-invariants`, `financial-authority-guards`) |
| Accessibility tests | **Partial** | Count threshold on pressable labels; no screen-reader run |
| Performance tests | **Missing** | No bundle budget test for JS chunk size |

## 4. Test gaps mapped to audit findings

| Finding | Required proof | Status |
|---|---|---|
| C-1 rider payout/status write | Live SQL: rider `UPDATE delivery_tasks SET rider_payout_paise=…` affects 0 rows / raises | **Static added**; live SQL pending |
| C-2 merchant order status write | Live SQL: merchant `UPDATE orders SET status='delivered'` → `42501`; service_role works | **Static added**; live SQL pending |
| H-1 refund executor | Cancel captured order → claim + complete_refund → order `refunded`; seller debit written | **Covered** (`refund_execution.sql`) |
| H-2 refund mode | Contract test asserting the DB writer's value is accepted | **Added** (`refund-function-contract.test.ts`) |
| H-3 wallet on expiry | Live SQL: order with coins → sweeper → ledger credit + `used_count` restored | **Static added**; live SQL pending |
| H-4 refund button | Static: screen does not send `request_refund`; component: tapping opens return modal | **Static added**; component missing |
| H-5 OTP atomicity | Failure injection after OTP verification; retry must work or be delivered | **Missing** |
| H-6 rate limit | N+1 requests → 429 and no order row | **Missing** |
| H-7 seller reversal | Deliver → refund → build settlements → net ≤ 0 | **Covered** (`refund_execution.sql`) |
| H-8 language persistence | Live SQL update for `mwr` and `hi-Latn` | **Static added**; live SQL pending |
| M-1 CI gates | Break a grant; CI must fail | **Missing** |
| M-2 feature audit | Add a fake RPC; script must exit 1 | **Missing** |
| M-3 RLS suites | Run the 4 SQL suites against a disposable branch | **Missing** |
| M-6 a11y | Raise threshold per fixed file | Existing counter |
| M-11 PWA | Lighthouse installability (manifest + SW) | **Missing** |

## 5. What was newly added in Phase 1

- `apps/mobile/__tests__/financial-authority-guards.test.ts` — 9 tests covering orders revoke, delivery-task
  column guard, terminal-status guard, SECURITY INVOKER, rider flow preservation, wallet/coupon refund,
  language constraint, and the refund button.
- `apps/mobile/__tests__/refund-function-contract.test.ts` — the COD-refusal test now also asserts the
  database writer's `razorpay_refund` value is in the accepted set.

**Result:** 592 pass, 0 fail; `typecheck` 0; `structure:check` OK; ESLint on the changed files 0 errors
(2 pre-existing `react-hooks/purity` warnings in `OrdersAndSupportScreen`).

## 6. Honest limits

These tests are fast and they caught real regressions, but a green suite here does **not** mean the money
paths work. Two of the three critical findings in this audit would have passed every static test. The next
test investment should be a disposable Supabase branch and one Playwright purchase/refund flow, not more
source-text assertions.
