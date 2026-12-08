# Repository audit — the brief's first deliverable

**Date:** 2026-11-26 · **Branch:** `arena/565f9ef2-zaff-it-v2` · **Commit audited:** `8fbc2fc`
**Scope:** the two product briefs (UI/UX specification + implementation master brief), measured
against the repository as it exists — not against the earlier documents in this folder.

> **Why this file exists.** The brief's §16 says: *do not redesign anything, first produce a
> repository audit, screen inventory, component inventory, backend inventory, gap analysis and
> prioritised plan — then wait for approval.* `docs/FEATURE_INVENTORY.md` and
> `docs/MOBILE_UI_SPEC_V1.md` each cover part of that, but neither is the whole, and one of them
> is now demonstrably wrong in one section (see §3.7). This file is the single artefact the
> brief asks for. Where an earlier document disagrees with this one, the commands in the
> appendix reproduce the truth in under a minute.

---

## 1. Executive summary — eight numbers

| | Number | Source |
|---|---|---|
| Source files (`.ts`/`.tsx`) under `apps/mobile/src` | **236** | `find` |
| Lines of mobile source | **65,186** | `wc -l` |
| Screens (`screens/**/*.tsx`) | **67** — customer 50, merchant 6, rider 3, admin 6, + 2 shared | `find` |
| Every screen reachable | **67 / 67** — no orphan screens, no dead nav entries | §2.4 |
| Database migrations | **103** | `ls` |
| Tables created | **115** | `grep create table` |
| Functions defined in SQL | **161** | `grep FUNCTION public.` |
| Distinct `.rpc()` names the app calls | **57** | `grep .rpc(` |
| Edge functions | **16** | `supabase/functions/` |
| i18n keys × locales | **667 × 4** (en, hi, hi-Latn, mwr) | `node -e` |
| Tests / verify gates | **591 passing** / **13 gates** | `npm test`, `npm run verify` |

This is not a prototype. It is a working commerce app with a real inventory-reservation
engine, a server-authoritative checkout, COD risk control, a wallet ledger, an ad system with
sponsored labelling, and four fully translated locales. The gap to the brief is **not** effort
spent badly; it is a handful of named columns and two new workflows. §8 prices them.

---

## 2. Screen inventory

### 2.1 Registered navigators (measured)

```
CustomerStackNav
├─ SplashAndOnboarding        (first run)
├─ CustomerTabs
│  ├─ HomeTab      → CustomerHomeScreen
│  ├─ ExploreTab   → CategoryDeepDiveScreen      ← "the street"
│  ├─ AccountTab   → AccountComplianceScreen     ← renders as the raised ZAFF disc
│  ├─ CartTab      → CartCheckoutScreen
│  ├─ TrackingTab  → OrdersAndSupportScreen
│  └─ BusinessTab  → BusinessTabs (merchant only, registered conditionally)
├─ LoginOtp, AddressBook, Wallet, NotificationCenter, RequestIt, VipConcierge,
   Invite, Pro, ZaffId, MerchantRegister
├─ ProductDetail, CategoryDeepDive, ShopByCategory, StoreDetail, UniversalSearch
├─ OrderTracking, RatingTip, RazorpayCheckout
├─ Laundry, Medicine, Services, ServiceJobs
└─ ZaffyChat
```

`SellerApp`: `MerchantDashboard · MerchantOrders · MerchantCatalog · MerchantKhata ·
MerchantAds · MerchantStore` (auth-walled, role re-checked).
`RiderApp`: `RiderDuty · RiderEarnings (Handover) · RiderProfile (KYC)`.
Web variant additionally mounts 6 admin screens (`Approvals · Radar · Catalog · Merchants ·
COD Vault · Geofence`) — documented, deliberate, and `variant-isolation` proves an APK does not
carry them (`docs/THREE_APPS.md`).

### 2.2 Bottom navigation — matches the brief exactly

