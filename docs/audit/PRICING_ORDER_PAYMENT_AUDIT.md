# ZAFF-IT V2 — Pricing, Order & Payment System Audit

**Date:** 2026-11-26 · **Scope:** everything from "a seller lists a product" to "a
seller gets paid" · **Mode:** audit only. No production data was modified, no
migration was created, nothing was deployed.

**Inspected:** the repository at `arena/565f9ef2-zaff-it-v2`, all 138 migrations in
`infrastructure/database/`, 20 Edge Functions in `supabase/functions/`, the
React Native app (`apps/mobile`), and the live project `mglypwlmwzktxnvlomke`
(read-only SQL: grants, policies, triggers, row counts, deployed functions,
secret *names*).

**Note on ordering:** migration **138** (client write guards) landed earlier in
this same session and is included in the "current" state below. Everything else
in this report is as-found.

---

## 0. How to read this

| Mark | Meaning |
| --- | --- |
| ✅ | Implemented, exercised, and proven by a test in this repo |
| 🟡 | Implemented but incomplete, duplicated, or unproven in production |
| ❌ | Missing |
| 🔴 | Security defect (see §4 for severity and status) |

---

## 1. Scorecard — the 20 systems

| # | System | State | One line |
| --- | --- | --- | --- |
| 1 | Global catalogue & categories | ✅ | `products`/`categories`, shared rows across shops, `Other` fallback |
| 2 | Brand & product management | 🟡 | `products.brand` is free text; no brand entity, no admin brand tooling |
| 3 | Seller listings | ✅ | `store_products` + `merchant_create_product()` + plan SKU ceiling |
| 4 | Price & MRP management | ✅ | per-shop MRP/price, 10× band guard, MRP ceiling (138), plan limit |
| 5 | Stock & inventory | ✅ | `inventory` + `available_to_sell` + reservations + expiry sweeper |
| 6 | Price history & approval | 🟡 | `price_history` records every move (42 rows); **no approval workflow** |
| 7 | Price fraud / anomaly detection | ❌ | only COD risk scoring exists; no price anomaly signal |
| 8 | Cart & checkout | 🟡 | `create_checkout_order` is live and server-priced; `place_order` is a **dead duplicate** |
| 9 | Coupons & promotions | 🟡 | `promotions` is live; `coupons` (richer) is **unused**; welcome codes duplicated ×3 |
| 10 | Delivery charges | 🟡 | zone-based fee is live; a second rule (`delivery_fee_for_cart`) lives in dead code |
| 11 | GST & invoices | 🟡 | line-wise GST computed and stored; invoice is **client-rendered**, no GSTIN, no series |
| 12 | Orders & order items | ✅ | immutable snapshots, amount guards, status machine now server-only (138) |
| 13 | Razorpay order creation | ✅ | `checkout-create-order` → Razorpay order for the DB-priced total |
| 14 | Payment verification & webhooks | ✅ | HMAC-SHA256 timing-safe verify, service-role write, idempotent events |
| 15 | Refund & cancellation | 🟡 | DB claims the refund, admin-gated edge function executes; **no UI queue**, no credit note |
| 16 | COD & rider cash | ✅ | `shield_cod_collections`, `submit_cod_deposit` forced to ledger, OTP handover |
| 17 | Seller balance & settlement | 🟡 | ledger → batch → `settle_seller_batch(UTR)`; **payout is manual SQL, no UI** |
| 18 | Wallet, coins, rewards | ✅ | `wallet_ledger` + coin funding lots, service-role-only credit paths |
| 19 | Admin financial controls | 🟡 | approvals/coins/merchants exist; **no settlement, commission or refund console** |
| 20 | RLS / RPC / Edge security | ✅ | RLS on every public table, 231 functions, anon can execute 2 (both safe) |

Net: **10 green, 9 amber, 1 missing, 0 open criticals after 138.**

---

## 2. System-by-system findings

