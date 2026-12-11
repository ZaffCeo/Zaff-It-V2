# ZSCFE — what the repository already has

**Status:** audit, 2026-11-26 · branch `arena/565f9ef2-zaff-it-v2`
**Scope:** map the Zaff Smart Commerce & Fulfillment Engine (ZSCFE) and Zaff Smart Dispatch
Engine (ZSDE) designs onto this repository _before_ any schema work, so nothing is built
twice and no table is created that already exists under another name.

Everything below is read from the repo, not from memory:
`infrastructure/database/*.sql` (117 files, 124 tables), the RPC surface, and
`apps/mobile/src`.

---

## 1. The one finding that changes the plan

`ZSCFE` assumes a **parent order across several sellers**. The schema is one step away:

```sql
-- 009_platform_backbone.sql:325
alter table public.orders add column if not exists parent_order_id uuid references public.orders(id);
```

`parent_order_id` **already exists** ("Multi-shop order splitting readiness"), with a partial
index. But `orders.store_id` is still `NOT NULL`, and the whole app writes one order per
store. So the split _foundation_ is laid and the _behaviour_ is not.

The other blocker is upstream of it:

```sql
-- 001_initial_schema.sql — carts has a single store
create table public.carts ( id, user_id, store_id, coupon_code, status, created_at, updated_at );
```

**A cart can only ever hold one shop's items today.** That, not the order table, is what
makes "one basket, one checkout" impossible in the current UI. Multi-seller ZSCFE starts by
making the cart seller-agnostic; the order split then follows from `parent_order_id`.

---

## 2. Entity by entity

Legend — **✅ exists**, **🟡 partial** (the concept exists under another name, or exists
without a field the design needs), **❌ missing**.

| ZSCFE entity                            | Repo                                                                                  | Verdict | Evidence / gap                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `products`                              | `products`                                                                            | ✅      | master catalogue, `category_id`, `brand`, `unit_label`, `gst_bps`                                                                                                                                                                                                                                                                                                            |
| `product_variants`                      | `product_variants`                                                                    | ✅      | `variant_name`, `attributes jsonb`, `is_default`, `unit_label`                                                                                                                                                                                                                                                                                                               |
| `seller_offers`                         | **`store_products`**                                                                  | 🟡      | `store_id`, `product_id`, `mrp_paise`, `selling_price_paise`, `max_qty_per_order`, `is_available` — the price/availability half of an offer. **Missing:** reliability, cancellation rate, complaint rate, prep-time override, Kwick/Same-Day eligibility. Do **not** create a `seller_offers` table; these are columns on `store_products` (or a metrics table keyed by it). |
| `inventory`                             | `inventory` + `inventory_movements`                                                   | ✅      | `on_hand_qty`, `reserved_qty`, `available_to_sell`, low-stock threshold; movements are audited                                                                                                                                                                                                                                                                               |
| `product_media`                         | `product_images`, `media_assets`, `media_variants`, `source_licenses`                 | ✅      | plus `media_legal_holds` / `media_access_logs` for provenance                                                                                                                                                                                                                                                                                                                |
| `orders` (parent)                       | `orders`                                                                              | 🟡      | `parent_order_id` exists; `store_id` is `NOT NULL`; status is one machine covering both roles                                                                                                                                                                                                                                                                                |
| `seller_orders` (child)                 | —                                                                                     | 🟡      | a child _is_ an `orders` row with `parent_order_id`. No separate table should be created; the parent is the row with `parent_order_id IS NULL`.                                                                                                                                                                                                                              |
| `order_items`                           | `order_items`                                                                         | ✅      | `store_product_id` **and** `product_id`, price + name snapshots, `line_total_paise` — the offer is already referenced per line                                                                                                                                                                                                                                               |
| `fulfillment_packages`                  | —                                                                                     | ❌      | nothing. `delivery_tasks` is a _rider task_, not a parcel (see §3)                                                                                                                                                                                                                                                                                                           |
| `delivery_batches`                      | —                                                                                     | ❌      | nothing; batching exists only as an idea in comments (`032_w_rider_payouts_cod.sql`)                                                                                                                                                                                                                                                                                         |
| `delivery_assignments`                  | `delivery_tasks`, `delivery_offer_declines`, `delivery_handover_otps`                 | 🟡      | one task per order, a rider, pickup/delivery OTPs and decline history. No many-to-many with packages, no batch id                                                                                                                                                                                                                                                            |
| `payments`                              | `payments`                                                                            | ✅      | `razorpay_order_id/payment_id/signature`, `webhook_verified`, `verified_at`, `idempotency_key` — verification is server-side already                                                                                                                                                                                                                                         |
| `payment_allocations`                   | —                                                                                     | ❌      | nothing; a refund can only point at the parent `payment_id` + `order_id`                                                                                                                                                                                                                                                                                                     |
| `seller_ledger`                         | `settlement_ledger`                                                                   | 🟡      | `merchant_id`, `store_id`, `order_id`, `gross/commission/net`, `payout_reference`, status. Missing: per-**line** or per-child attribution when an order is split                                                                                                                                                                                                             |
| `refunds`                               | `refunds`, `return_requests`                                                          | 🟡      | order/payment level with `idempotency_key`; no item-level or child-level allocation                                                                                                                                                                                                                                                                                          |
| `order_events`                          | `shield_order_events`, `change_history`                                               | 🟡      | `shield_order_events` is exactly a `from_status → to_status` audit (`actor_role`, `cause`, `reason`, `metadata`) — reusable, but named for the risk shield. `change_history` is the generic `entity/entity_id/diff` log                                                                                                                                                      |
| `rider_locations`                       | `rider_locations`                                                                     | ✅      | `rider_id`, `delivery_task_id`, `lat/lng`, `heading`, `speed_mps`, `accuracy_meters`, `recorded_at`                                                                                                                                                                                                                                                                          |
| `settlements`, `platform_fees`          | `settlement_ledger`, `seller_settlements`, `ops_seller_fee_config`, `ad_transactions` | ✅      | fee configuration is already operator-owned data                                                                                                                                                                                                                                                                                                                             |
| `support_cases`, `cancellation_reasons` | `support_tickets`, `disputes`, `orders.cancellation_reason` (free text)               | 🟡      | tickets and disputes exist; cancellation _reasons_ are a free-text column, not a taxonomy — a report on "why orders die" is a `group by` over uncontrolled strings                                                                                                                                                                                                           |
| `audit_logs`                            | `audit_logs`, `change_history`, `shield_*`                                            | ✅      | operator overrides have somewhere to land                                                                                                                                                                                                                                                                                                                                    |

