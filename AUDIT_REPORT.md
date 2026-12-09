# ZAFF-IT — Production Readiness & Zero-Trust Audit

**Date:** 2026-12-09 · **Commit:** `d31af12` · **Branch:** `freebuff/2ff8d58f54153f3c181f5311`
**Scope:** mobile/web client, Supabase schema + RPCs + RLS, 17 Edge Functions, Cloudflare Worker, CI, tests, shipped bytes.
**Method:** every finding below is tied to a file and line in this tree or to a command run on it. Nothing is marked "confirmed" without that evidence. Theoretical risks are labelled **Theoretical**.

## Verdict

The product is **not production-ready for money handling yet**. The database shape, RLS row scoping, webhook
verification and pricing authority are good. The gaps are in **column-level authority** and **refund lifecycle**:

1. Two client-reachable writes let an app user change money: a rider can raise their own payout, and a
   merchant can mark an order delivered to accrue a seller credit. Both are in `authenticated` table grants,
   not in application code.
2. A prepaid cancellation reaches `refund_pending` and **nothing executes the refund**. A prepaid return was
   also refused by the refund function because the database and the function spelled the mode differently.
3. An abandoned Razorpay checkout kept the customer's wallet coins. This is now fixed in migration 091.

Phase 1 of the remediation is implemented in this tree (migration 091 + refund-function fix + refund-button
fix). It is **not applied to production and not deployed**. `npm run verify` is **13/13 green** (592 tests,
0 failures) after rebuilding the committed web export.

---

## 1. Scorecard

| Area | Grade | Basis |
|---|---|---|
| Pricing authority | **A** | Price, tax, discount, delivery and wallet spend are computed in `create_checkout_order` (045) and mirrored, not trusted, by `cart-preview`. No client amount is accepted. |
| Payment verification | **A−** | Razorpay HMAC + timing-safe compare; amount/currency checked; event-level idempotency (066); monotonic capture. |
| Refund lifecycle | **D** | Prepaid cancellation has no executor; prepaid return mode mismatch (fixed in source); seller credit is never reversed on refund. |
| RLS row scoping | **A−** | 117 tables, RLS everywhere or deny-all; cross-tenant policies verified statically and by 4 SQL suites that CI does not run. |
| RLS column scoping | **F** | `orders` and `delivery_tasks` let `authenticated` update money/state columns directly. Fixed in 091. |
| Auth / edge access | **A−** | 8/8 `--no-verify-jwt` functions authenticate the caller themselves. No demo bypass in production paths. |
| Secrets | **A** | No key in the tree; service keys only in Edge env; gitleaks + CodeQL + Semgrep + Trivy in `security.yml`. |
| Inventory | **B+** | Row locks + reserve/release RPCs; stale `payment_pending` sweep exists (010); coupon limit still leaked by abandoned orders (fixed in 091). |
| COD | **B** | Shortfall recording (083), deposit reconciliation (087), OTP hash (085). Deposit bearer secret compared non-constant-time (**Low**). |
| Client reliability | **C+** | Good loading/error contracts (`useAsyncData`); 55 direct DB calls in 25 screens; checkout fetch has no timeout. |
| Testing | **C** | 592 static/unit tests, 5 RLS/tamper SQL suites that run against a real database in CI (`sql-tamper` job, added after this audit). |
| CI coverage | **C** | 6 of 11 local gates run; the 5 that do not include the two the repo claims run on every PR. |
| Accessibility / i18n | **B−** | 311/390 pressables labelled; 20/34 images unlabelled; 281 hardcoded strings. |
| Docs accuracy | **C+** | README says migrations `001 → 060`; the tree has 104. Eight edge env vars undocumented. |

---

## 2. Confirmed findings

Each finding gives **severity · evidence · failure scenario · business impact · correction · test**.
IDs match `SECURITY_FINDINGS.md`, `TEST_COVERAGE_REPORT.md` and `PRIORITIZED_REMEDIATION_PLAN.md`.

### C-1 · HIGH (downgraded from CRITICAL) · A rider cannot reach `delivery_tasks` at all — the app flow is the defect

**Correction to the first pass of this audit.** The first pass read `002_rls_policies.sql:414`
(`delivery_tasks_rider_or_admin_update`, `USING (rider_id = auth.uid() AND has_role('rider'))`) and stopped
there. `005_security_hardening.sql:53` **drops that policy** and replaces it with
`delivery_tasks_admin_update USING (is_admin())`. The rider column attack described in the first pass was
not possible on the shipped schema. Verified on a disposable database (see Appendix A): as an assigned
rider, `UPDATE delivery_tasks SET rider_payout_paise = 50000` and `SET status='delivered'` each affect
**0 rows** and change nothing.

**The real finding, same table, opposite direction**
- `apps/mobile/src/features/rider/hooks/useRiderTask.ts:201` and `:216` write
  `update({ status: 'accepted' })` and `update({ status: 'picked_up', picked_up_at: … })` straight to
  `delivery_tasks`. With no rider UPDATE policy since 005, those writes are filtered to zero rows.