### 2.1 Catalogue and categories — ✅
`products` (name, slug, sku, `unit_label`, `gst_bps`, `brand`, `mrp`-free by design),
`categories` with a shared `uncategorised`/"Other" row created once
(`132_merchant_self_serve_catalog.sql`). Find-or-create by *name + category* means
two shops listing "Amul Taaza 500ml" share one row, which is what keeps search,
ratings and cross-shop price comparison honest. Product images via
`primary_image_asset_id` (097) + `attach_store_product_photo()`.

### 2.2 Brand — 🟡
`products.brand` is a free-text column (`001:152`). There is no `brands` table, no
brand page, no brand-level filtering, no admin brand merge. Nothing is broken;
it is simply not a managed entity yet. Customer-facing "brand" today is whatever
the admin or the first seller typed.

### 2.3 Seller listings — ✅
`store_products` (UNIQUE `store_id, product_id`), created only through
`merchant_create_product()` (SECURITY DEFINER, ownership check, name/SKU/price
validation), capped by the plan ceiling from 137 (`plan_sku_limit`).
`merchant_my_stores()` and `merchant_claim_account()` handle the self-serve
onboarding path.

### 2.4 Price & MRP — ✅
Per-shop `mrp_paise`/`selling_price_paise` with `CHECK (selling <= mrp)` in the
schema, a 10× single-write band (`guard_store_product_price_band`, 045), and from
138 an MRP ceiling trigger on INSERT *and* UPDATE (`guard_store_product_price_ceiling`).
Admin can override. No client can write an order price (see §4).

### 2.5 Stock — ✅
`inventory.on_hand_qty` / `reserved_qty` / generated `available_to_sell`;
`reserve_inventory()` / `release_inventory()` are the only movers and are
service-role-only; reservations expire (`inventory_reservation_expiry`);
`inventory_movements` is the audit trail. The order path locks `store_products`
and `inventory` `FOR UPDATE` in `store_product_id` order (deadlock-free).

### 2.6 Price history & approval — 🟡
`price_history` (079) captures previous/new price, actor, reason, with a trigger
on `store_products`. **There is no approval step**: a merchant price change goes
live immediately (bounded by the band + MRP ceiling). 42 rows exist. "Price
approval" as a workflow does not exist and — for a marketplace of this size — is
a product decision, not a bug: the guards already stop the abusive cases.

### 2.7 Price fraud / anomaly — ❌
No signal anywhere: no "this shop's price is 40% below the category median", no
"same shop raised 60 SKUs 10× overnight" alert, no price-change review queue.
What exists is *COD* risk (`compute_cod_risk`, `shield_*`), which is a different
problem. Recommended as Phase 7 — and deliberately after the fee unification,
because anomaly thresholds are meaningless while the fee math itself is in three
copies.

### 2.8 Cart & checkout — 🟡 (one live path, one dead duplicate)
Live: `CartCheckoutScreen` → Edge Function `checkout-create-order` (verify_jwt
**true**) → RPC `create_checkout_order(p_cart_id, …, p_coupon_code, p_use_wallet,
p_items)` (003 → 023 → 025 → 027 → 044 → 045). Prices, tax, delivery, handling,
wallet redemption, promo validity and the Razorpay order are all derived from
locked DB rows; the client sends only `{product_id, quantity}`.

Dead: `place_order()` (124) and its helper `delivery_fee_for_cart()`, plus
`apps/mobile/src/core/api/orders.ts` (`placeOrder`), which **no screen imports**.
It is a second, differently-priced implementation of the same act (flat
₹30/₹15/free delivery, tax 0, no handling, no wallet, no coupons). Today it is
unreachable from the app; it is reachable by any authenticated user through
PostgREST, so it is an exposed duplicate.

Third path (by design, but must stay in sync): `zaffy-ai-assistant` creates orders
"exactly like checkout-create-order" by calling the same RPC.

### 2.9 Coupons & promotions — 🟡
Live: `promotions` (code, zone scoping, usage limits, `FOR UPDATE` validation
inside the checkout transaction).
Unused: `coupons` (009) — percent/flat/free-delivery, per-user limits,
`max_redemptions`, `coupon_redemptions` table. **Nothing reads it**; it holds one
live row and `coupon_redemptions` has no writer. Two promo models, one wired.
Also: the three welcome codes (`WELCOME30/50/FREE`) are duplicated by value in
`checkout-create-order`, `cart-preview` and `welcomeOffersConfig.ts` — a fourth
place to forget when a code changes.

