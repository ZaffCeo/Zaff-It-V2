# ZAFF-IT — Prioritized Remediation Plan

**Date:** 2026-12-09 · **Commit:** `d31af12` · **No production deployment has been made.**
Severity and evidence for each item: `AUDIT_REPORT.md`. Security view: `SECURITY_FINDINGS.md`.
Test requirements: `TEST_COVERAGE_REPORT.md`.

## Operating rules for every phase

1. One phase, one PR-sized change. No feature work on top of an open Critical.
2. The database is the authority for money and state. Do not move either into the client.
3. Every phase runs the same gate before review:
   ```bash
   npm run typecheck && npm test && npm run structure:check \
     && node scripts/check-grant-hygiene.mjs \
     && node scripts/check-migration-drift.mjs --static
   ```
4. A migration is not “done” until the matching SQL test is written and run against a disposable branch.
5. Rollback is written in the migration header before it is applied.

---

## Phase 1 — Close client write authority — **IMPLEMENTED IN TREE**

**Fixes:** C-1, C-2, H-2, H-3, H-4, H-8
**Files**
- `infrastructure/database/091_financial_authority_and_client_write_guards.sql` (new)
- `supabase/functions/razorpay-create-refund/index.ts`
- `apps/mobile/src/screens/customer/orders/OrdersAndSupportScreen.tsx`
- `apps/mobile/__tests__/financial-authority-guards.test.ts` (new)
- `apps/mobile/__tests__/refund-function-contract.test.ts`

**What changes**
| Finding | Change |
|---|---|
| C-1 | `guard_delivery_task_write` (SECURITY INVOKER) rejects client writes to assignment, payout, distance and OTP columns, and client transitions to `delivered`/`failed`. Rider `accepted` / `picked_up` still work. |
| C-2 | `REVOKE UPDATE ON public.orders FROM authenticated, anon`. No client file updates orders directly. |
| H-2 | Refund function accepts `razorpay` and `razorpay_refund`; contract test ties the DB writer's value to the accepted set. |
| H-3 | Expiry sweeper credits redeemed wallet coins back (180-day lifetime) and decrements the coupon use. |
| H-4 | “Request Refund” opens the implemented return RPC and is shown only for delivered orders. |
| H-8 | `profiles.preferred_language` accepts `en, hi, mwr, hi-Latn, hinglish`. |

**Verification already run**
```
npm run verify   13/13 gates green (after `npm run build` refreshed apps/mobile/dist)
typecheck        exit 0
npm test         592 pass / 0 fail
structure        OK — 236 files, 12 rules
eslint           changed files: 0 errors (2 pre-existing warnings)
check:db         104 migrations · 117 tables · 105 functions (94 SD)
grant            OK — 7 service-role-only exceptions
drift            OK
export           OK — dist rebuilt and fingerprint current
prettier         new/changed test files clean; OrdersAndSupportScreen was already
                 non-Prettier at HEAD, so its baseline failure is unchanged
```

**Proven on a disposable database (2026-12-09)**
```
infrastructure/tests/disposable/run.sh all   # PG 16.16 + Supabase shim + 104 migrations
infrastructure/tests/financial_authority_tamper.sql   ALL CHECKS PASSED (17 checks)
```
- Rider payout and `delivered` writes: 0 rows under shipped RLS, guard exception on a row RLS allows.
- Merchant `orders.status='delivered'`: `permission denied for table orders`, no settlement row.
- `service_role` with the real `role: service_role` claim still completes a delivery.
- `en`, `hi`, `mwr`, `hi-Latn`, `hinglish` each save and read back; `klingon` still rejected.
- Mutation runs (trigger dropped, `orders` UPDATE re-granted, guard body gutted) each fail the suite.

**Two 091 defects found and fixed by that run:** the guard named columns 005 had dropped
(`NEW.pickup_otp`), and the service-role exemption required a missing JWT claim. Both are now
`AUDIT_REPORT.md` C-1a and C-1b.

**Not yet proven**
- The migration has not been applied to staging or production.
- The Edge Function has not been deployed.
- The UI change has not been opened in a browser or on a device.