- `.throwOnError()` does not raise on a zero-row update, so `acceptOffer()` and `confirmPickup()` report
  success (`result.ok`) while nothing was written, then reload a task that still says `assigned`.
- Proven by `infrastructure/tests/financial_authority_tamper.sql` G3: with a rider-scoped policy restored
  inside the transaction, `picked_up` lands; under the shipped policies it does not.

**Business impact** A rider cannot accept an offer or confirm a pickup through the app. Dispatch cannot
progress past `assigned` on the client path; the order stalls until an operator moves it.

**Correction applied (092)** `infrastructure/database/092_rider_task_transition_rpcs.sql` adds
`rider_accept_task(uuid)` and `rider_confirm_pickup(uuid)`. Both are SECURITY DEFINER with a pinned
`search_path`; both require a signed-in user, `has_role('rider')`, `rider_id = auth.uid()` and a status in
an allow-list; both lock the row (`FOR UPDATE`) and are retry-safe; `picked_up_at` comes from `now()`.
They never touch `rider_payout_paise` and can never set `delivered`. `useRiderTask.ts` now calls them
instead of writing the table. Proven by tamper checks T1–T7, and by removing the ownership check
(T1 then fails) or the role check (T6 then fails: the caller is refused, but for the wrong reason).
T6/T7 call the RPCs as a signed-in user who has the `customer` role and no `rider` role, assert the
error names the role check, and assert the task stays `assigned`/`accepted` with `picked_up_at` still
NULL; T6b then lets the assigned rider make the same call, so the refusal is provably the role alone.
Before this, only the static test read that branch out of the SQL text.

**Defence in depth (091) still kept** `guard_delivery_task_write` (SECURITY INVOKER) rejects client
changes to `order_id`, `store_id`, `rider_id`, `rider_payout_paise`, `distance_meters`, and any client
transition to `delivered`/`failed`. If the rider policy returns, the money columns stay server-written.
Proven by tamper tests G1, G2 and G4.

**Test added** `infrastructure/tests/financial_authority_tamper.sql` (executable, disposable database),
plus static `apps/mobile/__tests__/financial-authority-guards.test.ts`.

---

### C-1a · HIGH · Migration 091 as first written blocked every app-role write to `delivery_tasks`

**Evidence** The guard read `NEW.pickup_otp` and `NEW.delivery_otp`. `005_security_hardening.sql:46-47`
dropped both columns (OTPs live in `delivery_handover_otps`, RLS deny-all). Postgres raises
`record "new" has no field "pickup_otp"` before any of the intended checks run.

**Failure scenario** Any `authenticated` UPDATE of `delivery_tasks` — admin repair, a restored rider
policy, a future RPC — fails with a message that names a column nobody can see. `service_role` was
unaffected only because the exemption returned first.

**Business impact** The guard is present, enabled, and wrong: the same failure class as 081's
SECURITY DEFINER guard.

**Correction applied** the two column comparisons are removed. `financial_authority_tamper.sql` G1/G2 now
fail on the intended message, and G3 proves `picked_up` still lands.

---

### C-1b · HIGH · The 091 service-role exemption would have blocked real delivery commits

**Evidence** The first draft exempted `current_user = 'service_role' AND request.jwt.claim.role IS NULL`.
PostgREST sets `request.jwt.claim.role = 'service_role'` on a service-key request, so the claim is never
NULL for the `order-lifecycle` edge function. The guard would raise on the verified handover write.

**Failure scenario** Every delivery completion through `order-lifecycle` fails after 091 is applied.
The failure is invisible to the static tests and to `check:db`.

**Correction applied** the exemption is by role: `current_user IN ('postgres','supabase_admin','service_role')`.
A client JWT cannot make `current_user` `service_role` — the role comes from the key PostgREST
authenticated with. Proven by tamper test S1 with the realistic `role: service_role` claim present.

---

### C-2 · CRITICAL · A merchant can mark an order delivered and accrue a seller credit

**Evidence**
- `infrastructure/database/002_rls_policies.sql:315` — `orders_merchant_or_admin_update` allows any column
  update for the store owner.
- `infrastructure/database/031_w_seller_settlement.sql:100-130` — `trg_seller_earnings` fires
  `AFTER UPDATE OF status` when `NEW.status='delivered'` and inserts an `order_credit` row.
- `infrastructure/database/081_order_item_immutability.sql:113-125` protects the seven money columns but
  explicitly leaves **status** writable.

**Failure scenario**
A merchant sends `PATCH /rest/v1/orders?id=eq.<own order>` with `{"status":"delivered"}`. The policy
allows it, the settlement trigger credits the merchant's ledger (`subtotal - ₹7`), and the customer sees a
delivered order that never left the store. The same path lets a merchant cancel an order without releasing
stock or returning wallet coins.