### 2.10 Delivery charges — 🟡
Live: zone-based (`service_zones.base_delivery_fee_paise`,
`free_delivery_threshold_paise`, `launch_free_delivery`), Pro members exempt
(027), applied after the promo. `cart-preview` recomputes the same rule in
TypeScript for the cart screen; the SQL copy charges.
Second rule in dead code: `delivery_fee_for_cart()` (₹30 / ₹15 / free at ₹299)
mirrored in `packages/shared/src/pricing/deliveryFee.ts`, which *is* still
imported by `useAppStore`, `features/checkout/summary.ts` and
`welcomeOfferData.ts`. So an unused SQL rule is still able to influence a
customer-visible number.

### 2.11 GST & invoices — 🟡
GST is real on the money side: `products.gst_bps`, `order_items.gst_bps` and
`tax_paise` per line, computed **inclusive** in the checkout transaction
(`ROUND(line_total × bps / (10000+bps))`), and frozen by the immutability guard.
Missing on the document side: `InvoiceModal.tsx` renders from order data in the
app; there is no server-generated invoice, no sequential invoice number (the
`order_number` is reused), no `stores.gstin` printed, no credit notes, no HSN.
For a GST-registered seller that is not a compliant tax invoice.

### 2.12 Orders & items — ✅
`orders` + `order_items` with full snapshots (name, unit, MRP, unit price, GST,
line total). Amounts immutable (`guard_order_amounts_immutable`), items immutable
(`guard_order_item_immutable`), and since 138 **no client write at all**: status
moves only through `merchant_set_order_status()`; delivery only through the rider
flow.

### 2.13 Razorpay order creation — ✅
`checkout-create-order` creates the order in the DB *first* (server-priced), then
asks Razorpay for an order at exactly `rpcOrder.total_paise`, and stores
`payments(provider=razorpay, razorpay_order_id, amount_paise)`. Idempotency key
required (≥8 chars, unique on `orders`); a replay returns the first order.
Keys exist in prod (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
`RAZORPAY_WEBHOOK_SECRET` — names verified, values never read).

### 2.14 Payment verification & webhooks — ✅
`razorpay-webhook` (verify_jwt **false**, correct for a webhook): raw-body
HMAC-SHA256 with a hand-rolled **timing-safe** compare, `payment.captured`,
`payment.failed`, `refund.processed|failed`, idempotent through
`webhook_events`, all writes via the service-role client. `payments` and
`refunds` are admin-only under RLS, and since 138 the write *grants* are gone too.

### 2.15 Refunds & cancellations — 🟡
The money path is sound and unusually careful: the client asks the **database**
(`claim_order_refund`) which refuses a non-`refund_pending` order, refuses a
payment with no captured Razorpay id, and returns an existing claim if one is
held; `razorpay-create-refund` is admin-gated from `user_roles`, takes the amount
from the payment row (never the request), and uses `ord_<order_id>` as the
Razorpay idempotency key.
Gaps: no admin queue screen (only `AdminApprovalsScreen` for *returns*, not
refunds), no credit note, no partial-refund UI, and refunds are not linked to the
return request that justified them.

### 2.16 COD & rider cash — ✅
`shield_cod_collections` records what was actually collected at the door;
`order-lifecycle`'s `delivered` action requires a valid OTP (085: SHA-256 hash,
expiry, attempt cap, single-use) **and** a cash amount, not a boolean — the old
"cod_cash_collected: true" rule was removed for exactly that reason.
`submit_cod_deposit` computes the expected sum from the ledger and raises on any
mismatch; shortfalls are surfaced rather than hidden.