**Apply order (requires explicit approval)**
1. Apply `091` to staging; run the extended cross-tenant SQL suite.
2. Deploy `razorpay-create-refund` (accepting both modes is backward compatible).
3. Ship the client change.
Acceptance: merchant `UPDATE orders` → `42501`; rider `PATCH delivery_tasks` payout → refusal;
rider `accepted`/`picked_up` still succeed; a prepaid return refund returns 200.

**Done in this round (C-1, HIGH): the rider can accept and pick up from the app again.**
`infrastructure/database/092_rider_task_transition_rpcs.sql` adds `rider_accept_task(uuid)` and
`rider_confirm_pickup(uuid)`: SECURITY DEFINER with a pinned `search_path`, requiring a signed-in user,
`has_role('rider')`, `rider_id = auth.uid()` and a status allow-list, locking the row, retry-safe, and
stamping `picked_up_at` from `now()`. `useRiderTask.ts` calls them instead of writing the table.
Proven by `financial_authority_tamper.sql` T1–T7 on a disposable database: X accepts and picks up,
Y is refused on both, a retry is idempotent, and a signed-in non-rider is refused by both RPCs with the
task status unchanged. Removing the ownership check makes T1 fail; removing the role check makes T6
fail.

---

## Phase 2 — Make refunds executable and reversible (HIGH) — **IMPLEMENTED IN TREE** (migration 093, PR #218)

**Fixes:** H-1 (no executor for `refund_pending`), H-7 (no seller `refund_debit`)

**Files**
- `infrastructure/database/093_refund_execution_and_seller_reversal.sql` (new)
- `supabase/functions/razorpay-create-refund/index.ts` (accept `order_id` for cancellation refunds)
- `supabase/functions/razorpay-webhook/index.ts` (write the seller debit in `refund.processed`)
- `infrastructure/database/031_w_seller_settlement.sql` successor or `092` replacement of
  `build_seller_settlements`

**Design**
1. One idempotent claim per order: `refunds.idempotency_key = 'ord_<order_id>'`.
2. `cancel_order_and_release_stock` (or a 5-minute service-only sweeper over `refund_pending` orders)
   creates the claim and the refund function executes it. Unknown outcomes stay `pending`.
3. On `refund.processed`: insert `settlement_ledger(entry_type='refund_debit', gross=…, commission=…, net=…)`
   in the same transaction as the customer credit, for both COD and Razorpay paths.
4. `build_seller_settlements` nets pending debits against pending credits; never pays a positive batch
   when the net is ≤ 0.

**Acceptance tests**
- Cancel a captured order twice → exactly one Razorpay refund call, one `refunds` row, order `refunded`.
- Deliver → refund (COD) → `build_seller_settlements` → batch net is 0 or negative.
- Webhook replay of `refund.processed` does not insert a second debit.

**Rollback:** drop the new claim rows by key prefix; restore the 051 `complete_manual_refund` body and the
031 settlement builder.

---

## Phase 3 — Harden the runtime edges (HIGH → MEDIUM)

**Fixes:** H-5 (OTP atomicity), H-6 (rate limit), S-6 (upload size), S-7 (constant-time compare)

**Files**
- `infrastructure/database/090_complete_delivery_atomic.sql` (new RPC)
- `supabase/functions/order-lifecycle/index.ts` (call the RPC; add streamed body cap)
- `supabase/functions/checkout-create-order/index.ts`, `cart-preview/index.ts` (call `check_rate_limit`)
- `supabase/functions/r2-presign-upload/index.ts` (`size_bytes`, signed `content-length`)
- `supabase/functions/notify-sweep/index.ts` (timing-safe compare)

**Acceptance tests**
- Inject a failure after OTP verification: either the order is delivered or the OTP is still usable.
- 11 checkout attempts in 5 minutes → the 11th is 429 and writes no order.
- Declared upload size 6 MB → 400; signed URL rejects a larger body.
- Secret comparison test against a fixed vector.

---

## Phase 4 — Make the gates real (MEDIUM)

**Fixes:** M-1, M-2, M-3

**Files**
- `.github/workflows/ci.yml` (add `local-gates` job: `node scripts/verify.mjs`)
- `.github/workflows/ci.yml` — **done**: `sql-tamper` job runs `infrastructure/tests/disposable/run.sh all`, so the five suites block a merge. A staging job with `variant:isolation` is no longer needed for this gap.
- `scripts/audit-features.mjs` (scan `SRC/variants/**`; `process.exit(1)` on broken RPCs)