`Home · Explore · [ZAFF disc] · Basket · Orders`. The disc is `AccountTab`, which is *not* the
Zaffy chat: the brief says the central button is the assistant entry point, and today it opens
the account hub, from which "Zaffy AI Help" is one more tap (§6.2). No nav change is required;
the mismatch is the disc's destination and it is a product decision, not a layout one.

### 2.3 Component inventory (the brief's §21 table, measured)

| Brief component | Status | Where |
|---|---|---|
| `AppHeader` | **inline per screen** — no shared header | `features/home/components/HomeHeader`, each screen's own header |
| `LocationSelector` | partial | `HomeHeader` location pill → `AddressBook` |
| `UniversalSearchBar` | **two implementations** | `components/SearchBar` (home) and an inline `TextInput` in `UniversalSearchScreen` |
| `FulfilmentSelector` | **does not exist** | needs §5's model first |
| `CategoryTile` | ✅ | `features/catalogue/components/CategoryGrid` |
| `ProductCard` | ✅ two densities | `features/home/components/ProductCard` + `CompactProductCard` |
| `QuantityStepper` | ✅ | `shared/ui/CoreKit` |
| `ShopCard` | partial | `CoreKit.ShopRow` |
| `ServiceProviderCard` | **does not exist** | no provider entity (§5.1) |
| `OrderCard` | **inline** in `OrdersAndSupportScreen` | — |
| `StatusTimeline` | **inline** in `OrderTrackingScreen` | — |
| `PriceBreakdown` | **inline** in `CartCheckoutScreen` | — |
| `EmptyState` | ✅ **four** variants, two files | `components/StateViews`, `components/EdgeStates` |
| `ErrorState` | ✅ | `StateViews.ErrorRetryBanner` |
| `SkeletonCard` | ✅ | `StateViews.LoadingSkeleton`, `PremiumKit.ShimmerBox` |
| `BottomNavigation` | ✅ | `core/navigation/docks/CustomerDock` |
| `ZaffyActionButton` | partial | `components/AskZaffyBanner` — **exported, imported by nothing** |
| `ConfirmationSheet` | **does not exist** | each modal rolls its own |
| `AddressCard` | inline | `AddressBookScreen` |

Two live duplications worth naming before any refactor: **two search bars** (§6.3) and
**two sets of button/state primitives** — `StateViews.PrimaryButton` is used by 22 files,
`CoreKit.PrimaryButton` is imported by none and is dead surface. `CoreKit.PriceText` and
`CoreKit.SecondaryButton` are likewise unimported.

### 2.4 Reachability

Every one of the 67 screens is either registered in a navigator or imported by an embedding
screen (the 24 "unregistered" files are modals and sub-components: `ParchiSheet`,
`PaymentSelector`, `InvoiceModal`, `ExploreStreet`, …). **Zero unreachable screens.** This
contradicts nothing in the repo but is worth stating because a brief this size invites a rewrite
of screens that already work.

---

## 3. Backend integration inventory

### 3.1 What the client calls

- **57 distinct RPCs.** Named in full in `docs/FEATURE_INVENTORY.md`; the ones this brief's
  screens depend on are `search_products`, `get_store_catalogue`, `my_cod_status`,
  `get_z_coin_summary`, `customer_reorder_reminders`, `get_sponsored_search`,
  `submit_delivery_feedback`, `my_rider_earnings`, `my_seller_settlements`.
- **8 edge functions**: `cart-preview · checkout-create-order · checkout-create-pro-order ·
  checkout-create-ad-order · order-lifecycle · razorpay-create-refund · auth-delete-account ·
  zaffy-ai-assistant`.
- **28 tables read directly**; the rest go through RPCs or the edge functions' service role.

### 3.2 Cart: the single most important architectural fact

There are **two carts** and they are not connected:

| | Client cart | Server cart |
|---|---|---|
| Storage | zustand + AsyncStorage (`useAppStore`) | `carts` + `cart_items` |
| Written by | every `+` button | `checkout-create-order` (upsert) and Zaffy's `add_to_cart` tool |
| Read by checkout | ✅ | via the edge function only |

