# CodeRabbit Full-Repo Audit Report (2026-11-28)

Auditor: CodeRabbit (assertive profile) · Revision `08fec1a` · PR #59 (all 5 parts,
live replies on the PR page) · Founder rules enforced as blocking (25-30 min Zaff
Kwick ETA, integer paise, back buttons, Twilio/Firebase ban, Supabase-only auth).

> Source: 5 directed audit replies on PR #59 + compiled here for the wave log.
> Static inspection — bot did not run the app. Verify against live DB before fixes.

## VERDICT: FIX-FIRST (7 blockers, ~14 high, mediums/low below)

## 🔴 BLOCKERS

| # | Finding | Evidence (file:line) |
|---|---------|----------------------|
| B1 | **Checkout cart can change between pricing and reservation** — shared cart rebuilt outside transaction; RPC prices then re-reads cart rows without locks → order can contain more items than total reflects | supabase/functions/checkout-create-order/index.ts:230; 027_w4b_pro_memberships.sql:299,544 |
| B2 | **Production can enter via demo OTP** — `DEMO_OTP_ENABLED` doesn't check `EXPO_PUBLIC_ENV`; production check only disables role selection, not demo login | otpAuth.ts:13; LoginOtpScreen.tsx:79-87,132-153; RootNavigator.tsx:311 |
| B3 | **Demo IDs reach UUID-filtered queries** — `dev-<role>-makrana` passed to `.eq(uuid)` queries → runtime errors (fail with invalid uuid, no data leak) | useAppStore.ts:218 (allowNonUuid); LoginOtpScreen.tsx:153; OrdersAndSupportScreen.tsx:247; AddressBookScreen.tsx:178 |
| B4 | **Floating-point money in service quote** — `Math.round(parseFloat(qPrice) * 100)`; `1.005` → 100 paise; no precision rejection | ServiceJobsScreen.tsx:101,111 |
| B5 | **Terms promise 15-30 min delivery** — violates 25-30 rule (missed in PR #57 sweep) | AccountComplianceScreen.tsx:1227 |
| B6 | **Missing back buttons** — multiple screens + loading/error states (merchant orders/inventory/ads, rider tasks, admin approvals, KYC/handover states; bot also flagged tab roots like Home — apply founder judgment: tab roots need visible back/exit affordance) | MerchantOrdersScreen.tsx:222; MerchantInventoryScreen.tsx:228; MerchantAdsScreen.tsx:278; RiderTasksScreen.tsx:249; AdminApprovalsScreen.tsx:225; AccountComplianceScreen.tsx:340 |
| B7 | **wallet_credit CHECK constraint blocks refund/bonus/topup entries** (verified vs checked-in schema) — cancellation refund transaction would fail | 009_platform_backbone.sql:23 (CHECK IN earn/redeem/adjust/expire) vs 025_w6_wallet_rules.sql:110 (inserts entry_type=p_source_type incl. refund/bonus/topup) |

## 🟠 HIGH

| # | Finding | Evidence |
|---|---------|----------|
| H1 | Web checkout uses non-documented Razorpay callbacks (`payment.success/error/dismiss` vs `handler`/`payment.failed`/`modal.ondismiss`) → promise can hang | razorpayCheckout.ts:103-129 |
| H2 | Session refresh failure → anon or stale token returned; `needsReauth` ignored by zaffy.ts | supabase.ts:78-95; zaffy.ts:82-90 |
| H3 | Stale cart-preview responses can overwrite newer totals (display-only; server re-prices) | CartCheckoutScreen.tsx:145-227 |
| H4 | Coupon/cart survive sign-out → next user on device inherits basket | useAppStore.ts:326-334,353-365 |
| H5 | `couponApplied` flag shows APPLIED after coupon cleared | CustomerHomeScreen.tsx:474,730-733,1564-1580 |
| H6 | Server `promo_error` field never read by checkout screen → stuck "Validating…" | cart-preview/index.ts:352-362,418-420; CartCheckoutScreen.tsx:178-250 |
| H7 | Razorpay webhook ignores lookup/update errors, always HTTP 200 (no retry) + checkout functions ignore order-reference save errors | razorpay-webhook/index.ts:105,124-141,270; checkout-create-order:297; ad:111; pro:109 |
| H8 | Late capture on cancelled order → paid without fulfilment/refund (no reconciliation) | razorpay-webhook/index.ts:124-141; 010_operations_integrity.sql:35-70 |
| H9 | Webhook replay can flip `refunded`→`captured` (no event-id dedup, non-monotonic transitions) | razorpay-webhook/index.ts:121-135,244-260 |
| H10 | Ad/Pro order creation has no idempotency → double payable orders | checkout-create-ad-order:68; checkout-create-pro-order:66; 030:720; 027:52 |
| H11 | Concurrent delivery completion → double coin award (status check + award not atomic) | order-lifecycle/index.ts:628-631,675; 025:92-143 |
| H12 | COD deposit overlap/duplicates (no lock/unique constraint; dup ids in array counted twice) | 032_w_rider_payouts_cod.sql:190-223 |
| H13 | Merchant/Rider/Admin screens ship with SAMPLE data + local-only mutations shown as success (no callbacks wired in RootNavigator) | RootNavigator.tsx:199-220,243-261,275; MerchantOrdersScreen:70,153-181; MerchantInventoryScreen:45,163-174; MerchantDashboardScreen:62,149-156; RiderTasksScreen:139-171; RiderShiftKycScreen:258-293; AdminOpsBoardScreen:179-215 |
| H14 | Rider handover reports OTP verified without server verification (default order, any 4 digits) | RootNavigator.tsx:243-256; RiderDeliveryOtpScreen.tsx:46-56,94-117,267-270 |
| H15 | Admin approval race: decide_verification checks pending without row lock → rejected request can gain role | 043_admin_approvals.sql:199-213; AdminApprovalsScreen.tsx:168 |
| H16 | Checkout address fallback is hard-coded (checks wrong navigator level for AddressBook) | CartCheckoutScreen.tsx:259-270 |
| H17 | Queries select columns absent from checked-in schema (`stores.store_type/eta_*`; `orders.grand_total_paise` vs `total_paise`) → verify deployed schema | CustomerHomeScreen.tsx:535; OrderTrackingScreen.tsx:107-113; 001_initial_schema.sql:105 |
| H18 | Native payment tracking opens wrong order (route param ignored, activeOrderId not set) | RazorpayCheckoutScreen.tsx:52; OrderTrackingScreen.tsx:58 |
| H19 | Account deletion copy contradicts contract (7-day vs 30-day vs immediate anonymize+delete) | AccountComplianceScreen.tsx:1267-1269; translations.ts:195-198; auth-delete-account/index.ts:113-145 |
| H20 | Escrow claims without escrow (payment capture is deferred, not held) | ServicesScreen.tsx:276,388-393; 033_w7_verticals.sql:530-533 |

## 🟡 MEDIUM / LOW

- Zaffy settings icon-only controls lack accessibility labels (ZaffyChatScreen).
- Hardcoded English tab labels + fixed text on Services/ZaffyChat (i18n gaps) — PremiumTabBar.tsx:25-48.
- Nested navigator type mismatch + `as never` casts (RootNavigator.tsx:59; RatingTipScreen.tsx:214).

## ✅ Verified clean by CodeRabbit

- No paise/float corruption in store/services layer (truncated integer math correct).
- No secrets in code (anon key + Razorpay key id are client-facing by design).
- Twilio/Firebase: zero imports/dependencies (removal comments only).
- i18n: 82/82/82 key parity across en/hi/hi-Latn.
- Admin gate: `admin_list_verification_requests` checks `public.is_admin()` server-side.

## Wave A status (2026-11-28, PR #60) — SHIPPED ✅

| Finding | Fix | Live proof |
|---------|-----|-----------|
| B1 cart race | `create_checkout_order` +`p_items` in-tx snapshot + item locks; edge fn no longer writes cart_items client-side | functiondef contains p_items; deployed v10 |
| B2 prod demo OTP | `DEMO_OTP_ENABLED` = false when `EXPO_PUBLIC_ENV=production` (fail-closed) | code; demo band still OK in dev |
| B3 demo ids in uuid queries | Wave B (UI scope) | — |
| B4 float quote | strict decimal parser (≤2 decimals, integer math) | tsc 0 |
| B5 15-30 terms copy | Wave B (copy scope) | — |
| B6 back buttons | Wave C | — |
| B7 wallet refund CHECK | entry_type CHECK widened | refund insert accepted live |
| H7 webhook silent-200 | all updates propagate errors → 500 (Razorpay retries); RZP ref saves checked in all 4 fns | deployed v10/v2/v2 |
| H8 late capture | non-fulfivable order → payment flagged `late_capture_reconciliation` | deployed |
| H9 replay flip | monotonic guards (capture never over refunded; processed terminal) | deployed |
| H10 double payable | unique partial indexes + reuse-open-order in ad/pro fns | indexes live; deployed v2/v2 |
| H11 double coin award | `uq_wallet_order_reward` + historical dup detached | duplicate insert → 23505 blocked |
| H12 COD overlap | per-rider advisory lock | fn def has pg_advisory_xact_lock |
| H15 approval race | SELECT FOR UPDATE | fn def verified |

## Fix-wave plan (proposed order)

1. **Wave A (money & auth integrity):** B1 (cart snapshot RPC), B2 (prod demo-OTP guard), B7 (constraint migration 044), H7-H12 (webhook atomicity/idempotency/reconciliation, ad/pro idempotency, coin-award atomicity, COD uniqueness), B4 (paise parser).
2. **Wave B (truth-in-UI):** H13/H14 (wire real merchant/rider/admin callbacks or disable + label DEMO), H5/H6 (coupon UI truth), H16/H18 (address + tracking), H19/H20 (copy fixes), B5.
3. **Wave C (polish):** B6 back buttons sweep, H1 (Razorpay documented callbacks), H2/H3 (session + stale preview), H4 (sign-out reset), H15 (approval lock), H17 (schema alignment), mediums/low.

### CodeRabbit assertive review of PR #60 (16 findings) — triage
- **FIXED (7):** 6-arg overload dropped + grants verified (045) · ad/pro reuse-row id mapping (real bug — would have sent undefined transaction_id) · reuse returns saved Razorpay reference (no duplicate RZP orders) · webhook late-capture flag error propagation · payment.failed excludes partially_refunded · products p locked in pricing cursor · partially-priced cart rejection · COD duplicate-id explicit guard
- **SKIPPED with reason:** demo-OTP env-strictness (founder semantics: demo ON until gateway; prod fail-closed achieved) · CHECK NOT VALID (wallet_ledger tiny, instant validate) · dedup tie-breaker (index live; historical dup had distinct timestamps) · COD distinct message (existing v_n<>length check already rejected dups)

## Wave B status (2026-11-28, PR #61) — SHIPPED ✅ (truth-in-UI)

| Finding | Fix |
|---------|-----|
| H13 sample screens | `DemoDataBanner` (gold DEMO chip) on all 7 sample surfaces (merchant orders/inventory/dashboard, rider tasks/KYC/handover, admin radar); AdminOps save-notice honest when no server callback |
| H14 handover false success | success banner honest in demo mode (`isDemoHandover`) — no fake earnings-credit claim without server verification |
| H5 coupon UI truth | `couponApplied` derived from store promoCode — cleared coupon can never show APPLIED |
| H6 promo verdict | cart-preview `promo_error` now surfaced + dead code cleared (no stuck "Validating…") |
| H16 address fallback | navigates via PARENT stack to AddressBook; hard-coded address id fallback removed |
| H18 wrong-order tracking | OrderTracking adopts route param orderId from native checkout |
| H19 deletion copy | copy matches the real immediate-anonymize contract (screen + all 3 languages) |
| H20 escrow claim | honest capture-after-satisfy copy (ServicesScreen ×2) |
| B3 demo ids | uuid guards at Orders + AddressBook query sites (impossible-uuid → honest empty) |
| B5 terms ETA | 15–30 → 25–30 min Zaff Kwick |

Remaining: B6 back buttons (Wave C), H13 real backend wiring (backlog #5 wave).

## Wave C status (2026-11-29, PR #63) — SHIPPED ✅ (polish + correctness)

| Finding | Fix |
|---------|-----|
| B6 back buttons | `ScreenBackChip` (gold arrow, goBack-if-possible → customer-shell fallback) wired into merchant orders (main+error), inventory (main+error), ads, rider tasks, KYC, admin approvals, admin radar, handover error state, account compliance header |
| H1 Razorpay callbacks | web checkout now uses documented `handler` + `modal.ondismiss` + `payment.failed` — no more hangable promise |
| H2 session refresh | zaffy.ts fails fast with SIGN_IN_REQUIRED when `needsReauth` (stale-token calls impossible) |
| H3 stale preview | monotonic sequence guard in CartCheckout — slow older responses can never overwrite newer totals |
| H4 sign-out basket | signOutReset clears cart/coupon/promo — next user on device inherits nothing |
| H17 schema alignment | **live-schema verified**: stores has NO store_type/eta_* (it has prep_time_minutes); orders has NO grand_total_paise/eta_minutes (total_paise). Fixed 4 broken queries: CustomerHome stores select, OrderTracking orders select (tracking was ALWAYS erroring), CategoryDeepDive stores select, zaffy-ai-assistant track_my_order. ETA renders as honest Zaff Kwick 25-30 |

Follow-up: zaffy-ai-assistant v16 redeployed 2026-11-29 (75KB inline deploy OK, verify_jwt=true preserved). Pending item CLOSED.
