# Zaff-It — Screen-by-Screen UI Specification (v1)

**Status:** design freeze candidate, 2026-11-26
**Scope:** the eight priority screens from the product brief, plus the backend
contract each one implies.
**Method:** every screen below was written against the repository as it exists at
`7c6d9d4`, not against the brief's aspirational list. Where the brief and the code
disagree, §0 records the disagreement and §10 lists the gap as work rather than
describing a screen that cannot be built yet.

---

## 0. What the repo actually has today

Measured, not remembered. This section is the reason the rest of the document can
be trusted.

### Live and matching the brief

| Brief item | Reality |
|---|---|
| One account, multi-role | `user_roles` + `my_roles()`, Instagram-style persona switch, `BusinessTab` registered only for merchant role |
| Inventory truth server-side | `inventory`, `reserve_inventory`, `release_inventory`, `create_checkout_order` |
| Payment integrity server-side | `payments`, `refunds`, `complete_manual_refund`, COD deposit + `rider_cod_deposits` |
| Audit trail | `audit_logs`, `record_audit_log`, `zaffy_tool_audit_logs` |
| Search with synonyms + typo tolerance | `015`/`016`: `search_vector` GIN, `pg_trgm`, `search_synonyms`, `search_products` |
| Zaffy AI with tool calls | `add_to_cart`, `get_my_cart`, `create_checkout_order`, `execute_place_order`, `get_my_orders`, `get_my_order_details`, `execute_update_shop_availability` |
| Ad system with sponsored labels | `ad_campaigns`, `get_sponsored_stores`, `get_home_banner_ads`, `record_ad_event` |
| Services (requests + quotes) | `service_requests`, `service_quotes`, `submit_service_quote`, `accept_service_quote` |
| Verticals with fee config | `ops_vertical_config`: grocery, medicine, medicine_night, laundry |

### The four places where the brief and the code are far apart

These drive the priority order in §10. Do not build a screen that assumes one of
these exists.

**1. There is no Kwick / Same Day / Scheduled / Pickup model.**

`orders.fulfillment_type` today accepts exactly `('merchant', 'dark_store')` — that
is *who owns the shelf*, not *how fast the promise is*. `ops_vertical_config` is a
fee table keyed by vertical (grocery/medicine/laundry), not a delivery-speed model.
`delivery_tasks` has no slot, window or deadline column at all.

So the brief's central differentiation — three speeds and a pickup mode — has **no
storage** today. Section 4 specifies the model and the migration it needs; until
that migration lands, the Home selector in §1 renders only `Kwick`.

**2. Multi-shop basket exists in the schema but not in the app.**

`orders.parent_order_id` and its partial index were added in `009` *for readiness*.
Nothing uses it. `CartCheckoutScreen` builds a single `create_checkout_order` call
with one `cartStoreId`, and `addToCart` returns `switchedStore` — the app's current
answer to a second shop is "replace your basket".

That is a deliberate, defensible product position for phase 1 and it must be stated
plainly: **the brief's "multiple shops in one basket, separate sub-orders" is a
phase-2 feature that needs a real checkout fan-out, not a UI change.** Section 6
specifies both the current single-store behaviour and the target fan-out.

**3. Explore is a product grid, not an ecosystem directory.**

`CategoryDeepDiveScreen` is now the street-of-aisles (round 38) and shows **product
categories**. The brief wants Nearby Shops / Wholesale / Manufacturers / Services /
Move / Fresh Market / Local Brands — none of which exists as a browse surface.
`stores` has no business-type column: no `retail | wholesale | manufacturer` tag.

**4. Services is a request board, not a booking system.**

`service_requests` category check is `('repair','cleaning','appliance','tutoring',
'beauty','other')` with status `open → accepted → closed`. There is **no provider
entity, no slot, no schedule, no tracking**. A "Zaff Services" screen that promises
"professional, slot and job status" cannot be built on this without new tables.

### Navigation today (for reference)

Tabs, in declaration order: `HomeTab`, `ExploreTab`, **`AccountTab` (the raised
Zaff disc — this is where Zaffy opens)**, `CartTab` (Basket), `TrackingTab`
(Orders), and `BusinessTab` for merchants only.

The brief says "Main bottom navigation ko change nahi karunga: Home, Explore, Z,
Basket, Orders". **That is already true.** The only naming difference is that the
centre disc is implemented as the account screen with Zaffy opening from it —
which is why §5 puts Zaffy there rather than inventing a new tab.