**Business impact** Fraudulent seller payable; false delivery evidence; phantom stock for cancelled orders.
No rider, OTP or COD record is required.

**Correction implemented (091)** `REVOKE UPDATE ON public.orders FROM authenticated, anon`. No client file
updates `orders` directly (grep: 0 hits); every transition goes through a SECURITY DEFINER RPC or the
service-role `order-lifecycle` function.

**Test required** As merchant A, `UPDATE orders SET status='delivered'` must fail with `42501`; as
service_role it must still work. Add to `infrastructure/tests/cross_tenant_merchant_rider.sql`.

---

### H-1 · HIGH · Prepaid cancellations enter `refund_pending` with no refund executor — **fixed in source** (migration 093)

**Evidence**
- `infrastructure/database/025_w6_wallet_rules.sql:876-884` — a captured Razorpay payment sets
  `payments.status='refund_pending'` and `orders.status='refund_pending'`.
- `supabase/functions/razorpay-create-refund/index.ts:96` accepts only `{ return_id }` and requires a
  `return_requests` row. `razorpay-webhook/index.ts:396-430` only completes refunds that already have a
  `refunds` row.
- `grep refund_pending supabase/functions` returns only the status lists in `order-lifecycle`; no function
  creates a refund for a cancelled order. There is no cron job for it in `infrastructure/database/`.
- `order-lifecycle` accepts `request_refund` in the transition table but has **no** zod arm for that action.

**Failure scenario** Customer pays ₹499 by Razorpay, merchant rejects the order. `cancel_order_and_release_stock`
sets `refund_pending`, releases stock and returns wallet coins. Razorpay is never called. The money stays
with the platform until a person notices and files a return manually — but `razorpay-create-refund` refuses
because there is no return request.

**Business impact** Customer funds held without a refund; support load; consumer-protection exposure;
accounting shows captured revenue for a cancelled order.

**Correction (planned, Phase 2)** Add an idempotent `execute_order_refund(order_id)` path: claim a `refunds`
row keyed `ord_<uuid>`, call Razorpay with the payment id, complete on `refund.processed`. Wire it into
`cancel_order_and_release_stock` (or a sweeper over `refund_pending` orders older than N minutes).
`razorpay-create-refund` should accept `{ order_id }` as well as `{ return_id }`.

**Test required** Integration test with a mock Razorpay: cancel a captured order twice → exactly one refund
call, one `refunds` row, order ends `refunded`. This test does not exist today.

---

### H-2 · HIGH · Every prepaid return refund was refused after approval — **fixed in source**

**Evidence**
- `infrastructure/database/048_returns_disputes.sql:117` writes `refund_mode = 'razorpay_refund'`.
- `supabase/functions/razorpay-create-refund/index.ts:125` (before this change) required
  `row.refund_mode !== 'razorpay'` and returned 400.
- The contract test pinned the function's spelling but not the database writer's value, so the drift was green.

**Failure scenario** Merchant approves a prepaid return. `AdminApprovalsScreen` calls the refund function.
It answers `400 "This return is not a prepaid (razorpay) refund — mode: razorpay_refund"`. The customer is
told the return is approved and is never paid.

**Correction implemented** The function accepts `razorpay` and `razorpay_refund`; the contract test now
asserts that the mode written by `048` is in the accepted set.

**Test required** `apps/mobile/__tests__/refund-function-contract.test.ts` (updated). Live E2E with a
Razorpay test payment remains outstanding.

---

### H-3 · HIGH · An abandoned Razorpay checkout kept the customer's wallet coins — **fixed in source**

**Evidence**
- `infrastructure/database/045_wave_a_followup.sql:392-405` redeems wallet coins inside
  `create_checkout_order`, before any payment happens.
- `infrastructure/database/010_operations_integrity.sql:17-80` expires `payment_pending` orders after 30
  minutes, releasing stock and failing the payment — but never crediting the coins back.
  `cancel_order_and_release_stock` does credit them; the sweeper did not.

**Failure scenario** Customer applies 5,000 coins (₹500), opens Razorpay, closes the tab. Thirty minutes
later the order is cancelled and the coins are gone. The same order also consumed a coupon use.

**Business impact** Customer loses wallet value through normal abandonment; coupon limits exhaust without a
sale; support cannot reconstruct the loss from the order row alone.

**Correction implemented (091)** The sweeper now calls `wallet_credit(..., 180 days, 'order', id, true)` for
`wallet_coins_used > 0`, and decrements `promotions.used_count` for the order's coupon.

**Test required** Live SQL: create a `payment_pending` order with wallet coins, backdate it, run the
sweeper, assert the ledger credit and the restored `used_count`. Static test added.

---

### H-4 · HIGH · The “Request Refund” button called an action the server does not implement — **fixed in source**