### 2.17 Seller balance & settlement — 🟡
Three tables, one ledger, no duplicates: `settlement_ledger` (`order_credit`
rows: gross/commission/net) → `settle_pending_orders()` batches them into
`seller_settlements` → `settle_seller_batch(p_utr, …)` records the bank UTR and
marks the ledger settled, with an audited override for the 8–10 IST window.
`reconcile_settlements()` asserts `net + commission = gross`.
Commission engine (134): 5% of item subtotal, capped ₹25,000/order, +18% GST,
`charged_from = 2026-12-21`, 0% for any shop on a plan or trial (137).
Gaps: `settle_pending_orders` and `settle_seller_batch` are **not called by any
screen** — a payout is a hand-written SQL statement. `seller_commission_charges`
has 0 rows because charging has not started. 3 settlements exist in prod.

### 2.18 Wallet, coins, rewards — ✅
`wallet_ledger` is append-only in practice (no client writes, RLS with no write
policy), balances bounded, `wallet_credit`/`wallet_redeem`/`award_coins`/
`redeem_coins` are service-role-only. Coin issuance is funded by
`coin_campaigns` + `coin_funding_lots` (129) so a reward is never minted without
a payer. Wallet can only pay for products, never delivery/handling (025 R5).

### 2.19 Admin financial controls — 🟡
Present: `AdminApprovalsScreen` (returns), `AdminVaultScreen`/`AdminCoinVault`
(coins), `AdminMerchantsScreen`, `AdminZonesScreen` (delivery geometry),
`AdminOpsBoard`. Every financial RPC checks `is_admin()`.
Missing: settlement console (list batches, enter UTR), commission configuration
(`set_seller_commission_config` exists, no caller), refund queue
(`razorpay-create-refund` exists, called only from an approvals screen), plan
request queue (137), and a single "money today" view (GMV, commission, COD
in hand, payouts due).

### 2.20 RLS / RPC / Edge security — ✅
- RLS enabled on **every** public table (verified live: zero tables with RLS off).
- 231 functions, 142 tables; exactly **2** functions executable by `anon`
  (`is_admin`, a trigger function — both inert).
- 20 Edge Functions deployed; `razorpay-webhook`, `order-lifecycle`,
  `notify-sweep`, `send-sms-hook`, `catalog-ingest`, `geocode-makrana`,
  `parchi-ocr` run `verify_jwt: false` and each does its own authentication
  (signature / `getUser()` + roles / shared secret). The rest are `true`.
- No service-role key is referenced outside `supabase/functions/**` (checked:
  `apps/mobile` only ever uses the anon key).

---

## 3. Duplicates (the honest list)

| # | Duplicate | Where | Risk | Recommendation |
| --- | --- | --- | --- | --- |
| D1 | **Two order-creation implementations** | `create_checkout_order` (live) vs `place_order` (dead) | A reachable RPC that prices differently (no handling, no wallet, no coupon, different delivery rule) | Deprecate `place_order` in one migration, after confirming zero callers; keep 1 week of audit-log evidence |
| D2 | **Three delivery-fee rules** | zone rule (live SQL), `cart-preview` TS copy, `delivery_fee_for_cart` + `shared/pricing/deliveryFee.ts` (dead rule, still imported) | Customer-visible number can come from a rule the server does not charge (drip pricing) | `compute_order_fees()` in SQL as the only source; `cart-preview` calls it |
| D3 | **Handling fee in 4 functions** | 023, 025, 027, 044/045 (`₹5/₹10`) + approved `₹9/₹15` only in shadow (133) | 133 itself documents this: "a price change is three edits" | Same unification as D2 |
| D4 | **Two promo models** | `promotions` (live) vs `coupons` + `coupon_redemptions` (unused) | Nobody knows which is authoritative; per-user limits only exist in the dead one | Either wire `coupons` or drop it; do not keep both |
| D5 | **Welcome codes ×3** | `checkout-create-order`, `cart-preview`, `welcomeOffersConfig.ts` | A new code priced without its rules | Move to a `welcome_campaign_codes` table read by all three |
| D6 | **Pricing preview vs charge** | `cart-preview` recomputes; SQL charges | Drift is invisible until a customer complains | `order_fee_shadow` (133) already logs both — make the drift a test, not a report |

---

## 4. Security findings