The app **never reads `carts`/`cart_items`** (verified: zero `.from('carts')` in
`apps/mobile/src`). At checkout the screen posts `items[]` to `checkout-create-order`, which
upserts a server cart row and passes `p_items` into `create_checkout_order`, which deletes and
rebuilds `cart_items` **inside** the transaction (migration `044`, "AUDIT B1"). So pricing and
reservation are atomic — that part is correct.

The consequence is a real defect at the AI boundary: **Zaffy adds to the server cart, the
basket shows the client cart, and confirm-proposal never passes `p_items`.** A confirmed
Zaffy basket is therefore priced from whatever the server cart happens to contain, not from the
items the customer just saw in chat. §6.1 is this finding, and it is the highest-severity item
in the audit.

### 3.3 Checkout validation — already implemented

`CartCheckoutScreen` calls `cart-preview` on every change of
`cartSignature · paymentMethod · selectedAddressId · promoCode · applyWallet`, with a monotonic
sequence guard so a slow response cannot overwrite a newer one, and falls back to
`localTotals` only when no server total exists yet (`activeTotals = serverTotals ?? localTotals`).
COD eligibility comes from `my_cod_status()` through `useShieldCodStatus`, including the block
**reason**, and the high-value threshold from `shield_config.cod_high_value_paise` rather than a
constant. UPI-Lite copy switches at `₹1,000` from one exported constant.

What is **missing** at checkout, and is a genuine brief gap:

- **No price-diff presentation.** If `cart-preview` returns different prices, the screen shows
  the server total but does not say *which* line changed. The brief's "Price changed → show
  revised amount; ask confirmation" is half-built.
- **No delivery-instruction field** anywhere (`orders` has no such column, checkout has no input).
- **No stock-revalidation card.** Out-of-stock surfaces as a generic error, and the only stock
  edge state is `UnserviceableState` (address out of zone).
- `substitutionPolicy` is a UI switch in `ProductDetailScreen` only: it is not in the store, not
  in the cart, not in any payload, and `orders` has no column for it. It is a control that
  currently does nothing — the exact "placeholder action that appears operational" the brief
  forbids (§15).

### 3.4 Orders / tracking

`orders.status` has 14 states, `delivery_tasks.status` has 9, and both are surfaced.
`OrderTrackingScreen` subscribes to Realtime on `orders` (`postgres_changes`, filtered by id) —
the only Realtime subscription in the app. It fetches the delivery PIN from
`get_my_delivery_otp` and shows it. **No map, no rider position**: `rider_locations` exists and
is written by nothing (`expo-location` is installed and called from nowhere —
`docs/MAP_AND_LOCATION_DESIGN.md` §0 says so and it is still true).

### 3.5 Seller and rider — closer to the brief than expected

Seller: order accept/advance with optimistic-state reversal on failure, inventory with
low-stock/out-of-stock filters, barcode lookup, store hours/open-close/prep-time editing,
`my_seller_settlements` with UTR-tracked payouts, ads, khata.
Rider: online/offline duty, offer accept with a 45-second server-side expiry, pickup confirm,
handover OTP, COD collection with a ledger, SOS with backup handover, KYC, `my_rider_earnings`.

Gaps against the brief: **no rider reject/decline** (only expiry), **no earnings tab** (the
"RiderEarnings" route is the Handover screen; earnings appear as a card on KYC), **no merchant
staff/permissions**, **no bulk import**.

### 3.6 Services

`service_requests` (`repair|cleaning|appliance|tutoring|beauty|other`; `open→accepted→closed`),
`service_quotes` (one per provider, accept auto-declines others), provider apply via
`submit_verification_request` → admin `AdministrationApprovals`, provider inbox via
`open_service_requests` gated on the `service_provider` role. There is **no provider profile
entity, no slot, no schedule, no job-status machine, no payment**. The brief's §15 is a new
vertical, not an extension.