---

## 1. Home

**File:** `apps/mobile/src/screens/customer/home/CustomerHomeScreen.tsx`
**Route:** `HomeTab`

### Layout, top to bottom

| # | Element | State / behaviour |
|---|---|---|
| 1 | Brand row: wordmark, Zcoin chip, avatar | Avatar opens `AccountTab`. Zcoin chip shows live `wallet_spendable()` balance; hides at 0 rather than showing "₹0" |
| 2 | Delivery location | Current address + pincode. Tap → `AddressBook`. If the address is outside any `service_zones` row, the row turns warning-coloured and the whole feed renders its "we do not deliver here" state — **never** a feed of unorderable products |
| 3 | Universal search | Products, shops, categories, services. Debounced 250 ms. Opens `UniversalSearch` with `initialQuery`. Voice and Parchi buttons sit inside the field |
| 4 | **Fulfilment selector** | `Kwick` only, today (§0.1). When §4's migration lands, this becomes Kwick / Same Day / Scheduled / Pickup. Selecting a mode filters the feed to products whose store can meet that promise — the filter is server-side, not a client `.filter()` |
| 5 | Category grid (2×3, 16 total) | From `categoryMeta.ts`. A tile with an empty `catalogueCategories` shows "Coming soon" and is not tappable. 10 of 16 are empty today |
| 6 | Zaff Fresh highlight | Own-supply godown. Real stock from `inventory`, not a static banner |
| 7 | Frequently bought | From the customer's own `order_items` history, deduped, in-stock only. Empty for a first-time customer — the section is omitted, not shown empty |
| 8 | Feed: interleaved slots | `feedPlan.ts` (round 38): product rows with banner / sponsored / editorial / Ask Zaffy breaks at a capped density, honest end card |
| 9 | Bottom navigation | Five tabs + conditional Business |

### Actions

| Action | Result |
|---|---|
| Tap product | `ProductDetail` with the product object |
| Tap `+` | Add to cart. Cross-store add asks first (`ReplaceBasketModal`) — see §6 |
| Tap category tile | Filters the feed in place, toast confirms; long-press opens `CategoryDeepDive` for that category |
| Tap sponsored slot | `record_ad_event('click')`, scopes feed to that store, toast says "Sponsored" |
| Pull to refresh | Reloads catalogue (page 0), resets paging |

### States

- **Loading:** skeleton rows inside the header's category block, not a full-screen spinner. The feed below renders nothing until the first page lands.
- **Empty shelf:** honest empty state with "Try again" — never `FALLBACK_PRODUCTS` in a live build.
- **Error:** error banner above an *empty* grid. Stale rows under an error banner are forbidden (pinned by `home-catalogue.test.ts`).
- **Out of zone:** as row 2.

### What is missing vs the brief

- "Recently viewed" and "Recommended for you" — no `recently_viewed` table and no recommendation surface. Phase 2; until then their absence is correct rather than a placeholder carousel of fake data.
- One-tap reorder exists (`ReorderRail`); the brief's "Smart Reorder" (auto-suggest *regulars*) needs the same history query with a frequency threshold. Cheap once phase 1 ships.

---

## 2. Explore

**File:** `apps/mobile/src/screens/customer/discovery/CategoryDeepDiveScreen.tsx`
**Route:** `ExploreTab`

### Today

The street of aisles (round 38): Aisle Index with live buyable counts, then one
full-width band per **product category** with a signboard and a filmstrip.

### Target

Explore becomes two layers, because the brief is right that "Explore = second Home"
is waste:

**Layer 1 — the shell (new).** Above the aisle street, a segmented identity row:

```
[ Shops ]  [ Wholesale ]  [ Services ]  [ Move ]  [ Fresh ]  [ Brands ]
```

- `Shops` is the only segment live in phase 1, and it is the default.
- `Wholesale`, `Services`, `Move`, `Brands` render a **single honest card** each: what the section is, and "Opening in Makrana soon — tell us what you need" which files a `service_requests` row of category `other`. That is a real backend write, not a mailto.
- `Fresh` maps to the existing Zaff Fresh godown catalogue — buildable today, no new tables.

**Layer 2 — the street.** Unchanged. It is the product browse and it works.

