# ZSDE / ZSCFE — Phase 0 audit and implementation plan

**Date:** 2026-12-11 · **Branch:** `arena/565f9ef2-zaff-it-v2` · **Repo:** `ZaffCeo/Zaff-It-V2`

This is the Phase-0 deliverable the master brief asks for: _"First produce an audit report and
implementation plan. Then implement in controlled phases."_ It is a map of what exists, what is
missing, what must **not** be duplicated, and what is blocked — with the file and line evidence for
each claim. It pairs with `docs/ZSCFE-MAPPING.md` (the entity-by-entity mapping written earlier);
this document adds the stack check, the capability matrix and the phased plan.

Nothing in this document is aspirational. Every "exists" line names a file. Every "missing" line was
checked by parsing the migrations rather than by grepping for a string.

---

## 1. Method

| what                       | how                                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Schema                     | parsed every `infrastructure/database/*.sql` for `create table public.X` — **116 files, 124 tables**            |
| Policies                   | `create policy` across those files — **205 policies**                                                           |
| Functions                  | `create or replace function` — **94 files** contain at least one                                                |
| App surface                | `apps/mobile/src` — **81 screens**, **17 feature modules**, **345 tracked source files**                        |
| Edge functions             | `supabase/functions/*` — **21 functions**                                                                       |
| Gates run before any claim | `typecheck`, `test:node` (932), `test:component` (77), `structure:check`, `lint:gate`, `build`, `verify:export` |

---

## 2. Stack reality check — where the brief assumes something the repo does not have

| brief assumes                                       | repo truth                                                                                                                                                                                                                  | decision                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Expo Router** (`app/(tabs)/index.tsx` ≤ 25 lines) | React Navigation. `apps/mobile/src/navigation/` (4 files, `@react-navigation/*`), no `app/` route directory, 81 screens registered in typed stack param lists                                                               | **Keep React Navigation.** Migrating to Expo Router rewrites every route, every deep link and the typed param lists for zero user-visible gain, and the brief's own rule is _"do not break existing navigation"_. The **feature-sliced isolation** the brief actually wants is applied inside the existing navigator: screens stay thin, features own their components/hooks/services/types. |
| Tokens at `src/shared/theme/tokens.ts`, `#FFC703`   | Tokens live in the **`@zaff-it/shared` workspace package** (`packages/shared/src/tokens.ts`), imported as `@zaff-it/shared/tokens`; the palette is champagne/gold (`#F5C344` family) on cream, plus a dark obsidian variant | **Keep the existing token package.** Hard-coding a second palette is how a design system forks. Every screen already reads these tokens, and a structure gate counts stray colour literals per file.                                                                                                                                                                                         |
| Argon/Vercel                                        | Cloudflare Workers serve `apps/mobile/dist`; Supabase for data/auth/realtime/functions                                                                                                                                      | Unchanged. **No Vercel dependency is added anywhere.**                                                                                                                                                                                                                                                                                                                                       |
| PostGIS available                                   | **Not used anywhere** — 0 migrations reference PostGIS or `geography(`. Distance work goes through `geocode_cache`, `geocode-makrana` (edge fn) and plain numeric lat/lng                                                   | **Adapter first.** Every distance/ETA call goes behind one module so swapping in PostGIS or OSRM is a one-file change, not a schema migration.                                                                                                                                                                                                                                               |
| "Do not create duplicate tables"                    | Confirmed risk: the brief's Phase-11 entity list overlaps the schema heavily                                                                                                                                                | See §4 — each entity is marked _exists / extend / new_, with the exact reason.                                                                                                                                                                                                                                                                                                               |

---

## 3. What exists today, by phase (evidence)

### Phase 1 — marketplace & seller offers

- `products`, `product_variants`, `store_products` (**this is the seller offer**), `inventory`,
  `product_images`, `stores`, `merchants`, `service_zones` — all present.
- Discovery is already unified client-side: `apps/mobile/src/features/home/catalogueLoader.ts` asks
  `get_store_catalogue` once per active store and merges the same product to one card.
