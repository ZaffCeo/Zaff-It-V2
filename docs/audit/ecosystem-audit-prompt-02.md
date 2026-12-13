# Ecosystem audit — customer, seller, rider, admin (Prompt 02)

Audited at `2144243`. The point of this document is to correct the prompt's assumption: the
four surfaces **already exist** as screens. The work is not "build seller mode" — it is
filling named holes in systems that are already connected to real backend contracts.

## What already exists (evidence, not memory)

| Surface  | Screens in the repo                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------ |
| Customer | home, explore, discovery, cart, orders, services, support, account, auth (81 screen files)                         |
| Seller   | `MerchantDashboard`, `MerchantOrders`, `MerchantInventory`, `MerchantStore`, `MerchantAds`, `MerchantKhata`        |
| Rider    | `RiderTasks`, `RiderDeliveryOtp`, `RiderShiftKyc`                                                                  |
| Admin    | `AdminOpsBoard`, `AdminApprovals`, `AdminMerchants`, `AdminZones`, `AdminVault`, `AdminCoinVault`, `CatalogReview` |

Backend contracts behind them: 17 edge functions, ~200 SQL functions, `checkout_groups`,
`order-lifecycle`, `notify-sweep`, disputes, approvals, zones, zones-pincodes, ads.

## Requirements that are already met — do not rebuild

| Prompt requirement                     | Where it already is                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate checkout prevention          | `CartCheckoutScreen` generates a UUID idempotency key per attempt and sends `Idempotency-Key`; `checkout-create-order` validates it and dedupes (`index.ts:76,150`) |
| Real-time cart synchronisation         | local store + `cart-preview` quote on change; quantity editing already reconciles                                                                                   |
| Search history                         | `UniversalSearchScreen` persists `zaff_search_recents_v1` in AsyncStorage, with clear                                                                               |
| Live order status                      | `OrderTrackingScreen` + `orderStatus.ts` + `order-lifecycle`                                                                                                        |
| Invoice access                         | `InvoiceModal` + `invoiceBill.ts`                                                                                                                                   |
| Reorder                                | Buy Again rail (`useHomeRails`), plus order history entry                                                                                                           |
| Cancellation request / refund tracking | `ReturnRequestModal` + `disputes` + `razorpay-create-refund`                                                                                                        |
| Seller order actions                   | `MerchantOrdersScreen` (accept/prepare/ready)                                                                                                                       |
| Rider proof of delivery                | `RiderDeliveryOtpScreen` (OTP is the proof, not a photo)                                                                                                            |
| Admin approvals                        | `AdminApprovalsScreen` + approval RPCs                                                                                                                              |
| Service availability per zone          | `AdminZonesScreen` + zone/pincode tables                                                                                                                            |
| Localisation                           | 4 locales, English-in-Hindi smoke test blocks the build                                                                                                             |

## Named gaps (this is the actual work)

| #   | Gap                                                                                                                                          | Surface                 | Why it matters                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| 1   | **Substitution engine** — `substitut*` appears only in i18n copy and one product screen; there is no offer → consent → price-difference flow | Customer A.7            | Substituting without consent is the fastest way to lose a customer in grocery |
| 2   | **Emergency control panel** — no pause-orders / disable-zone / kill-switch RPC, no `zone_flags`, no audit trail                              | Admin E                 | A bad catalogue batch or a payment outage currently has no brake              |
| 3   | **Settlement statement for sellers** — `settlement` appears in migrations, no statement screen or period close                               | Seller B / Admin 7      | A shopkeeper cannot verify what Zaff-It owes them                             |
| 4   | **Notification preferences + privacy settings**                                                                                              | Customer A.6            | Required before any campaign, and before a store listing                      |
| 5   | **Wishlist depth** — referenced in cards, but no wishlist screen or list management                                                          | Customer A.3            | Half-built affordance is worse than none                                      |
| 6   | **Low-stock alerts to sellers**                                                                                                              | Seller B                | The inventory screen shows stock; nobody is told when it is about to matter   |
| 7   | **CSV / Excel bulk product upload UI**                                                                                                       | Seller B                | Intake exists server-side (`catalog-ingest`), no merchant-facing path         |
| 8   | **Rider online/offline + shift management** — `RiderShiftKycScreen` covers KYC, not duty state                                               | Rider C                 | Assignment depends on who is actually on shift                                |
| 9   | **Admin web** — everything admin today is a phone screen; the prompt asks for desktop-first                                                  | Admin D                 | Ops during an incident is a two-hands job on a laptop                         |
| 10  | **Customer support evidence uploads + resolution history**                                                                                   | Customer A.8 / Admin 10 | Tickets exist; photos and an audit trail of resolution do not                 |

## Journey status (Prompt 02, Part H)

| #   | Journey            | Status      | Evidence                                                      |
| --- | ------------------ | ----------- | ------------------------------------------------------------- |
| 1   | Signup + browsing  | PARTIAL     | OTP login blocked on DLT; browsing works                      |
| 2   | Add to cart        | IMPLEMENTED | `handleAddItem` + store + `cart-preview`                      |
| 3   | Checkout           | IMPLEMENTED | `CartCheckoutScreen` + `checkout-create-order`                |
| 4   | Payment            | PARTIAL     | Razorpay wired, no live key; webhook verifies signature       |
| 5   | Order confirmation | IMPLEMENTED | order created + tracking screen                               |
| 6   | Seller acceptance  | IMPLEMENTED | `MerchantOrdersScreen` + lifecycle RPC                        |
| 7   | Rider assignment   | PARTIAL     | tasks + OTP exist; shift state missing                        |
| 8   | Pickup             | IMPLEMENTED | rider task → picked_up transition                             |
| 9   | Delivery           | IMPLEMENTED | delivery OTP is the proof of handover                         |
| 10  | Refund             | PARTIAL     | refund function + disputes; eligibility rules not centralised |
| 11  | Seller settlement  | MISSING     | no statement, no period close                                 |
| 12  | Support resolution | PARTIAL     | tickets + Zaffy chat; no evidence upload / resolution history |

## Implementation order (my judgement, not the prompt's)

1. **Substitution engine** (gap 1) — pure decision logic + consent record; the only gap on
   this list that costs a customer today.
2. **Emergency control panel** (gap 2) — `zone_flags` + audited RPC. Small, and the one
   feature whose absence is catastrophic rather than annoying.
3. **Low-stock alerts** (gap 6) — a sweep in `notify-sweep`; sellers act on it, cost is SMS.
4. **Settlement statement** (gap 3) — needed before a second city, not before Makrana.
5. **Admin web** (gap 9) — biggest build, lowest frequency; last.

Nothing here is started in this commit: each needs either a migration (and the SQL suites
that prove it) or an agreed UI placement. What this commit adds is the correction that the
ecosystem is 70% built, so the next PRs are surgical instead of a rebuild.