**Acceptance**
- Delete one `GRANT` line → CI fails.
- Add a `.rpc('does_not_exist')` → CI fails.
- Six admin screens no longer reported unreachable.
- The 4 SQL suites run and pass on a disposable branch.

**Why now, not later:** every later phase depends on these gates to catch a regression. They are the
cheapest items in the plan (≈1 hour) and the repo already claims to have them.

---

## Phase 5 — Client architecture and UX debt (MEDIUM)

Ordered by risk, not by visibility.

1. **M-4** Move `ServicesScreen` (7 direct calls), `MerchantAdsScreen` (6), `AdminApprovalsScreen` (6)
   into `features/<area>/hooks/`. This is where the “No network connection” divergence comes from.
2. **M-5** Add the 11 ungated >600-line screens to `check-structure.mjs` at today's counts.
3. **M-6** Label the 20 unlabelled images and the 79 pressables, worst files first
   (`ZaffyChatScreen`, `MedicineScreen`, `AdminOpsBoardScreen`, `UniversalSearchScreen`, `RiderTasksScreen`).
4. **M-7** Move the SOS modal and rider strings first (safety), then the admin board.
5. **M-11** PWA: real 192/512 icons, `sw.js` cache-first shell, register in the web variant only.
6. **M-8** Split the 6.9 MB web chunk by role/route; delete the duplicated 1.8 MB Lottie WASM.

Acceptance: per-file a11y counter rises; new hooks own their error state; Lighthouse installability passes;
first-load JS measured before and after.

---

## Phase 6 — Documentation and hygiene (LOW)

**Fixes:** M-9, M-10, L-1 customer-safe delivery view, L-3 note in `.env.example`

- README migration sentence derived from the directory count, not a literal.
- Add the 8 missing Edge env names to `.env.example`.
- Convert `useRef(new Animated.Value()).current` to `useState(() => new Animated.Value())` in the top four
  files (~137 of 244 warnings).
- Document 091’s column authority in `docs/CODE_STRUCTURE.md` and `BACKEND_CONNECT.md`.

---

## Backlog table

| # | Item | Severity | Effort | Phase | Status |
|---|---|---|---|---|---|
| 1 | Rider payout/status write | Critical | 2 h | 1 | in tree |
| 2 | Merchant order status write | Critical | 1 h | 1 | in tree |
| 3 | Refund executor for `refund_pending` | High | 1 day | 2 | in tree (093) |
| 4 | Seller `refund_debit` reversal | High | 1 day | 2 | in tree (093) |
| 5 | Refund mode mismatch | High | 1 h | 1 | in tree |
| 6 | Wallet coins lost on expiry | High | 2 h | 1 | in tree |
| 7 | Broken “Request Refund” | High | 2 h | 1 | in tree |
| 8 | OTP consumed before commit | High | 1 day | 3 | open |
| 9 | No rate limit on money endpoints | High | 4 h | 3 | open |
| 10 | Upload size unbounded | Medium | 2 h | 3 | open |
| 11 | CI skips 5 gates | Medium | 1 h | 4 | partial (grants + audit-features added; sql-tamper present) |
| 12 | Feature audit cannot fail | Medium | 1 h | 4 | in tree |
| 13 | RLS suites never run | Medium | 3 h | 4 | in tree (sql-tamper) |
| 14 | Language constraint | High | 30 min | 1 | in tree |
| 15 | 55 direct DB calls | Medium | 2 days | 5 | open |
| 16 | Screen-size ratchet | Medium | 30 min | 5 | open |
| 17 | A11y labels | Medium | 1 day | 5 | open |
| 18 | 281 i18n strings | Medium | 2 days | 5 | open |
| 19 | 6.9 MB chunk / duplicate WASM | Medium | 1 day | 5 | open |
| 20 | PWA installability | Medium | 4 h | 5 | open |
| 21 | Docs drift | Low | 30 min | 6 | open |
| 22 | 309 lint warnings | Low | 3 days | 6 | open |

## Go/no-go

Do **not** call this production-ready until:
- Phase 1 is applied and the two exploit attempts are proven blocked on a live branch;
- Phase 2 passes the cancellation and seller-reversal tests against staging;
- Phase 4 is green in CI.

Until then, the honest status is: **pricing and payment capture are solid; refunds and column-level
authority are not.**