- **Offer selection shipped** (PR #257): `beats()` scores price, promise and reliability instead of
  "cheapest wins"; stock is absolute; reliability is neutral until a measured score exists.
- Seller identity is off product cards and off the PDP header; store pages, favourites and shop
  search exist (`StoreDetailScreen`, `ShopByCategoryScreen`, `UniversalSearchScreen`).

### Phase 2 — cart & checkout

- `carts` / `cart_items` exist **but `carts.store_id` is `NOT NULL`** → one shop per cart. This is
  the single biggest structural blocker in the brief.
- Server-side revalidation exists: `cart-preview` and `checkout-create-order` edge functions
  (plus `checkout-create-ad-order`, `checkout-create-pro-order` for verticals).
- Frontend never prices the order: `cart-preview` returns the authoritative totals.

### Phase 3 — orders

- `orders` **already has `parent_order_id`** with a partial index (`009`, line 325) and `order_items`
  carries `store_product_id`, `product_id`, and price snapshots.
- `shield_order_events` is a working immutable status audit trail.
- Missing: `fulfillment_packages`, `fulfillment_items`, `delivery_batches`, and the package-level
  status machine. `delivery_tasks` is **one order → one rider → one trip**; it is not a package.

### Phase 4 — payments, refunds, settlement

- `payments`, `refunds`, `return_requests`, `settlement_ledger`, `seller_settlements`,
  `wallet_ledger`, `ops_rider_payout_config` exist; `razorpay-webhook` and `razorpay-create-refund`
  verify server-side.
- Missing: `payment_allocations` (parent payment → seller sub-orders / fees / tax / discount).
  Today one order = one payment, so there is nothing to allocate.
- Money is integer paise throughout; `docs/API_CONTRACTS.md` records the edge-function contracts.

### Phase 5–7 — dispatch (ZSDE)

- Exists: `delivery_tasks`, `delivery_offer_declines`, `delivery_handover_otps`, `rider_locations`,
  `rider_duty_state`, `rider_ratings`, `rider_sos_events`, `rider_tips`, `ops_rider_payout_config`.
- **No dispatch engine.** Assignment is offer/accept per task; there is no feasibility filter, no
  candidate generation, no cost model, no batching, no re-optimisation, and no record of _why_ a
  rider was chosen.
- `apps/mobile/src/screens/admin/AdminOpsBoardScreen.tsx` and
  `features/admin/hooks/useOpsBoard.ts` are the closest thing to a control centre (zone rules,
  readiness, exceptions) but they do not inspect dispatch decisions.

### Phase 8 — COD

- `shield_cod_collections` **already exists** (`order_id` PK, `expected_paise`, `collected_paise`,
  generated `discrepancy_paise`, status machine) plus `rider_cod_deposits`.
- So the brief's `cod_collections` table must **not** be created — it would be a second source of
  truth for the same cash.

### Phase 9–10 — tracking & maps

- `rider_locations` + Supabase Realtime; `OrderTrackingScreen` tracks a single order.
- No package-wise tracking, no MapLibre, no routing provider behind an adapter.

### Phase 13 — admin

- 7 admin screens (`AdminOpsBoard`, `AdminApprovals`, `AdminMerchants`, `AdminZones`,
  `AdminVault`, `AdminCoinVault`, `CatalogReview`) with **205 RLS policies** behind them.
- Missing: dispatch decision inspection, COD discrepancy resolution, batch split/merge, and the
  reason-required override audit trail the brief asks for.

---

## 4. Entity map — reuse, extend, or create

| brief entity                                                                                                                                                  | verdict              | how                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------- |
| `products`, `product_variants`, `inventory`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `refunds`, `audit_logs`, `delivery_tasks`, `rider_*` | **exists**           | use as-is                                                                                             |
| `seller_offers`                                                                                                                                               | **do not create**    | `store_products` is the seller offer: same product+variant, seller price, stock, min order, prep time |
| `seller_profiles`                                                                                                                                             | **do not create**    | `merchants` + `stores` already hold the seller identity and operating data                            |
| `seller_orders`                                                                                                                                               | **do not create**    | a child order is `orders` with `parent_order_id` (already indexed)                                    |
| `seller_ledger`, `settlements`                                                                                                                                | **exists**           | `settlement_ledger` + `seller_settlements`                                                            |
| `cod_collections`                                                                                                                                             | **do not create**    | `shield_cod_collections` + `rider_cod_deposits`                                                       |
| `order_events`                                                                                                                                                | **do not create**    | `shield_order_events` is the immutable trail                                                          |
| `riders`                                                                                                                                                      | **do not create**    | rider identity is `profiles` (role) + `rider_duty_state`; `delivery_tasks.rider_id` FKs to `profiles` |
| `fulfillment_packages`, `fulfillment_items`                                                                                                                   | **create**           | nothing models "a parcel" today                                                                       |
| `delivery_batches`, `delivery_batch_stops`                                                                                                                    | **create**           | `delivery_tasks` is one trip for one order; a batch is one trip for several packages                  |
| `payment_allocations`                                                                                                                                         | **create**           | one parent payment must split into seller/fee/tax/discount lines                                      |
| `dispatch_plans`, `dispatch_decisions`                                                                                                                        | **create**           | "why this rider" must be auditable, not recomputed                                                    |
| `cancellation_reasons`                                                                                                                                        | **create**           | `orders.cancellation_reason` is free text today                                                       |
| seller reliability metrics                                                                                                                                    | **create (derived)** | a view/cron over `delivery_tasks`, `orders`, `support_tickets` — never merchant-entered               |
| `carts.store_id`                                                                                                                                              | **relax**            | the multi-seller cart is blocked on this single NOT NULL                                              |
| `get_home_catalogue` RPC                                                                                                                                      | **create**           | today the merge is client-side and page-local, so a card's price can change between pages             |

Rule that governs all of it: **integer paise, sums constrained**, and no allocation row may make the
parent payment disagree with its parts.

---

## 5. Blockers, in the order they bite

1. **`carts.store_id NOT NULL`** — nothing multi-seller can be real until a cart can hold two shops.
   Unblocks: P3 (basket) and P4 (parent order).
2. **No package concept** — package-wise tracking, per-package ETA and partial cancellation are all
   unimplementable without `fulfillment_packages`.
3. **No payment allocation** — partial refunds and seller settlement cannot be correct while one
   payment maps to one order.
4. **No routing provider** — ZSDE feasibility needs real road distance. Adapter + haversine fallback
   ships first; OSRM/MapLibre is a provider swap, not a rewrite.
5. **PostGIS absent** — distance queries stay in one adapter module until an extension is confirmed
   available on the Supabase plan.
6. **External, cannot be faked**: Razorpay live keys, a tile/routing host, and Supabase service-role
   access for cron jobs. None of these are in the repo and none will be invented.

---

## 6. Plan, in the brief's order, with exit criteria

| step   | scope                                                                                                                                                                                                                                                                                 | exit criteria (what a reviewer can check)                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **P0** | Additive schema only: `fulfillment_packages`, `fulfillment_items`, `delivery_batches`, `delivery_batch_stops`, `payment_allocations`, `dispatch_plans`, `dispatch_decisions`, `cancellation_reasons`, `delivery_tasks.package_id`; derived reliability view; `get_home_catalogue` RPC | every table has RLS + policy, paise checks, FKs; SQL tamper suite green; **no customer-app change** in the same PR |
| **P1** | Multi-seller cart: relax `carts.store_id`, per-line `seller_offer_id` + price snapshot, server revalidation in `cart-preview`                                                                                                                                                         | two shops in one cart; checkout shows package groups; frontend cannot inject a price                               |
| **P2** | Parent order creation: one `orders` row + N children in one transaction; `payment_allocations` written atomically with the payment                                                                                                                                                    | partial seller rejection leaves the other children untouched; refund only for the failed child                     |
| **P3** | Package + fulfilment: packages per seller order, per-package status machine, package-wise tracking UI                                                                                                                                                                                 | "1 of 2 packages delivered" is a real state, not a string                                                          |
| **P4** | ZSDE v1: feasibility filter → bounded candidate plans → cost `C_rider + C_delay + C_failure + C_detour` under `ETA ≤ promise` → atomic assignment with reservation + `dispatch_decisions` row                                                                                         | one-rider multi-pickup vs two-rider parallel chosen by cost; no double assignment under two concurrent workers     |
| **P5** | COD + reconciliation on `shield_cod_collections`: one designated collector per parent, discrepancy workflow, admin resolution with reason + audit                                                                                                                                     | duplicate collection impossible; mismatch visible, not silent                                                      |
| **P6** | Admin control centre views over `dispatch_decisions` / packages / COD; realtime package tracking                                                                                                                                                                                      | admin can answer "why this rider" and "which cash is missing"                                                      |

Each step ships as its own PR with its own tests. No step is called done without evidence.

### P0 progress

| part | file                                 | what it adds                                                                                                                                                                                                                                                                    | state                                                                       |
| ---- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| a    | `101_zscfe_packages_allocations.sql` | the 8 tables: `cancellation_reasons` (seeded), `fulfillment_packages`, `fulfillment_items`, `delivery_batches`, `delivery_batch_stops`, `payment_allocations`, `dispatch_plans`, `dispatch_decisions`; `delivery_tasks.package_id`; RLS + policies + grants; invariant triggers | **landed**, guarded by `apps/mobile/__tests__/zscfe-p0-schema.test.ts`      |
| b    | `102_store_reliability.sql`          | `store_reliability`: a derived per-shop score from ended orders, with seller-vs-customer cancellation attribution, ratings and open disputes                                                                                                                                    | **landed**, guarded by `apps/mobile/__tests__/zscfe-p0-reliability.test.ts` |

Nothing in P0 changes a customer screen. The tables are additive and unread: no
function, edge function or app screen queries them yet, which is why the app's
behaviour is byte-identical after the migration.

**`get_home_catalogue` is deliberately not in P0.** It cannot be written honestly
yet: picking a product's offer across shops _is_ the offer score, and the score
needs a per-offer ETA, which needs the routing adapter (blocker 4) and the
multi-seller cart that gives an offer its zone-and-tier eligibility (P1). A
catalogue RPC written today would either order by price — the one thing the brief
forbids — or invent ETAs from `prep_time_minutes`. It moves to P1, where the
offers it ranks exist.

---

## 7. Definition of Done — current status (honest)

| criterion                                   | status            | why                                                                                                        |
| ------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| one cart, multiple sellers                  | ✗                 | blocked by `carts.store_id` (P1)                                                                           |
| one checkout → parent + children            | ✗                 | children model exists, creation does not (P2)                                                              |
| independent seller fulfilment               | ✗                 | needs P2/P3                                                                                                |
| accurate payment allocations                | ✗                 | no `payment_allocations`                                                                                   |
| partial refunds                             | ✗                 | depends on allocations                                                                                     |
| dispatch evaluates plans                    | ✗                 | no engine (P4)                                                                                             |
| one vs multiple riders chosen automatically | ✗                 | P4                                                                                                         |
| Kwick / Same-Day constraints at cart level  | ✗                 | tier is a header control today; product-level validation missing                                           |
| COD cannot be duplicated                    | ✓ **partial**     | `shield_cod_collections` is keyed by order and stores a discrepancy; the _designated collector_ rule is P5 |
| package-wise tracking                       | ✗ **schema only** | `fulfillment_packages` + items exist (101); the tracking UI is P3                                          |
| admin override with audited reason          | ✗                 | screens exist; reason + audit trail is P6                                                                  |
| no fake operational data                    | ✓                 | the demo-only fallback is gated to the unconfigured build                                                  |
| no secrets in frontend                      | ✓                 | service-role and Razorpay secrets live only in edge functions                                              |
| existing app intact                         | ✓                 | 941 node + 77 component tests, typecheck, lint, structure all green with 101 applied                       |

---

## 8. What this plan deliberately does not do

- **No Expo Router migration**, no second token file, no new navigation layer.
- **No duplicate tables** for anything the schema already models (§4).
- **No mock data** presented as production, and no test result claimed that was not run.
- **No financial or dispatch authority in the app** — every price, allocation, assignment and COD
  status is written by SQL/edge functions, and the app only renders what the backend returns.