**Evidence**
- `apps/mobile/src/features/customer/hooks/orderLifecycleContract.ts:45-62` documents the gap and defines
  `LIFECYCLE_SERVER_ACTIONS = ['cancel']`.
- `apps/mobile/src/screens/customer/orders/OrdersAndSupportScreen.tsx:808` still rendered
  `trigger(selectedOrder, 'request_refund')` for delivered/cancelled orders.
- `supabase/functions/order-lifecycle/index.ts:50-120` has no `request_refund` arm, so zod rejects the body.

**Failure scenario** A customer taps “Request Refund” on a delivered order. The screen shows a generic
error. Nothing is recorded.

**Correction implemented** The button now opens the implemented return flow (`request_order_return`, 048/052)
and is shown only for delivered orders. Cancelled prepaid orders are an ops refund (H-1), not a form.

**Test required** Static test added. A component test for the modal is still missing (see test report).

---

### H-5 · HIGH · Delivery OTP is consumed before the delivery is committed

**Evidence**
- `supabase/functions/order-lifecycle/index.ts:672` verifies the OTP via `verify_delivery_otp`;
  `infrastructure/database/085_shield_otp_hash.sql` sets `consumed_at = now()` on success.
- The same handler then calls `record_cod_collection`, updates `delivery_tasks`, updates `orders`, awards
  coins and writes `audit_logs` as **separate** statements (lines ~700-820). Only the OTP step is atomic.

**Failure scenario** OTP verifies, then the `orders` update fails (network, lock timeout, RLS change). The
function returns 500. The rider retries and gets `OTP_CONSUMED`; the order cannot be completed without
support. COD cash may already be recorded.

**Business impact** Stuck deliveries at the last step; support override needed; the COD ledger can hold a
collection for an order that is still `out_for_delivery`.

**Correction (planned)** One SECURITY DEFINER RPC `complete_delivery(order_id, otp, collected_paise, …)`
that verifies the OTP, records the COD row, flips the task and the order, and awards coins in one
transaction. Or move `consumed_at` to the end of the same transaction.

**Test required** Failure injection after OTP verification, then retry; the order must either be delivered
or the OTP must still be usable.

---

### H-6 · HIGH · No rate limit or abuse budget on the money endpoints

**Evidence**
- `grep check_rate_limit supabase/functions` → only `zaffy-ai-assistant`, `parchi-ocr`, `geocode-makrana`.
- `checkout-create-order`, `cart-preview`, `order-lifecycle`, `razorpay-create-refund` and
  `r2-presign-upload` have no limiter. `order-lifecycle` also has no request-body byte cap.

**Failure scenario** A scripted authenticated client calls `checkout-create-order` in a loop. Each call
locks rows, writes orders/payments/audit rows and (for Razorpay) calls the payment gateway. `order-lifecycle`
can be spammed to generate notifications and audit rows.

**Business impact** Gateway/DB cost, lock contention that delays real checkouts, notification spam, log growth.

**Correction (planned)** Call the existing DB `check_rate_limit` for the caller on each money endpoint
(e.g. 10 checkout attempts / 5 min, 60 lifecycle actions / min), and reuse the streaming body cap from
`checkout-create-order` in `order-lifecycle`.

**Test required** Loop N+1 requests; the N+1th must return 429 and write no order.

---

### H-7 · HIGH · No seller reversal when a refund is paid — **fixed in source** (migration 093)

**Evidence**
- `infrastructure/database/031_w_seller_settlement.sql:100-130` credits `order_credit` on delivery.
- `entry_type` allows `refund_debit` (`001_initial_schema.sql:335`), but **no function writes it**
  (`grep refund_debit infrastructure/database` → only the CHECK).
- `complete_manual_refund` (051) credits the customer’s wallet and closes the return; it does not touch
  `settlement_ledger`. `razorpay-webhook` sets payment/order `refunded`; it does not touch the ledger.
- `build_seller_settlements` (031:186-225) batches every pending `order_credit` regardless of refunds.

**Failure scenario** ₹500 order delivered, seller credited ₹493. Customer returns it; platform refunds ₹500
to the customer (wallet or Razorpay). The seller is still paid ₹493 by the next settlement batch. Platform
loss per return: the full order value plus fee handling.

**Business impact** Every refund is a double payout; the size of the loss equals total refunds. This is a
direct P&L defect, not a theoretical one.

**Correction (planned, Phase 2)** Insert a `refund_debit` ledger row (commission and net negative) in the
same transaction as `complete_manual_refund` and in the webhook `refund.processed` branch, and have
`build_seller_settlements` net pending debits against credits before creating a batch.

**Test required** Deliver → refund (both COD and Razorpay paths) → build settlements; the seller batch must
be zero or negative, never the original credit.

---

### H-8 · HIGH · Saving Marwari or Hinglish as the profile language fails — **fixed in source**