### What the brief needs that does not exist

- **Nearby Shops directory.** Requires `stores.business_type` (`retail | wholesale | manufacturer`) and a `get_nearby_stores(p_lat, p_lng, p_radius, p_type)` RPC. `stores` already has lat/lng and `is_open`; the missing piece is the type tag and the radius query.
- **Shop profile enrichment.** `StoreDetailScreen` today shows name, open/closed and the catalogue. The brief wants hours, verified status, phone, directions, reviews.
  - Hours: `stores.opens_at` / `closes_at` — exists, **not shown on the screen**.
  - Verified status: `verification_requests` — exists, not surfaced on the shop page.
  - Phone: `stores.phone` — exists, not usable as a call action.
  - Ratings: `store_ratings` is **written** (thumbs up/down from `022_w3_rating_tip.sql` after a delivered order) but **never read** by `StoreDetailScreen`. So the brief's "reviews and ratings" is a read, not a new model — the cheapest win in this table.
  - Directions: no map or deep link anywhere in the app (`OrderTrackingScreen` has no map either). Needs a `geo:`/maps URL with the store's lat/lng, which are already stored.
- **Price comparison across shops.** Two shops hold the same product today only if they both list it in `store_products`. A comparison view is a query, not a new model: `SELECT product_name, store, price FROM store_products WHERE product_id = $1`. Buildable when at least two stores carry overlapping SKUs — a data condition, not a code one.

---

## 3. Search (UniversalSearch)

**File:** `apps/mobile/src/screens/customer/discovery/UniversalSearchScreen.tsx`
**Route:** `UniversalSearch`

### The one thing that must change before anything else

> **CORRECTED 2026-11-26 (round 41).** This section originally claimed the app
> "never calls the server's search" and that `search_products` was unused. That is
> **false**, and the error was caught by re-reading the file rather than trusting the
> earlier note. `UniversalSearchScreen` calls `search_products` with a real
> `p_query` on mount and on a 300 ms-debounced keystroke (lines 149–168); the home
> `SearchBar` only navigates there with `initialQuery`. The four `p_search: null`
> sites call `get_store_catalogue`, a different function. See
> `docs/REPO_AUDIT_2026-11-26.md` §3.7 for the commands that prove it.

**What is actually wrong with search**, in order of customer impact:

1. `search_products` has **no `p_offset`** and the screen asks for `p_limit: 40`.
   A broad query silently truncates at 40 with no "load more".
2. Sort (`price ↑`, `price ↓`, best off) is computed **client-side over those 40
   rows** (`sortedRows`, line 310), so "cheapest" means "cheapest of page one".
3. The result set is already cross-store (`p_store_id IS NULL` is legal and is the
   default), so the "searched all stores" legend is truthful.

**Spec:** add `p_offset` and a `p_sort` parameter to the RPC; page results on
scroll; keep client sort only as an optimistic re-order of the rows already held.

```
on submit → rpc('search_products', { p_query, p_limit: 20, p_offset })
loading   → keep showing the last results, with a subtle top progress line
            (clearing the list on every keystroke is what makes search feel broken)
empty     → "Kuch nahi mila" + the top three *category* matches as a way out
```

Why this ranks above every new screen: it makes 1,000+ lines of existing database
work do its job, and it is the difference between "search finds what the shop has"
and "search finds what happened to be on page 1".

### Result grouping

Products, Shops, Services in one list, sectioned, with a segment filter that
mirrors the brief's `Products | Shops | Services` chips. Sponsored results, where
present (`get_sponsored_search`), carry the mandatory visible `SPONSORED` tag —
the same rule as the feed.

### Limit, stated honestly

> **CORRECTED 2026-11-26 (round 41).** The original text here said
> `search_products` "searches one store's catalogue". Also false: the RPC's WHERE
> clause is `AND (p_store_id IS NULL OR sp.store_id = p_store_id)`, and the screen
> passes `p_store_id: null` unless a store chip is selected — the search is already
> cross-store. The real limit is the cap: **40 rows, no offset** (see above).

`search_products` supports `p_store_id` scoping (used by the store-filter chips) and
`p_category_id` filtering, but **not** pagination. Until `p_offset` exists, the UI must
say "showing the first 40" rather than implying completeness — an honest cap beats a
silent one.

---

## 4. The fulfilment model (Kwick / Same Day / Scheduled / Pickup)