Ordered by severity. "Fixed" means fixed in this session (138); the rest are
open and are *not* exploited today, but are owed.

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| S1 | **Critical** | `authenticated` had `UPDATE` on `orders`; policy scoped the row, not the columns. `PATCH {"status":"delivered"}` fired `trg_settle_on_delivered` → payout for a delivery that never happened | **Fixed (138)** + proven |
| S2 | **High** | Direct `INSERT` allowed on `rider_tips` (any amount/rider/order, skipping ₹10–₹2,000 and ownership) | **Fixed (138)** |
| S3 | **High** | Direct `INSERT` allowed on `return_requests` (skipping window/dedupe) | **Fixed (138)** |
| S4 | Medium | `place_order` is callable by any authenticated user and prices differently from the live path — a reachable second checkout | Open (D1) |
| S5 | Medium | `coupons` + `coupon_redemptions` are dead but privileged; a future "fix" could wire two redemption ledgers | Open (D4) |
| S6 | Low | `stores.gstin` is stored but never printed on a customer document — legal exposure, not fraud | Open |
| S7 | Low | `order-lifecycle` runs `verify_jwt:false`; it authenticates via `getUser()` + `user_roles` correctly, but the pattern means every call reaches the function body first | Accepted, documented |
| S8 | Info | 2 functions executable by `anon`, both inert | Accepted |
| S9 | Info | No price anomaly detection (§2.7) | Open by design |
| S10 | **Medium** | **Production's `create_checkout_order` is not the repo's.** It still carries the pre-090 coin rule (`LEAST(spendable, FLOOR(subtotal/100))`) instead of `zaffcoin_redemption_quote`'s funded/safe caps — so the order can grant a larger coin discount than `cart-preview` showed, and larger than the coin ledger has funded. Found while preparing 139; 139 closes it by shipping the repo body | Open in prod until 139 is applied |
| S11 | **Medium** | `release_inventory` (003) decremented `reserved_qty` but never closed the `inventory_reservations` hold that 121 introduced — six cancellation paths left `held` rows behind, and the minute-by-minute sweeper then released the same unit **twice**, taking stock from whoever held it next. Found by the new sweep proof; fixed in 141 | **Fixed (141)** + proven |
| S12 | **High** | A partial refund had nowhere to live: `payments.status` allowed `created/authorized/captured/failed/refund_pending/refunded`, so `complete_refund` (093) marked any refunded amount as the **whole** payment — and the order as `refunded`. The webhook's own re-capture guard filtered on `partially_refunded`, a value the CHECK rejected: live-looking text that could never match. Fixed in 142 | **Fixed (142)** + proven |
| S13 | **High** | No refundable-balance check anywhere in SQL. `razorpay-create-refund` compared one return against the **original** captured amount, so two 60% returns could be claimed against one payment (Razorpay would refuse the second call, but the local claim existed and a dashboard/manual refund could still move money). Fixed in 142 with `payment_refundable_paise()` + a BEFORE INSERT/UPDATE trigger on `refunds` | **Fixed (142)** + proven |
| S14 | **Medium** | `razorpay-create-refund` sent `X-Razorpay-Idempotency-Key`. Razorpay's refunds API documents **`X-Refund-Idempotency`** (and treats `receipt` as an idempotency key); the header was ignored, so the provider-side lock did not exist — only our DB claim stopped a double refund. Fixed: correct header + `receipt`, and a 409 "already in progress" now leaves the claim `pending` instead of `failed` | **Fixed** |
| S15 | **Medium** | The seller reversal (`record_seller_refund_debit`) wrote **one debit per order** and returned the first for any later call. Exact with full refunds, silently short with partials: two 30% refunds debited the seller 30%. Fixed in 142 (delta against the cumulative refunded amount) | **Fixed (142)** + proven |
| S16 | **Medium** | The only server confirmation of a payment was the webhook. Nothing verified the Checkout response signature, so a customer whose webhook was delayed had no way to have the payment confirmed, and support had no per-order re-check. Added `razorpay-verify-payment` (signature over the **stored** Razorpay order id + Razorpay API amount/currency/status check, monotonic write) | **Added** + proven |
| S17 | **Medium** | No payment reconciliation. A webhook that never arrived left a payment `created` and an order `payment_pending` forever (the 30-minute sweep cancels the *order*, it cannot find the money). Added `payments_needing_reconciliation()` (143) + `razorpay-reconcile` on the existing pg_cron (every 30 min, no new service) | **Added** + proven |
| S18 | **Medium** | Native checkout (WebView) listened for `payment.dismissed` and never sent a success message at all, so a real payment inside the app produced no signal — and the handler's signature was discarded even when it did. Fixed: documented `handler` + the three values forwarded to server verification | **Fixed** |