**Evidence**
- `infrastructure/database/001_initial_schema.sql:33` — `CHECK (preferred_language IN ('en','hi','hinglish'))`.
- `apps/mobile/src/i18n/types.ts` — shipped locales are `en`, `hi`, `mwr`, `hi-Latn`.
- `apps/mobile/src/screens/customer/account/AccountComplianceScreen.tsx` updates the column and ignores the
  returned error.

**Failure scenario** A customer picks मारवाड़ी. The local language changes, the server write raises `23514`,
and the app silently ignores it. The next login returns Hindi/English. The same happens for Hinglish
(`hi-Latn`).

**Correction implemented (091)** The CHECK now accepts `en, hi, mwr, hi-Latn, hinglish`.

**Test required** Live SQL insert/update for each locale; static test added.

---

### M-1 · MEDIUM · CI does not run 5 of the 11 local gates

**Evidence** `.github/workflows/ci.yml` runs tsc, tests, db invariants, security-check, structure,
audit-features, arch, check-lint, verify:export, smoke-web, deno check. It never runs
`check-grant-hygiene`, `check-migration-drift`, `check-permissions`, `check-palette`,
`check-variant-isolation`, or `infrastructure/tests/*.sql`. `scripts/verify.mjs` claims grants and drift
“run on every PR”. They do not.

**Impact** The exact class of bug that hit production on 2026-12-06 (anon could execute the cache writer)
is not gated. Three-APK isolation is inherited, not re-proven.

**Correction** Add a `local-gates` job running `node scripts/verify.mjs`; run `variant:isolation` and the
RLS SQL suites in a credential-bearing job. **Test** Break a grant locally; the job must fail.

---

### M-2 · MEDIUM · The feature audit cannot fail and reports six false positives

**Evidence** `scripts/audit-features.mjs` has no `process.exit`; it scans only `SRC/navigation`, so the six
admin screens registered in `apps/mobile/src/variants/web/index.tsx:63-78` are reported unreachable.

**Impact** A broken RPC reference ships green; a genuinely orphaned screen hides in noise.

**Correction** Scan `SRC/navigation` and `SRC/variants/**`; exit 1 when `rpcMissing.length > 0`.
**Test** Add a fake `.rpc('does_not_exist')`; the gate must exit non-zero.

---

### M-3 · MEDIUM · The only real RLS impersonation tests never run

**Evidence** `infrastructure/tests/` has four suites, including `cross_tenant_rls.sql` and
`pricing_tamper.sql`. `scripts/run-rls-tests.mjs` needs `DATABASE_URL`; no workflow invokes it.

**Impact** RLS regressions are caught by review, not by CI. C-1 and C-2 existed under this gap.

**Correction** Run them in a staging job with a disposable Supabase branch. **Test** The suites themselves.

**Fixed (2026-12-09)** `.github/workflows/ci.yml` now has a `sql-tamper` job: it runs
`infrastructure/tests/disposable/run.sh all`, which fetches PostgreSQL 16 without root, applies every
migration that applies, and runs all five suites. A second step fails the job unless the number of
`PASS` lines equals the number of `*.sql` files in `infrastructure/tests`, so a glob that stops matching
cannot report success over zero files. Logs of the run and of every migration are uploaded on failure. Verified by running the same command from scratch on a fresh cluster (5/5 pass,
exit 0); it has not yet run on a GitHub runner, because nothing was pushed.

---

### M-4 · MEDIUM · 55 direct database calls in 25 screens

**Evidence** `grep` of `supabase.from|rpc` in `apps/mobile/src/screens`: 55 calls / 25 files. Worst:
`ServicesScreen` 7, `MerchantAdsScreen` 6, `AdminApprovalsScreen` 6.

**Impact** Error/loading/offline behaviour diverges per screen; the data layer is optional for anyone in a
hurry. Two of these screens are also the largest in the app.

**Correction** Move to `features/<area>/hooks/` one screen at a time, starting with `ServicesScreen`.

---

### M-5 · MEDIUM · Screen size ratchet covers 7 of 18 screens over 600 lines

**Evidence** `AdminApprovalsScreen` 851, `ProductDetailScreen` 795, `ServicesScreen` 690, `ZaffyChatScreen`
684, `RiderShiftKycScreen` 683, `OrderTrackingScreen` 649, plus six more. `check-structure.mjs` gates the
newest changes only at a fixed budget.

**Impact** Silent growth; harder review; the two most coupled screens are also the largest.

**Correction** Add all 18 at today's counts, then ratchet down.

---

### M-6 · MEDIUM · Accessibility: 79 unlabelled pressables, 20 unlabelled images

**Evidence** 311/390 pressables labelled (80%); 20/34 images have no `accessibilityLabel`. Worst:
`ZaffyChatScreen` 8, `MedicineScreen` 7, `AdminOpsBoardScreen` 6, `UniversalSearchScreen` 6,
`RiderTasksScreen` 6.

**Impact** A screen-reader user cannot complete chat, medicine ordering or rider tasks reliably.