Also present and relevant, none of which the design mentions but the repo already needs:
`addresses`, `stores`, `merchants`, `service_zones`, `coupons`, `promotions`,
`promo_campaigns`, `flash_sales`, `medicine_*`, `laundry_*`, `service_requests`,
`referrals`, `wallet_ledger`, `notifications`.

---

## 3. `delivery_tasks` is not a package, and that distinction is the design's sharpest point

The ZSCFE document separates three things the repo currently collapses:

| concept        | owner of the concept        | repo today                                            |
| -------------- | --------------------------- | ----------------------------------------------------- |
| child order    | the seller's responsibility | an `orders` row (`parent_order_id`)                   |
| package        | a physically packed parcel  | **nothing**                                           |
| delivery batch | a rider's trip              | **nothing** (`delivery_tasks.rider_id` ≈ trip of one) |

Today `delivery_tasks` is `(order_id, store_id, rider_id, status, pickup_otp…)` — one order,
one rider, one trip. A shop that packs two parcels, or a rider collecting from two shops,
cannot be represented. **This is the single largest missing layer**, and it is additive:
new tables plus a `package_id` on `delivery_tasks`, no rewrite of what exists.

---

## 4. Offer selection — the repo already does it, too simply

`apps/mobile/src/features/home/catalogueLoader.ts` merges every active store's catalogue and
collapses the same product to one card. The rule is four lines:

```ts
function beats(candidate, incumbent) {
  const candidateHas = candidate.available_to_sell > 0;
  const incumbentHas = incumbent.available_to_sell > 0;
  if (candidateHas !== incumbentHas) return candidateHas; // stock first — correct
  return candidate.selling_price_paise < incumbent.selling_price_paise; // then cheapest
}
```

That is "cheapest wins", which ZSCFE explicitly rejects: no prep time, no delivery
eligibility, no reliability, no cancellation rate. It is also computed **on the client**, page
by page (the function's own comment records the cross-page limitation and asks for a
`get_home_catalogue` RPC).

So the work is not "build offer selection" — it is **give it the missing inputs**, then move
it server-side. Until it is server-side every threshold change ships as an app release.

**Shipped 2026-12-09 (client half).** `beats` is now a score, not a sort:

```ts
score = final price
      + eta_max_minutes × ₹1.50          // PAISE_PER_MINUTE = 150
      + (1 − reliability) × ₹60          // LOW_TRUST_PENALTY_PAISE = 6000, neutral when unknown
```

Stock stays absolute and is still checked before any of it. ETA now comes from the shop's real
`prep_time_minutes` (+15 min delivery leg) instead of a 25–30 default for every shop in town, so
the speed term can actually separate two offers. Reliability is read from an optional
`StoreRow.reliability_score` that the schema does **not** have yet: absent means neutral, never
punished — a metric we have never measured must not cost a shop its card.