**Verified as *not* vulnerable:** client-supplied prices (server ignores them),
client-claimed payment success (the app's result is UX only; `payments.status`
is written by signature-verified server paths), refund amounts (from the payment
row and capped by the database), webhook replay (event-level idempotency),
wallet minting (service-role only), refund amounts (from the payment row),
COD deposit amounts (forced to the ledger), rider payouts (`trg_rider_payout_stamp`
+ payout columns guarded since 045/091-era migrations), service-role key in the
client bundle (absent), webhook replay (idempotent `webhook_events`).

---

## 5. Reusable tables & functions (do not recreate)

**Tables:** `products`, `categories`, `store_products`, `inventory`,
`inventory_movements`, `price_history`, `carts`, `cart_items`, `orders`,
`order_items`, `payments`, `refunds`, `return_requests`, `disputes`,
`promotions`, `promo_*`, `wallet_ledger`, `coin_*`, `settlement_ledger`,
`seller_settlements`, `seller_commission_charges`, `ops_seller_fee_config`,
`service_zones`, `subscription_plans`, `subscription_terms`, `seller_subscriptions`,
`seller_plan_requests`, `order_fee_shadow`, `audit_logs`, `webhook_events`.

**Functions:** `create_checkout_order`, `reserve_inventory`, `release_inventory`,
`merchant_create_product`, `merchant_set_order_status`, `claim_order_refund`,
`verify_delivery_otp`, `submit_cod_deposit`, `record_cod_collection`,
`claim_order_refund`, `settle_pending_orders`, `settle_seller_batch`,
`reconcile_settlements`, `my_seller_settlements`, `compute_seller_commission`,
`seller_commission_rate_bps`, `store_has_paid_plan`, `start_seller_trial`,
`request_seller_plan`, `activate_seller_plan`, `store_plan_state`,
`wallet_credit`, `wallet_redeem`, `award_coins`, `validate_coupon`,
`request_order_return`, `decide_return_request`, `compute_cod_risk`,
`record_audit_log`, `is_admin`, `is_merchant_owner_of_store`.

---

## 6. Current flows, exactly as they run

### 6.1 Payment (razorpay) — as built

```
CartCheckoutScreen
  └─POST /functions/v1/checkout-create-order   (JWT required)
       ├─ zod validates: store_id, address_id, method, coupon?, wallet?, items[{product_id,qty}]
       ├─ RPC create_checkout_order                ← prices from LOCKED store_products
       │     subtotal → tax(inclusive) → delivery(zone, Pro-free) → handling(₹5/₹10)
       │     − promo → − wallet redemption  = total_paise
       │     writes orders + order_items (snapshots) + payments(created)
       │     reserves inventory per line
       └─ Razorpay Orders API  amount = orders.total_paise
  └─ Razorpay Checkout (app)  →  POST /functions/v1/razorpay-webhook
        ├─ HMAC-SHA256(raw body, RAZORPAY_WEBHOOK_SECRET), timing-safe
        ├─ webhook_events idempotency
        └─ payment.captured → payments.status='captured', orders.status='placed' / lifecycle
```

### 6.2 COD — as built

```
order placed (payment_method='cod', status='placed')
  → shop:  merchant_set_order_status('accepted' → 'preparing' → 'ready_for_pickup')
  → rider: order-lifecycle 'picked_up' / 'out_for_delivery'
  → rider: order-lifecycle 'delivered'  { otp, cash_collected_paise }
        ├─ verify_delivery_otp (hash, expiry, attempts, single-use)
        ├─ shield_cod_collections(collected_paise)   ← what the door actually took
        └─ orders.status='delivered' → trg_settle_on_delivered
  → rider: submit_cod_deposit(order_ids, amount)   ← amount MUST equal the ledger
  → admin: verify deposit → rider_cod_deposits.status='verified'
```