**Correction** Label per file, worst first. **Test** `a11y-pressable-labels.test.ts` already counts; tighten
the threshold as files are fixed.

---

### M-7 · MEDIUM · 281 hardcoded strings in 55 files

**Evidence** `node scripts/i18n-audit.mjs` → 281 strings / 55 files. `AdminOpsBoardScreen` 20,
`RiderSosModal` 13, `AdminApprovalsScreen` 11, `walletRewards.ts` 11, `HomeHeader` 10.

**Impact** Marwari/Hinglish users see English in admin and safety-critical surfaces (SOS modal).

**Correction** Move SOS and rider strings first (safety), then admin.

---

### M-8 · MEDIUM · Shipped bytes: one 6.9 MB JS chunk and a duplicated 1.8 MB WASM

**Evidence** `du -sh apps/mobile/dist` → 13 MB; `_expo/static/js/web/index-…js` → 6.9 MB (6.6 MB before
the Phase 1 rebuild); `dotlottie-player.wasm` 1.8 MB exists in both `public/` and `dist/`, so it is tracked twice.

**Impact** A 4G customer in Makrana downloads and parses all four roles' code before the first screen.

**Correction** Split by route/role and load the Lottie WASM on demand; delete the duplicate.

---

### M-9 · MEDIUM · 309 lint warnings, 244 of one idiom

**Evidence** ESLint: 369 files, 0 errors, 309 warnings — 244 `react-hooks/refs`, 38
`set-state-in-effect`, 8 `preserve-manual-memoization`, 6 purity, 6 immutability, 6 unused.

**Impact** None at runtime today; they become build failures when React Compiler is enabled.

**Correction** Convert `useRef(new Animated.Value()).current` to `useState(() => new Animated.Value())` in
the top four files (~137 warnings).

---

### M-10 · MEDIUM · Documentation drift

**Evidence** `README.md:170` says migrations `001 → 060`; the tree has **104**. `.env.example` is missing
`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN`, `CLOUDFLARE_MODEL`, `CLOUDFLARE_MODEL_CHEAP`,
`CLOUDFLARE_CHEAP_MODEL`, `GROQ_MODEL_QUALITY`, `DIAG_TOKEN`, `SEND_TEST_TOKEN`.

**Impact** A new contributor stops 44 migrations early — the failure mode is missing RLS policies.

**Correction** Count-derive the sentence; add the eight names.

---

### M-11 · MEDIUM · PWA is not installable

**Evidence** `apps/mobile/dist/manifest.webmanifest` declares one icon at `sizes: 1024x1024` (file is
1024² despite the `icon-512.png` name). No 192×192 icon. No `sw.js`, no service-worker registration.

**Impact** No install prompt on Android Chrome; no offline shell, which the pilot’s connectivity needs.

**Correction** Add real 192/512 icons, a cache-first shell worker, register in the web variant only.

---

### L-1 · LOW · `notify-sweep` compares its bearer secret with `!==`

`supabase/functions/notify-sweep/index.ts:221-226`. Timing side channel on a service-to-service secret.
Use a constant-time compare (the helper already exists in `razorpay-webhook`).

### L-2 · LOW · Every customer can read the rider’s payout for their order

`002_rls_policies.sql:401` lets the order’s customer select the `delivery_tasks` row, which includes
`rider_payout_paise`. Not a payment risk; a commercial-information leak. Expose a view without the column.

### L-3 · LOW · R2 upload size is unbounded

`supabase/functions/r2-presign-upload/index.ts` signs content type but no size; any merchant/rider can upload
large files to the bucket. Add a declared size and sign `content-length`.

---

## 3. Verified as healthy (do not “fix”)

| Check | Measured result |
|---|---|
| TypeScript | `npm run typecheck` exit 0 |
| Unit tests | **592** pass / 0 fail / 0 skipped (was 582 before Phase 1 tests) |
| DB invariants | 104 migrations · 117 tables · 105 functions (94 SECURITY DEFINER) |
| Grant hygiene | OK — 7 service-role-only exceptions |
| Migration drift (static) | OK |
| Structure guard | OK — 236 files, 12 rules |
| Permissions / palette | OK / WCAG AA |
| Secrets in tree | 0 |
| `@ts-ignore` / `TODO` / `console.log` | 0 / 0 / 0 |
| Circular dependencies | 0 (328 modules, 1,515 edges) |
| Broken RPC references | 0 of 83 |
| `--no-verify-jwt` functions | 8/8 authenticate the caller themselves |
| Webhook | HMAC SHA-256, timing-safe, amount + currency checked, event idempotency |
| Dependency audit | 3 moderate, all transitive Expo build tooling (`minimatch`); fix is a breaking `expo@52` downgrade |
| Web security headers | CSP, HSTS, nosniff, DENY framing, Referrer-Policy in `worker/index.ts` |
| Checkout idempotency | Required UUID header, canonical payload hash, replay conflict 409 |