The rule the founder stated is now a test, not a comment:
`₹2 cheaper but twenty minutes slower loses`, next to its counter-example
`₹30 off for ten extra minutes still wins`. A shop at 50% reliability loses a ₹4 price edge.
`docs/ZSCFE-MAPPING.md §6 P1` still holds: the same function has to become
`get_home_catalogue` so the answer does not depend on which page arrived first.

---

## 5. Frontend flows vs the unified-marketplace promise

| rule from the design                                    | repo today                                                                                                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| no seller name on product cards                         | ✅ cards are seller-agnostic (`ProductCard`, `CompactProductCard`)                                                                                            |
| seller identity not prominent on product detail         | ✅ the faint `store_name` chip is gone (2026-12-09); the explicit "Available from local shops" list is where a shop is chosen, and the order/invoice names it |
| search products, brands **and** shops                   | ✅ `UniversalSearchScreen` + `SearchFilterBar` (All / Products / Shops / Services)                                                                            |
| dedicated store pages                                   | ✅ `StoreDetailScreen`, `ShopByCategoryScreen`, favourite rails                                                                                               |
| one basket, one checkout                                | ❌ `carts.store_id` — one shop per cart; checkout is single-store                                                                                             |
| package-wise tracking, neutral labels                   | ❌ `OrderTrackingScreen` tracks one order; "2 packages" has no data behind it                                                                                 |
| Kwick vs Same Day validated at cart level               | 🟡 tier is a header control; eligibility is not re-validated per line                                                                                         |
| price changes never silent                              | 🟡 checkout re-validates (`cart-preview` → `checkout-create-order`), the cart screen does not                                                                 |
| one confirm for a cross-shop add, not two copies of one | ✅ `BasketReplaceDialog` (2026-12-09) — the modal that was written twice is one component, five component tests                                               |

---

## 6. What to build, in the order the design itself recommends

The document says it plainly: _"pehle Phase 1–4 ko rock-solid banao"_. Mapped to this repo:

### P0 — additive schema, no behaviour change (one PR)

1. `fulfillment_packages` — `id, seller_order_id (orders.parent_order_id child), status,
packed_at, ready_at`. New status enum per the design.
2. `delivery_batches` + `delivery_batch_stops` — `rider_id, mode ('combined'|'parallel'|
'scheduled'), status, planned_at, actual_at`, stops ordered by `sequence`.
3. `delivery_tasks.package_id` (nullable) — lets an existing task join a batch without a rewrite.
4. `payment_allocations` — `payment_id, seller_order_id, amount_paise, kind ('goods'|'delivery'
|'fees'), unique(payment_id, seller_order_id)`.
5. `seller_offer_metrics` (or columns on `store_products`) — `acceptance_rate`,
   `cancellation_rate`, `avg_prep_minutes`, `complaint_rate`, refreshed by cron from
   `orders`/`shield_order_events`, **never** typed by a merchant.
6. `cancellation_reasons` — a taxonomy table with FK from `orders.cancellation_reason`.
7. Backfill + RLS + a `get_home_catalogue` RPC that keeps `DISTINCT ON` ordering server-side.

### P1 — offer selection as data, not code (one PR)

Server function `select_offer(product_id, customer_zone, tier)` implementing the mandatory
filters (stock, zone, tier eligibility) then a score over price / ETA / reliability /
cancellation / complaints. The client stops choosing; it renders.

### P2 — multi-seller cart (one PR)

`cart_items.seller_offer_id` + `seller_id`; drop the effective `carts.store_id` dependency;
cart grouping computed, not stored. Revalidation on open with explicit "price changed /
seller unavailable" messages — never a silent swap.

### P3 — checkout split (one PR)

`checkout-create-order` writes the parent + N children under one `payment_id`, then
allocations, then one `payment` intent for the parent. Partial refunds become possible
because the allocation exists.

### P4 — dispatch planner (pure module, no DB writes)

Feasibility filter → candidate plans → cost (`C_rider + C_delay + C_failure + C_detour`)
subject to `ETA ≤ promise`. This is testable in Node with no database, exactly like
`feedPlan.ts`; it should ship **before** anything calls it.

---

## 7. Decisions this audit is asking the founder to confirm

1. **Do not create `seller_offers`** — extend `store_products`. Same product/variant, seller
   price and stock are already there; a second table would fork "what is the price".
2. **Do not create `seller_orders`** — a child order is `orders` with `parent_order_id`.
3. **`shield_order_events` stays** — it is the status machine's audit trail; rename only if
   the shield module is ever split out.
4. **Reliability metrics are derived,** never merchant-entered, or the score becomes a
   popularity contest.
5. **Two money columns, one truth:** every allocation is paise, integer, and sums to
   `payments.amount_paise` — enforced by a constraint, not a trigger that "should" run.

---

## 8. Immediate next step

P0 is additive and reviewable in one sitting: six `create table` blocks, one `alter table`,
one cron-fed metrics view, one RPC. Nothing in the customer app changes on that PR — which is
the point of doing it first.