### 3.7 A correction to `MOBILE_UI_SPEC_V1.md` §3

The spec's §3 says *"The app never calls the server's search. All four catalogue call sites
pass `p_search: null` … `search_products` has been sitting unused since migration 016."*

**That is wrong, and the wrongness matters because §10's first gap item is built on it.**
`UniversalSearchScreen` calls `search_products` with a real `p_query` on mount and on every
300 ms-debounced keystroke (lines 149–168, predating the spec and never removed), and the home
search box's job is only to navigate there with `initialQuery`. The four `p_search: null` sites
call `get_store_catalogue` — a different function whose `p_search` is an `ILIKE` fallback.

What is **actually** true and still worth fixing:

1. Results are capped at `p_limit: 40` with **no `p_offset`** in the RPC, so a broad query
   silently truncates.
2. Sorting (price/discount) is client-side over those 40 rows, so "cheapest" means "cheapest of
   page 1".
3. `search_products` joins `store_products` across **all active stores** (`p_store_id IS NULL`
   is legal), so the screen's "searched all stores" legend is truthful — the spec's "one store's
   catalogue" claim is also wrong.
4. The `SearchBar` component's own suggestion list *is* a client-side filter, but over the
   loaded home page — that is a suggestion list, not the result set.

So gap #1 in the spec's register is **not** "wire the search"; it is "paginate, and move sort
server-side". That is smaller than the spec thought and different in kind. `docs/MOBILE_UI_SPEC_V1.md`
§3 has been corrected in place rather than left to contradict this audit.

---

## 4. Design-system inventory (brief §3 + §1 of the UI spec)

Measured, not transcribed:

| Brief token | Brief value | Repo | Verdict |
|---|---|---|---|
| Brand yellow | `#FFC703` | `PALETTE.brand = '#FFC703'`, everything else derived in OKLCH | ✅ exact |
| Ink | `#17191C` | `cream.textPrimary #1F1E1B` / `dark` ramp | ✅ equivalent (measured 15.19:1 on cream) |
| Surface | `#F5F6F7` | `cream.background #F9F4E8` (warm, brand-derived) | ⚠️ **different by design** — see below |
| White | `#FFFFFF` | `cream.surface1 #FFFFFF` | ✅ |
| Success | `#16834A` | `SEMANTIC.success #0C831F` | ⚠️ higher contrast (4.90:1 vs 4.80:1) |
| Error | `#D94841` | `SEMANTIC.danger #C81E1E` | ⚠️ **brief's colour is 4.24:1 on white — fails AA** |
| Screen padding | 16 | `SPACING.screenPadding = 16` | ✅ |
| Section spacing | 20–24 | `sectionGap = 20` | ✅ |
| Card radius | 12–16 | `RADII.md 12 / lg 16` | ✅ |
| Button height | 48–52 | `TOUCH_TARGETS.primaryCtaHeight = 52` | ✅ |
| Touch target | ≥44 | `minSize = 44`, enforced by `a11y-pressable-labels.test.ts` ceiling | ✅ |
| Body font | "simple sans-serif" | Plus Jakarta Sans + Inter, Devanagari subset wired | ✅ |
| INR formatting | consistent | one `formatPaise` in `@zaff-it/shared/money`, Indian grouping, integer paise | ✅ |

**Two deliberate deviations, both defensible, both requiring the founder's sign-off:**

1. **Surface is warm cream, not `#F5F6F7` grey.** The brief's grey is a neutral; the repo derives
   its canvas from the brand hue in OKLCH so the page feels related to the accent. `PALETTE.canvas`
   can pin it to `#F5F6F7` in one line if the brief wins — that is a real decision, and this audit
   flags it rather than making it.
2. **The brief's error red fails WCAG AA on white** (4.24:1). The repo's `#C81E1E` passes
   (5.74:1). Adopting the brief's hex would break `npm run palette:check`, which is a gate, not a
   warning. **Recommendation: keep the repo's red.** If brand fidelity is mandatory, the brief's
   value must be darkened.