This is the brief's biggest differentiator and the repo's biggest gap. It needs a
migration before any of it can be shown.

### Proposed model

```sql
-- How fast we promise. Separate from fulfillment_type, which says who owns stock.
ALTER TABLE public.orders
  add column if not exists delivery_mode text not null default 'kwick'
    check (delivery_mode in ('kwick', 'same_day', 'scheduled', 'pickup'));

-- For scheduled: the window the customer chose.
ALTER TABLE public.orders
  add column if not exists scheduled_window_start timestamptz,
  add column if not exists scheduled_window_end   timestamptz;

-- For pickup: where and when.
ALTER TABLE public.orders
  add column if not exists pickup_ready_at timestamptz;

-- A constraint that makes the modes honest.
ALTER TABLE public.orders
  add constraint orders_scheduled_needs_window
    check (delivery_mode <> 'scheduled'
           or (scheduled_window_start is not null and scheduled_window_end is not null));
```

**Server-side eligibility, not client filtering.** A product appears in `Kwick`
only if: `inventory.available_to_sell > 0`, the store is open, the store is within
Kwick radius, and a rider capacity check passes. That is a new RPC
`get_fulfilment_modes_for_store(p_store_id)` plus a `p_delivery_mode` argument on
`get_store_catalogue`. The client must never compute this.

### The promise rule (the brief is right and this is non-negotiable)

Do not print "10 minutes". `delivery_tasks` has no estimate column, and the app
currently renders a hardcoded `25–30 min` window. Both are the same class of lie.

**Spec:** ETA is computed server-side from store `prep_time_minutes`, distance
(Haversine on `stores.lat/lng` vs the delivery address) and a per-zone rider
capacity factor. Show it as a range with the basis in the subtitle
("25–30 min · 3 shops near you"). Until the computation exists, show the store's
`prep_time_minutes` with the label "shop prep time", not a delivery promise.

---

## 5. Zaff — the AI action hub

**Entry:** centre disc → `AccountTab` → Zaffy; and `ZaffyChat` route from anywhere.
**Backend:** `supabase/functions/zaffy-ai-assistant` (Gemini → Groq → OpenRouter →
Cloudflare fallback chain, 10/min per user, tool-calling).

### The eight prompts, mapped to what actually works

| Brief prompt | Reality |
|---|---|
| Order groceries | `add_to_cart` + `get_my_cart` + `create_checkout_order` — works |
| Find a shop | `get_my_shop` is merchant-scoped; customer-side shop search does not exist yet (§3) |
| Search by photo | Parchi photo mode exists (`ParchiSheet`); OCR → list → add works |
| Speak to Zaffy | Voice input exists on Home search |
| Make my parchi | `ParchiSheet` — paste list or photo, matches catalogue, adds. **This is the strongest existing feature and the brief under-sells it** |
| Repeat my order | `get_my_orders` → re-add. One tool short of automatic |
| Find a service | `service_requests` create — works, but it files a *request*, it does not book a provider |
| Book transport | Does not exist. No table. Do not add the button until it does |

### Constraint the brief states and the code already honours

"AI ko price, inventory, refunds ya payment ka final authority nahi dena."
Correct, and already true: Zaffy's tools call the same RPCs a human tap calls, and
`zaffy_action_proposals` records proposals rather than executing privileged
actions. Keep it that way — a new tool must be an existing RPC, never a new
privileged path.

### UI spec

- Chat, not a command palette. The eight prompts are **chips above the input**, not buttons that fire blind — tapping one inserts its text into the input so the customer can edit it.
- Every Zaffy action that changes state (cart, order) renders a **confirmation card with the real numbers**, and only the customer's tap commits it. No silent writes.
- Order-status questions answer from `get_my_order_details`, never from conversation memory.
- On failure: "Zaffy is not reachable right now" plus the manual path (search link). Never a fabricated answer.

---

## 6. Basket & checkout

**File:** `cart/CartCheckoutScreen.tsx`
**Route:** `CartTab`

### Today — specify it honestly

**Single-store basket.** `addToCart` returns `{ switchedStore }`; the UI asks
before replacing. This is a real product decision, not a bug, and phase 1 keeps it.
The brief's multi-shop basket needs the fan-out below.

### Layout