---

## 4. What this audit did not do

- **No production access.** No SQL was executed against the live database. RLS, grants and function bodies
  were read from `infrastructure/database/`. The four `infrastructure/tests/*.sql` suites were not run.
- **No deployment.** Migration 091 and the Edge Function change are in the tree, not applied or deployed.
- **No Razorpay E2E.** The refund and cancellation paths were not exercised against the gateway.
- **No device QA.** Native safe areas, Hermes startup, animation frame cost and Android back-button
  behaviour were not measured. No browser was opened for this round.
- **No load test.** Rate-limit and concurrency findings are from code paths, not from a measured run.
- **No APK inspection.** `variant:isolation` requires a Hermes build and was not re-run.

---

## 5. How the numbers were produced

```bash
npm ci
npm run verify                                     # 13/13 gates green
npm run typecheck                                  # exit 0
npm test                                           # 592 pass, 0 fail
npm run check:db                                   # 104 migrations / 117 tables / 105 fns
node scripts/check-grant-hygiene.mjs               # OK
node scripts/check-migration-drift.mjs --static    # OK
npm run structure:check                            # OK
npm run permissions:check; npm run palette:check   # OK
npx eslint . -f json                               # 369 files, 0 errors, 309 warnings
node scripts/audit-features.mjs                    # 43 screens, 6 false positives, 0 broken RPC
npm audit --omit=dev                               # 3 moderate (expo tooling)
du -sh apps/mobile/dist                            # 13 MB
grep -rn "refund_pending" supabase/functions       # no executor
grep -rn "refund_debit" infrastructure/database     # only the CHECK constraint
```

---

## Appendix A · First executable run of a database tamper suite (2026-12-09)

`infrastructure/tests/financial_authority_tamper.sql` is new. It is the first suite in this repo that was
executed against a database built from the migrations, not only reviewed as text.

**Environment.** Disposable PostgreSQL 16.16 (`postgresql-16` + `postgresql-16-cron` unpacked under
`/tmp/pgroot`, cluster under `/tmp/pgdata`, socket only, port 55432, `initdb -A trust`). A small shim
(`infrastructure/tests/disposable/bootstrap.sql`) provides what Supabase supplies: roles `anon`,
`authenticated`, `service_role`, `supabase_admin`; schema `auth` with `users`, `sessions`,
`uid()`, `role()`, `jwt()`; `storage.buckets`; `pgcrypto` in schema `extensions`. Every migration then
runs in filename order. Nothing here touches a real project.

**Migration apply result on the fresh cluster: 105 of 105 apply.** The first run applied 97 and stopped 8.
All eight are fixed; four were root causes and four were cascade failures from those four.

| Migration | First-run failure | Fix |
|---|---|---|
| `032_w_rider_payouts_cod.sql` | `rider_has_overdue_cod()` read `public.rider_cod_deposits`, which the same file created 5 lines later. A `LANGUAGE sql` body is resolved at creation, so the file could not apply to an empty database. | The function moved below the table, into section 4b. Object order in a database that already applied it does not change. |
| `065_anon_write_lockdown.sql` | the `information_schema.tables` count called `has_table_privilege('anon', 'public.'||table_name, …)` and raised `relation "public.users" does not exist`. No such table exists: the planner inlines that view and evaluates the function before the schema filter. | counted from `pg_class` with the oid form, which cannot mis-resolve a name. |
| `074_anon_execute_and_truncate_lockdown.sql` | `unrecognized privilege type "maintain"`. `MAINTAIN` is PostgreSQL 17+, and no statement after it ran — including the DEFAULT PRIVILEGES fix. | the privilege list is built from `server_version_num`, so one file works on 16 and 17. |
| `084_shield_risk_engine.sql` | `functions in index predicate must be marked IMMUTABLE`: `where counts_until > now()`. Fails on every PostgreSQL version, 17 included. | the index is `(subject_type, subject_id, counts_until)` with no predicate. A time-relative predicate has no legal form, because the matching rows change without a write. |
| `075`, `083`, `087` | needed `rider_has_overdue_cod` / `rider_cod_deposits` from 032. | resolved by 032. |
| `086` | needed `shield_risk_decisions` from 084. | resolved by 084. |

Re-applying the edited files to a database that already has them: 065, 074 and 084 succeed. 032 fails at its
`verify_cod_deposit` definition (`cannot remove parameter defaults from existing function`), because 087
later redefines that function without the default. That is pre-existing and does not affect a fresh build,
where 032 runs before 087.

A related defect was found while re-testing the harness: `drop database` could fail because of a leftover
session, and the build then applied every migration on top of the previous build. That produced 11
misleading "already exists" failures and hid the real result. `run.sh build` now terminates stragglers and
stops with `FATAL: could not drop …` if the database cannot be recreated, so a dirty database can never look
like a clean build.