Also: brief §7 says "Preserve the existing master Zaff logo exactly." Nothing in either brief's
screen list requires touching the wordmark or the disc; both are already final and are the only
places brand-coded art lives (`AnimatedWordmark`, `ZaffDiscMark`).

---

## 5. Gap analysis against the brief

Ordered by *what blocks what*, with size relative not in days. This supersedes
`MOBILE_UI_SPEC_V1.md` §10 rows 1 and adjusts 3.

| # | Brief requirement | Reality today | Work | Size |
|---|---|---|---|---|
| 1 | Search finds what shops have, with filters/sort | RPC wired, **truncated at 40, sort client-side, no offset** (§3.7) | `p_offset` + server sort param; loading/empty refinements | **S** |
| 2 | `Kwick / Same Day / Scheduled / Pickup` | **No storage.** `orders.fulfillment_type ∈ (merchant, dark_store)`; no slot/window column anywhere; `ops_vertical_config` is a fee table | `orders.delivery_mode`, window cols on `delivery_tasks`, `get_fulfilment_modes_for_store` | **M** |
| 3 | Never hardcode delivery promises | **37 promise strings** in source + 16 in locales — "25–30 min" everywhere, incl. `AddressBook` header and the wallet share text | server ETA, then sweep every string to it | **M** |
| 4 | Explore = ecosystem, not a product grid | Explore *is* the product street (`CategoryDeepDiveScreen`) | honest section cards (Nearby / Wholesale / Services / Move / Fresh / Deals / Coming-soon) | **S** |
| 5 | Local Business / Nearby Shops / Wholesale / Manufacturers | no `stores.business_type`; no geo query; `StoreDetail` reads `id,name,city,is_open,min_order_paise,merchant_id` only | `business_type` + `get_nearby_stores` + StoreDetail enrichment (hours, phone, directions, `store_ratings` read) | **M** |
| 6 | Multi-seller basket, independent sub-orders | `parent_order_id` exists (009, "readiness") and is used by nothing; `addToCart` returns `switchedStore` and the UI offers to replace | `create_checkout_group` + per-seller UI. **Blocked by #2** — a child order with no promise attached is two contradicting ETAs | **L** |
| 7 | Live rider tracking | `rider_locations` written by nothing, read by nothing | rider GPS write path + freshness rules + map (`MAP_AND_LOCATION_DESIGN.md` is the design) | **M** |
| 8 | Zaff Fresh weight-based honesty | `018` seed is unit-priced (`12 pcs`, `1 kg`, `~2 kg`); measured-vs-estimated only exists for laundry (`final_weight_kg`) | consent flow for final weight — **new**; not in the spec's register | **M** |
| 9 | Zaff Services as bookings | request board + quotes only (§3.6) | provider entity, slots, job states, payments | **L** |
| 10 | Zaff Move | **nothing** — no vehicle/parcel/trip/fare table, no route, no tab | whole vertical | **L** |
| 11 | Notifications prefs, privacy settings | `device_tokens` + push wired; **no notification-preference storage**; search recents are device-local with a clear button | prefs table + toggles | **S** |
| 12 | Zaffy can see and act on the basket | **two carts, disconnected** (§3.2) — confirmed AI basket is priced from the wrong cart | unify: either client reads `carts`, or confirm passes the snapshot | **S→M** |
| 13 | Admin permission tiers | one `admin` role; 6 web screens; refunds have a 2-step confirm | `admin_role` enum + per-module gate + audit | **M** |

### 5.1 What the brief asks for that the *code* already does better than the brief

Recording this because a brief-driven refactor is how working things get broken:

- **COD is already risk-gated end-to-end** (`shield_*`, `my_cod_status`, appeal flow, deposit
  reconciliation) — the brief asks for this, it exists.