```
Basket
├─ Store header (name, open/closed, prep time)
├─ Item rows: image, name, unit, stepper, line total, remove
├─ Substitution policy per item  ← exists in ProductDetail, must surface here
├─ Bill: subtotal, delivery, taxes, Zcoin redemption, total
├─ Coupon entry (eligibility from backend, never client)
├─ Fulfilment: mode + address + estimated window (§4)
└─ [Place order]
```

### The checkout flow, and where validation lives

| Step | Server does | Client does |
|---|---|---|
| Open basket | — | Renders cached cart |
| Review | `create_checkout_order` re-reads `inventory`, applies live prices, returns either a priced draft or a mismatch list | Shows the diff: "Onion price changed ₹32 → ₹35. Continue?" |
| Stock check | Reserve via `reserve_inventory` **inside** the same transaction as order creation | Shows which lines dropped |
| Substitute | Customer's policy from `ProductDetail` (`call_me` / `best_substitute` / `refund_item`) travels with the order | Confirms the policy before placing |
| Pay | `payments` row; Razorpay or COD per server eligibility | Opens Razorpay sheet or confirms COD |
| Place | `create_checkout_order` → `orders` + `order_items` + inventory movement | Navigates to `OrderTracking` |

**Hard rule:** the client never computes a total that is shown as final. It may
echo a number for responsiveness, but the number the customer pays comes back from
the server, and a mismatch is shown, not silently corrected.

### Target: multi-shop (phase 2)

```
POST create_checkout_group(items[])
  → parent order (parent_order_id IS NULL)  ← one payment
      ├─ child order (store A)   ← independent accept/cancel
      └─ child order (store B)   ← independent accept/cancel
```

Constraints that make this safe:

1. One payment per group, child orders carry `parent_order_id`.
2. Each child settles independently (`settle_seller_batch` is per store already).
3. Cancelling a child refunds **pro-rata** and never touches its siblings.
4. The group is only placeable if every child can be fulfilled — a half-placeable basket is offered with the unfulfillable lines removed, explicitly, not silently.

The schema is ready (`parent_order_id`, partial index). The RPC and the UI are not.

### States

- **Empty:** one clear line + a search link. Not a cartoon.
- **Price changed:** inline diff, continue/cancel.
- **Out of stock:** line struck through with a substitute action if the store offers one.
- **Payment failed:** order stays `payment_pending`, basket intact, retry offered. Never silently empty the basket.

---

## 7. Orders

**File:** `orders/OrdersAndSupportScreen.tsx`
**Route:** `TrackingTab`

### Tabs, mapped to real data

| Brief tab | Reality |
|---|---|
| All | `orders` for this customer — exists |
| Shopping | `orders` where `parent_order_id IS NULL` and it is not a service — exists |
| Services | `service_requests` + `service_quotes` — **a different table with different states**, must not be merged into the order list |
| Move | Does not exist. Tab is not rendered until the feature is |

Do not render an empty "Move" tab to signal a roadmap. An empty tab reads as a
broken feature; a card in Explore reads as a plan.

### Order detail states (each already in the DB)

`created → payment_pending → placed → accepted → preparing → ready_for_pickup →
rider_assigned → picked_up → out_for_delivery → delivered`, plus `cancelled`,
`refund_pending`, `refunded`.

Each state maps to one line of customer-facing copy and one action:

| State | Copy | Action |
|---|---|---|
| accepted | "Shop accepted. Preparing now." | Cancel if before `preparing` |
| preparing | "Being packed" + prep ETA | — |
| rider_assigned | "Rider assigned" | Call rider (support), not a raw phone number |
| out_for_delivery | Live map if `rider_locations` is fresh (< 2 min), else static ETA | — |
| delivered | Receipt, invoice, reorder | Rate / report |
| cancelled | Reason + refund status in the same card | — |

### Delivery OTP

`delivery_handover_otps` + `pickup_otp_hash` exist. The spec: the OTP is shown to
the **customer** only, large, and only when the order is `out_for_delivery`. It is
never in the notification body, never in a URL.

### What is missing

`rider_locations` exists but there is no customer-facing live-tracking screen with
a map. `OrderTrackingScreen` shows status history. Live map is phase 2 and needs
polling or a Realtime subscription plus freshness rules — a real piece of work, not
a UI polish item.

---

## 8. ZaffID, Zcoin, Support