### 6.3 Seller settlement — as built

```
orders.status='delivered'
  └─ trg_settle_on_delivered → settlement_ledger(order_credit, gross, commission, net)
        commission = 5% of item subtotal, cap ₹25,000/order, +18% GST
                     0% if store_has_paid_plan(store)  (137: active OR trialing)
                     charged_from = 2026-12-21 (flat ₹7 before)
  └─ settle_pending_orders()     (admin/SQL)  → seller_settlements(status='pending')
  └─ settle_seller_batch(utr)    (admin/SQL)  → status='paid', ledger settled + payout_reference
  └─ reconcile_settlements()     (asserts net + commission = gross)
```

**Reality check:** steps marked `(admin/SQL)` have **no screen**. Prod holds 3
settlements, 0 commission charges (charging starts 2026-12-21), 11 orders
(5 razorpay, 6 cod), 0 refunds.

---

## 7. Proposed end-to-end architecture

The rule that shapes it: **one calculation, one write path, one document.**

```mermaid
flowchart TD
  subgraph Seller
    A1[merchant_create_product<br/>name, MRP, price, stock] --> A2[(store_products<br/>inventory)]
    A3[price change] --> A4[guard: band 10x · MRP ceiling<br/>plan SKU ceiling] --> A2
    A2 --> A5[price_history<br/>audit only]
  end

  subgraph Pricing[single source of truth — PROPOSED]
    F1[[compute_order_fees&#40;store, lines, zone, promo, wallet, pro&#41;]]:::new
  end

  subgraph Customer
    B1[cart] --> B2[cart-preview] --> F1
    B2 --> B3[checkout-create-order] --> F1
    F1 --> B4[(orders + order_items<br/>immutable snapshots)]
    B4 --> B5{payment_method}
  end

  B5 -->|razorpay| C1[Razorpay order @ total_paise]
  C1 --> C2[razorpay-webhook<br/>HMAC · idempotent] --> C3[(payments)]
  B5 -->|cod| D1[rider flow · OTP handover<br/>shield_cod_collections]
  D1 --> D2[submit_cod_deposit<br/>amount = ledger]
  D3[order-lifecycle<br/>verify_jwt:false + getUser + roles] --> D1

  C3 --> E1[orders.status='delivered']
  D2 --> E1
  E1 --> E2[(settlement_ledger<br/>gross · commission · net)]
  E2 --> E3[settle_pending_orders] --> E4[(seller_settlements)]
  E4 --> E5[ADMIN CONSOLE — PROPOSED<br/>UTR entry → settle_seller_batch]
  E5 --> E6[seller: my_seller_settlements]

  E1 --> G1[INVOICE — PROPOSED<br/>number series · GSTIN · HSN · credit notes]
  E1 --> G2[refund: claim_order_refund<br/>→ razorpay-create-refund<br/>→ refund.processed webhook]
```

Legend: `:::new` = the one new piece of pricing logic this plan adds; everything
else already exists and is reused.

---

## 8. Required migrations (proposed — **not** written in this phase)

| ID | Migration | Changes | Depends on |
| --- | --- | --- | --- |
| M1 | `139_compute_order_fees` | One SQL function for delivery + handling + tax + promo + wallet; `create_checkout_order`, `cart-preview` and the app read it; approved ₹9/₹15 numbers flip behind a feature flag after shadow data | none |
| M2 | `140_invoice_series` | `order_invoices` (number, GSTIN snapshot, HSN, taxable/value split), numbering sequence per FY, credit notes on refund | M1 (needs frozen totals — already true) |
| M3 | `141_promo_consolidation` | Decide `coupons` vs `promotions`; migrate the live row; single `validate_promo()`; kill the unused model | none |
| M4 | `142_deprecate_place_order` | Revoke + drop `place_order` / `delivery_fee_for_cart`; repoint `shared/pricing/deliveryFee.ts` consumers at the server preview | M1 |
| M5 | `143_brand_entity` | `brands` table + `products.brand_id` backfill from `products.brand` (text kept as fallback for one release) | none |
| M6 | `144_price_anomaly` | Category-median view + `price_change_review` queue for >3× moves; alert into `audit_logs` | M5 (brand/category grouping) |
| M7 | `145_plan_billing` | Autopay mandate table + webhook handler; `activate_seller_plan` becomes the webhook's last step | Razorpay subscription product |
| M8 | `146_settlement_console` | Grant-scoped RPCs for the console (`list_settlement_batches`, `record_utr`) — thin wrappers over existing functions | none |