- **Sponsored content is already labelled** and the ad system records impressions/clicks.
- **Inventory reservation, price-band guarding (`080`), order-item immutability (`081`), price
  audit trail (`079`)** exist — the brief's §13 is policy the repo already enforces in SQL.
- **Four locales at parity**, gated by a test that fails an untranslated key. Marwari included.
- **`variant-isolation`** proves no merchant/rider/admin code ships in a customer APK.

---

## 6. Contradictions and defects found while auditing

Each of these is a place where a screen says something the system does not do. The brief's §15
(`"Do not build fake functionality, placeholder actions that appear operational"`) makes these
in-scope for the audit rather than polish.

**6.1 Zaffy's confirmed basket is priced from the wrong cart** — §3.2. Severity: money.
A confirmed `place_order` calls `create_checkout_order` **without `p_items`**, so the RPC prices
`cart_items` as they were left by the last `add_to_cart` tool call, not the items the customer
reviewed. Fix is small (§8 #12) and must precede any "AI basket" feature work.

**6.2 The Z disc is not the assistant** — §2.2. Two taps and a scroll to Zaffy. Either the disc
becomes the chat and Account moves into the header (the brief's own layout puts profile top-right),
or the brief accepts the hub. Not a nav-tab change; a destination change.

**6.3 Two search bars** — the home `SearchBar` (suggestions, filter chips, mic, Parchi) and an
inline `TextInput` in `UniversalSearchScreen` that cannot show suggestions while typing because
it has no dataset. Different hit areas, different copy, different empty behaviour. The brief's
`UniversalSearchBar` is one component; today it is two.

**6.4 Substitution policy is a dead control** — §3.3. Three radio options in `ProductDetail`
that no cart, order, or payload reads.

**6.5 `AskZaffyBanner` and `CoreKit.PrimaryButton`/`PriceText`/`SecondaryButton` are dead
exports** — the first is a banner component nobody mounts, the rest are primitives every screen
needs and none import. Dead surface that reads as live inventory.

**6.6 Home's "Today's deals" is "Steal Deals under ₹99" — a filter, not a deal.** Not dishonest
(it *is* under ₹99), but the brief lists "Today's deals" as a merchandising surface; `promotions`
and `flash_sales` exist and `get_active_flash_sales` is **called by nothing**. Either use it or
rename the row.

**6.7 Rider cannot decline an offer.** Only server expiry after 45 s. A rider who cannot take an
order has no button.

**6.8 `NoInternetState` is exported and mounted nowhere.** Offline is not handled on any screen;
the brief's §20 table lists Offline as a required state.

---

## 7. What this audit does *not* commission

Explicitly out of scope until the founder decides otherwise:

- **No rewrite of Home, Explore, Product, Basket, Orders or checkout.** All six work and are
  the six the brief ranks highest. Their gaps are the rows in §5, not a new design.
- **No change to the bottom navigation.** It already matches.
- **No change to the brand hex, typography scale, radii or spacing.** They match within one
  deliberate deviation (cream canvas).
- **No new vertical (Move, Services bookings) in the same phase as 1–6.**
- **No multi-shop before the fulfilment model** (#6 before #2 is forbidden; see §8).

---

## 8. Prioritised implementation plan

Three phases, each shippable and verifiable on its own. The rule: **a phase ends when every
item in it passes `npm run verify` and has a screen you can use on a phone**, not when the code
merges.

### Phase A — finish what is already half-built (small, all ≤ S/M)

| # | Item | Acceptance |
|---|---|---|
| A1 | Zaffy cart unification (§6.1) | Confirmed proposal prices **exactly** the items shown in chat; test asserts `p_items` is passed |
| A2 | Search pagination + server sort (§3.7) | A query with >40 hits pages; "price ↑" is correct across the whole set |
| A3 | Delete or wire the dead controls (§6.4, §6.5) | Substitution persists to the order or is removed; no unimported exports |
| A4 | Offline state (§6.8) | `NoInternetState` mounts on Home, Search, Basket, Orders |
| A5 | Rider decline (§6.7) | A rider can decline; the offer returns to the pool |

### Phase B — the brief's differentiator (M)

| # | Item | Acceptance |
|---|---|---|
| B1 | Fulfilment model (§5 #2) | `delivery_mode` stored; `get_fulfilment_modes_for_store` returns eligible modes; a mode that cannot be met is not offered |
| B2 | Server ETA (§5 #3) | Every promise string reads from the ETA; **zero** hardcoded "25–30" remains (currently 37 + 16) |
| B3 | Explore sections (§5 #4) | Six honest cards; nothing tappable that leads to an empty screen; Coming-soon has notify-me |
| B4 | `business_type` + nearby (§5 #5) | Nearby / Wholesale / Manufacturers are real queries over real columns |
| B5 | StoreDetail enrichment (§5 #5) | Hours, verified, phone, `geo:` directions, and `store_ratings` **read** |

### Phase C — the two large ones, after A and B are in customers' hands

| # | Item | Gate |
|---|---|---|
| C1 | Multi-shop fan-out (§5 #6) | Only after B1; one payment, independent children, pro-rata cancellation |
| C2 | Live tracking (§5 #7) | Only after the rider GPS write path exists |
| C3 | Services provider model (§5 #9) | A separate phase; does not share order tables |
| C4 | Zaff Move (§5 #10) | Last. No tab until there is a booking |

### Explicitly deferred, with reason

- **ZaffID stays Coming Soon.** Round 32's decision stands; the screen is honest and must not be
  "finished" by inventing cards.
- **Recommendations / recently-viewed / trending.** No table, no signal. The brief's own rule —
  "No fake trending/popular data" — makes absent the correct state.
- **Passenger mobility** in Move, subject to the brief's own legal caveat.

---

## 9. Decisions this audit needs from the founder

1. **Cream canvas vs `#F5F6F7`** (§4). One line changes the whole app; it is a brand decision.
2. **Error red**: keep the accessible `#C81E1E` or adopt the brief's `#D94841` and accept AA
   failure? Recommendation: keep.
3. **The Z disc**: assistant, or account hub? (One tap vs two; the brief wants one.)
4. **Phase order**: A then B then C as written, or does the fulfilment model jump ahead of
   Phase A's cleanup?

Nothing in §8 starts until these four are answered. That is the brief's §16 instruction —
*audit, then wait for approval* — and it is the right one.

---

## Appendix — every number in this file, reproducible

```bash
find apps/mobile/src -name '*.ts' -o -name '*.tsx' | wc -l                       # 236
find apps/mobile/src -name '*.ts' -o -name '*.tsx' | xargs wc -l | tail -1       # 65186
find apps/mobile/src/screens -name '*.tsx' | wc -l                               # 67
ls infrastructure/database/*.sql | wc -l                                         # 103
grep -rhoiE 'create table (if not exists )?public\.[a-z_]+' infrastructure/database/*.sql | sort -u | wc -l   # 115
grep -rhoiE 'FUNCTION public\.[a-z_0-9]+' infrastructure/database/*.sql | sort -u | wc -l                      # 161
grep -rho "\.rpc('[a-z_0-9]*'" apps/mobile/src | sort -u | wc -l                 # 57
ls -d supabase/functions/*/ | grep -v _shared | wc -l                            # 16
grep -rn "'/carts'\|from('carts')" apps/mobile/src | wc -l                       # 0  ← §3.2
grep -rn "25–30\|25-30\|20–30\|20-30" apps/mobile/src --include=*.ts --include=*.tsx | wc -l   # 53
npm test 2>&1 | grep -E '^# (tests|pass|fail)'                                   # 591/591/0
node scripts/verify.mjs                                                          # 13 gates
```

---

*This audit changed no code. It corrected one claim in `MOBILE_UI_SPEC_V1.md` §3 in place, and
records the two places where the brief and the design system genuinely disagree so that the
founder decides them rather than an agent.*

---

## 10. Phase A — done, and what it turned up

**2026-11-26, same branch.** The founder approved all five Phase A items. What shipped, and the
three findings that only appeared once the work was actually done:

| # | Item | Shipped | Notes |
|---|---|---|---|
| A1 | Zaffy cart pricing | `cartSnapshot` returns `store_id`; the proposal freezes `items`/`store_id`/`expected_total_paise`; `placeOrderPayload` carries `items`; the executor passes `p_items`; the card prints the frozen basket. Pinned by `zaffy-place-order-contract.test.ts` (8 tests). | §3.2's "the app never calls search" was wrong; this was the real defect — see below. |
| A2 | Search paging + sort | `088_search_pagination_and_sort.sql` adds `p_offset` + `p_sort`; `total_count` was already in the rettype and is now read; the screen shows "Showing 40 of 312" with a Show-more control; the four sort chips moved to the server. | The card and filter strip were extracted to `SearchResultCard.tsx` / `SearchFilterBar.tsx` because the 859-line budget had **zero** slack. |
| A3 | Dead controls | Substitution radios **deleted** (6 dictionary keys × 4 locales removed with them) and replaced by the rule the backend actually enforces; `sub*` styles deleted. | §6.5's "dead exports" claim was partly wrong — see below. |
| A4 | Offline | `useNetworkStatus` (expo-network) + `OfflineBanner` mounted once above the customer stack; `NoInternetState` grew a `compact` banner mode; its hardcoded "Delivery in 25–30 min in Makrana" chip removed. | Mounted as a banner, not a screen: the basket and order history are readable offline, so a full-screen block would hide working content. |
| A5 | Rider decline | `089_rider_offer_response.sql`: `respond_to_delivery_offer(task, intent)` + `delivery_offer_declines` + allocator exclusion. Hook and screen wired. Pinned by `rider-offer-response.test.ts` (8 tests). | The accept button has **never worked** — see below. |

### Three corrections this phase found in the audit's own §6

1. **§3.2 / the spec's "the app never calls search" — wrong.** `UniversalSearchScreen` calls
   `search_products` directly and always has. The real defect was the missing `p_offset` and the
   client-side sort. (Corrected in the spec during round 41; recorded here because this file is
   where the number was first written down.)

2. **§6.5 "`CoreKit.PrimaryButton` is dead" — wrong.** `StateViews.tsx` exports its own
   `PrimaryButton` and *that* is the one screens import; `CoreKit`'s is shadowed, not unused.
   `SecondaryButton` and `PriceText` are re-exported by `shared/ui/index.ts`, which
   `DEAD_CODE_DECISIONS.md` already records as deliberate API — and the dead-export test does not
   flag them. So A3's real target was the substitution control and `AskZaffyBanner`, not the kit.

3. **§6.7 understated the rider bug.** The audit said "a rider cannot decline". The truth is
   worse: **a rider cannot accept either.** `005:53` dropped the rider UPDATE policy, so
   `acceptOffer`'s direct write matches no policy, affects zero rows and returns `204 []` — no
   error. `.throwOnError()` never fires, the UI reports success, and the countdown keeps running.
   Decline, meanwhile, had a button whose handler prop was never passed by the screen.

**Still open from A3:** `AskZaffyBanner.tsx` (606 lines) is not mounted — `FeedSlotView` renders the
lighter `AskZaffyBreak` instead. It is not deleted here because `ask-zaffy-banner.test.ts` pins its
copy, mascot assets and motion contract, and deleting it would mean rewriting that test file's
premise. It is recorded in `DEAD_CODE_DECISIONS.md` as kept-with-a-reason.

**Still broken, and now pinned as such:** `confirmPickup` in `useRiderTask` has the same RLS
defect as accept did. It is left alone deliberately — pickup is a custody transition that belongs
with the OTP handover and needs its own RPC and its own tests, not a footnote in A5.