Covered by `AccountComplianceScreen`, `WalletScreen`, `ZaffIdScreen`. Round 32
decision stands: **ZaffID is Coming Soon** — no fake cards, no claim button, no
dummy auth. The screen explains what it will be and states plainly that it is not
live. Do not "finish" it by inventing data.

Wallet (`Zcoin`) is live: `wallet_credit`, `wallet_redeem`, `wallet_spendable`,
`expire_wallet_credits`, `award_coins`. The brief's list (balance, cashback, earn
history, redeem, refunds, transactions) maps one-to-one onto existing tables and
is the most complete vertical in the app.

---

## 9. Cross-cutting rules for every screen

These are not per-screen decisions; they are constraints a screen must satisfy to
be accepted.

1. **Four locales or no merge.** Every string in `en`, `hi`, `hi-Latn`, `mwr`. The
   `hi-Latn` parity test fails a key that silently holds English.
2. **44×44 minimum touch targets.** `a11y-pressable-labels.test.ts` counts
   unlabelled pressables and fails if the number rises.
3. **Colour from tokens only.** `check-structure.mjs` fails a hardcoded hex over the
   file's budget, and fails again if the count drops without the budget being lowered.
4. **Sponsored is always labelled.** A paid block that looks organic is a defect,
   not a style choice.
5. **No invented data.** No fallback products in a live build, no placeholder
   reviews, no "10 minutes" we cannot measure, no Move tab for a feature that does
   not exist. An honest empty state beats a plausible lie.
6. **Server is the authority** for stock, price, payment, refund, COD eligibility,
   rider truth. A screen may display a cached number but must show the server's
   number before money moves.
7. **Look up the API, do not remember it.** `npm run api -- <package> <symbol>`
   (see `AGENTS.md` §1). Two build cycles were lost to a remembered token name.

---

## 10. Gap register — what must be built, in dependency order

Ordered so that each step unblocks the next. Estimates are relative size, not days.

| # | Work | Unblocks | Size |
|---|---|---|---|
| 1 | Search pagination: `p_offset` + server sort on `search_products` (§3) | Results past the 40-row cap; "cheapest" true across the whole set | S |
| 2 | `delivery_mode` + window/pickup columns + `get_fulfilment_modes_for_store` (§4) | Kwick/Same Day/Scheduled/Pickup selector | M |
| 3 | Server-computed ETA replacing the hardcoded 25–30 window (§4) | Honest delivery promise | M |
| 4 | `stores.business_type` + `get_nearby_stores` RPC | Explore → Nearby Shops, Wholesale, Manufacturers | M |
| 5 | Explore shell with honest per-section cards (§2) | Brief's Explore structure without fake screens | S |
| 6 | `StoreDetail` enrichment: hours, verified badge, phone, directions | Shop profile per brief | S |
| 7 | Multi-shop checkout fan-out (`create_checkout_group`) (§6) | The brief's headline basket behaviour | **L** |
| 8 | Live rider tracking screen + freshness rules | Real tracking | M |
| 9 | Service provider model (provider, slot, booking) | Zaff Services beyond a request board | **L** |
| 10 | Zaff Move (vehicle, fare, trip) | Move vertical | **L** |

**Do not start 7 before 2.** Multi-shop without a fulfilment model means each
sub-order has no promise attached, and the customer sees two ETAs that contradict
each other.

**Do not start 9 or 10 in the same phase as 1–6.** They are the two "large" items
and they are the two the brief correctly defers.

> **Round 41 addendum.** This register was written before
> `docs/REPO_AUDIT_2026-11-26.md`. That audit keeps this ordering, corrects row 1
> (search was already wired; the defect is the cap, not the wiring), and adds three
> items this register missed: **Zaffy's cart unification** (a confirmed AI basket is
> currently priced from the server cart, not the items the customer reviewed — money
> bug), **Zaff Fresh weight-based consent**, and **notification preferences**. Read
> the audit's §8 for the phase plan; read this register for the per-screen detail.

---

## 11. The four things that decide whether this works

Restating the brief's own warning, because it is the correct one and it should sit
in the spec rather than in a chat message:

Reliable inventory, an accurate delivery promise, genuine local prices, and
dependable seller fulfilment. Every screen above is a way of showing those four
things. None of them substitutes for them.

A feed that renders perfectly over an inventory table that is wrong is a worse
product than a plain list over an inventory table that is right.