Note the partial-apply behaviour: most migrations do not wrap themselves in `BEGIN … COMMIT`, so a file that
stops mid-way leaves its earlier statements applied. Now that all 105 apply, this only matters for a future
broken migration; a `check:migrations-fresh-apply` gate would catch it.

**Tests that matter for 091 run on the resulting schema**, because 091 depends only on tables created
before line 130 of 032. Real output (NOTICEs, verbatim):

```
fixtures ready: order 78e76a88-…, task 8d1922aa-…, server payout 800 paise
delivery_tasks has a non-admin UPDATE policy: f (005 dropped the historical rider policy)
A1 ok: rider payout write refused under shipped RLS (rows=0, err=none)
A2 ok: rider cannot mark a task delivered under shipped RLS (rows=0, err=none)
G1 ok: payout column is server-written (guard raised: Delivery assignment, payout and distance fields are server-written only (task 8d1922aa-…))
G2 ok: terminal status is server-written (guard raised: Delivery delivered must be recorded through the verified handover path, not a direct write)
G3 ok: the legitimate rider transition picked_up still lands
G4 ok: an unrelated rider cannot reach this task (rows=0, err=none)
M1 ok: merchant cannot set orders.status (refused by permission denied for table orders)
M2 ok: no settlement credit for the undelivered order
S1 ok: service_role can still record a verified delivery
L1 ok: preferred_language "en" saved and read back
L1 ok: preferred_language "hi" saved and read back
L1 ok: preferred_language "mwr" saved and read back
L1 ok: preferred_language "hi-Latn" saved and read back
L1 ok: preferred_language "hinglish" saved and read back
L2 ok: unsupported locale still rejected (… violates check constraint "profiles_preferred_language_check")
T1 ok: rider Y cannot accept X's task (Task is not available to you)
T2 ok: rider X accepted its own task (status=accepted, payout unchanged)
T3 ok: rider Y cannot confirm pickup on X's task (Task is not available to you)
T4 ok: rider X confirmed pickup (status=picked_up); picked_up_at stamped server-side
T5 ok: a retried pickup is harmless (idempotent)
financial_authority_tamper: ALL CHECKS PASSED
```

Residue after the run: `auth.users` rows matching `fguard-%` = 0, probe policy = 0, fixture order = 0.
The suite is `BEGIN … ROLLBACK`, so it is safe against a shared database.

**Mutation proof** (a test is worthless if it passes with the defence removed):

| Mutation | Result |
|---|---|
| `DROP TRIGGER trg_delivery_task_write_guard` | fails at the precondition |
| `GRANT UPDATE ON public.orders TO authenticated` | fails at the precondition |
| trigger kept, guard body replaced with `RETURN NEW` | `ATTACK SUCCEEDED (G1): the rider moved its payout 800 -> 50000 paise …` |
| ownership check removed from `rider_accept_task` | `ATTACK SUCCEEDED (T1): rider Y accepted X's task …` |

**What this run changed in the audit:** C-1 was wrong about the rider RLS layer (005 already removed it);
C-1a and C-1b are new HIGH findings in the 091 draft, both fixed; S-1 is downgraded and S-1a/S-1b added.
The rider app's zero-row `accepted`/`picked_up` writes are the real defect on that table and are now C-1.

**The other four suites also ran here for the first time. Three failed; all three are fixed now:**

| Suite | First-run failure | Fix |
|---|---|---|
| `cross_tenant_merchant_rider.sql` | M8/R7 inserted `stores(…, area, …)` — no such column — so the hijack attempt died on a missing column instead of on the policy; R7's `rider_locations` insert raised on the RLS WITH CHECK. | column list corrected; the refused insert is caught and reported, then the read check still asserts 0 rows. |
| `cross_tenant_rls.sql` | never created the two `auth.users` rows, so `addresses` failed on `addresses_user_id_fkey`; then 091's `REVOKE UPDATE ON orders` made B's cross-tenant UPDATE raise `42501` instead of matching 0 rows. | seeds `auth.users` (the trigger makes the profile); the write attempts accept either refusal and decide on the stored value. |
| `pricing_tamper.sql` | A9 hard-coded `8000 → 7500`, but A7 already moved the price to 7200; A10 executed `UPDATE … SET 1=1`, which is a parse error, so it had never run. | A9 reads the current price and asserts against it; A10 uses `DELETE … WHERE false` and reports `6 refusals`. |
| `shield_tamper.sql` | passed, but ends with `shield_tamper: completed` instead of `ALL CHECKS PASSED`, which `scripts/run-rls-tests.mjs` treats as a failure. | `disposable/run.sh` accepts both end markers and still requires one. |

All three failures were in the fixtures, not in the policies under test, and all three predate this work.
They are the reason this appendix matters: the suites in this directory had never been executed end to
end. `infrastructure/tests/disposable/run.sh test` is now fully green — 5 of 5 suites.