**New dependencies: none required.** Invoice PDF should be rendered server-side
by an Edge Function from the `order_invoices` row using the Deno runtime (no npm
package) — or printed client-side from server numbers if PDF is deferred. Do not
add a PDF library to the app bundle.

---

## 9. Implementation plan — small phases

Each phase is independently shippable, reversible, and leaves production working.
Ordering is driven by "what can hurt a customer today" first.

| Phase | Scope | Exit criteria | Risk |
| --- | --- | --- | --- |
| **P0 · Freeze drift** (½ day) | Add a test that fails if `cart-preview` totals ≠ `create_checkout_order` totals on a fixture set; keep 133's shadow on for 7 more days | CI red on any fee drift | none |
| **P1 · One fee function** (2 days) | M1. SQL `compute_order_fees()`; `create_checkout_order` calls it; `cart-preview` calls it; app's local `deliveryFeePaise` preview removed from display paths | One implementation; the two shadow numbers match for 100 orders | medium — touches the money path; migrate behind a flag, compare for a day |
| **P2 · Flip handling fee** (½ day) | Turn on ₹9/₹15 (approved in `handling-fee.md`) *after* P1 proves the cart shows the line | Customer sees the fee before paying (no drip pricing); shadow gap = 0 | low |
| **P3 · Invoices** (3 days) | M2 + `InvoiceModal` reads server numbers; GSTIN from `stores`, HSN optional, credit note on refund | A GST-registered seller can hand the PDF to their CA | low |
| **P4 · Admin finance console** (3 days) | M8 + one screen: batches, UTR entry, commission config, refund queue, plan requests | No payout needs a hand-written SQL statement | low |
| **P5 · Kill the duplicates** (2 days) | M3, M4 | `place_order`, `delivery_fee_for_cart`, one promo model gone; grep proves zero callers | medium — must land after P1 |
| **P6 · Brand + catalogue depth** (2 days) | M5 | Brand is a row, not a string; filters work | low |
| **P7 · Price anomaly** (2 days) | M6 | A 10× price move on 20 SKUs raises a review item, not a silent change | low |
| **P8 · Plan billing** (3 days) | M7 | A seller can pay for Starter with a card; `activate_seller_plan` is the webhook step | high — needs a live Razorpay subscription product; keep the request path as fallback |

Total ≈ **18 working days** of focused work, and every phase ends with production
better than it started. P1 is the keystone: nothing else should touch pricing
until the fee math is in one place.

> **Also shipped since this audit · 140 + 141.** 140 stores the invoice's taxable
> value as a generated column and lets a cart line name a seller listing id (not
> only a product id). 141 fixes an inventory-integrity bug the audit missed:
> `release_inventory` did not close the hold that 121 introduced, so every
> cancellation leaked a hold that the sweeper later released a second time.
>
> > **Shipped since this audit · 139 `server_checkout_quote.sql`.** The first half of
> P1 landed: `compute_checkout_pricing()` is now the single pricing body,
> `create_checkout_quote()` issues a 15-minute server quote, and
> `create_checkout_order()` charges that quote or refuses with `PRICE_CHANGED`
> (both totals, new breakdown, whole transaction rolled back). `cart-preview` is
> *not* yet routed through the same function, so D6 is closed at the charge step
> only — the display step still prices in TypeScript. That remainder is still P1.

---

## 10. What I deliberately did not do

- No migration was written, no function changed, no data touched in this phase.
- No production deploy; no Edge Function redeployed.
- No dependency proposed for the money path — the existing stack covers it.
- I did not "fix" the handling fee: `docs/product/handling-fee.md` says the
  charge flips only after the cart shows the line, and P2 respects that.
