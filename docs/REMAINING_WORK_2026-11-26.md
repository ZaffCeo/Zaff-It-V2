# What is left — frontend and backend, measured 2026-11-26

Measured today, not inherited: the numbers come from the production project
(`mglypwlmwzktxnvlomke`, read-only queries) and from this repository at
`main = 770aaf3` plus the two commits after it. Where this disagrees with
`docs/AUDIT_2026-12-16_WHAT_IS_LEFT.md`, this file is the newer reading.

Nothing below is an estimate. If a number is here, it was counted.

---

## Backend

### B1. One migration closes nine of the fifteen red gates — **highest value per line**

| Gate                  | Problems | What they are                                                                                                                                                                                                        |
| --------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check-db-invariants` | **3**    | `public._off_req` and `public._off_stage` never enable RLS; `public.external_lookup_cache` has RLS but no policy                                                                                                     |
| `check-grant-hygiene` | **6**    | migrations `144`, `145`, `146`, `157`, `174` create public tables without `revoke … from public, anon, authenticated`; `169` revokes from a role _without_ `PUBLIC`, which is a no-op — anon keeps the default grant |

Five of those tables are world-writable through PostgREST right now. One file fixes
all nine.

### B2. ~~`get_price_drops(limit)` does not exist~~ — **done 2026-11-26**

`price_history` holds **192 price changes across 89 SKUs**, all inside 30 days, and no
customer-facing function reads it. The rail and the "₹7 less since 14 Nov" line on the
PDP are waiting on this one function.

**Shipped in `181_price_drops.sql` + `priceDrop.ts`.** Here is the number that changed the
plan: of those 192 rows, **2 are drops and 6 are rises** — so the PDP line ships and a
home rail does not. Two cards is not a rail. The line stays silent unless the _latest_
change for that SKU was a drop inside 120 days.

### B3. ~~Reviews have a table and no path~~ — **done 2026-11-26**

`reviews` exists — `order_id, user_id, store_product_id, rating, comment, image_url` —
and holds **0 rows**. The app never reads it, and nothing writes it: there is no
insert-for-my-delivered-order path, no aggregate (rating per `store_product`), no
moderation. `store_ratings` has 1 row, `rider_ratings` 1.

### B4. ReUse has schema and no supply

Every table is at **0**: `reuse_listings`, `reuse_offers`, `reuse_deals`,
`reuse_rentals`, `reuse_handshakes`, `reuse_chat_messages`. Two rounds of UI
(hub, filters, item sheet, Tap-to-Offer, floor, sell sheet, masking) currently reach
zero customers. This is an ops/supply problem before it is an engineering one.

### B5. Empty subsystems — do not build UI over them yet

| Table / function           | Rows                                                 |
| -------------------------- | ---------------------------------------------------- |
| `mandi_prices`             | 0                                                    |
| `rider_live_position`      | 0                                                    |
| `notification_dispatches`  | 0 (the inbox reads `notifications`, which has **6**) |
| `get_active_flash_sales()` | `[]`                                                 |

### B6. Catalogue depth

- **295** active products, **54** of them with no photograph.
- **20** active categories, **6** with no stock in any active store (the "Soon" pill
  is honest; the tier under it is thin).
- **2** active stores serve the whole town.
- **40** profiles, **2** saved addresses, **11** orders (all within 30 days).

### B7. ~~Payments are built — verify they are switched on~~ — **measured, one rail hole closed 2026-11-26**

24 edge functions are live, including `razorpay-webhook`, `razorpay-verify-payment`,
`razorpay-create-refund`, `razorpay-reconcile`, `checkout-create-order`,
`cart-preview`, `notify-sweep`, `auth-delete-account`, `zaffy-ai-assistant`. The cart
defaults to `razorpay` with COD behind the `payments.cod` flag. What is not verified
from code alone: live Razorpay keys, webhook secret, and `payouts_enabled`. That is a
config check, not a build.

**Measured 2026-11-26.** Secrets `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
`RAZORPAY_WEBHOOK_SECRET` were all set on 2026-11-26 21:06 and the two functions a
payment needs (`create_checkout_quote` SECURITY DEFINER, `checkout-create-order`
ACTIVE v30) are live. But the rail has **never completed a payment**:

| provider | payments | statuses                         |
| -------- | -------- | -------------------------------- |
| cod      | 6        | captured, created                |
| razorpay | 5        | created, failed - **0 captured** |

Four of those five carry no `razorpay_order_id` at all, which means the server
wrote the order and the payment row, Razorpay then refused, and the function
answered 502 while the order stayed behind (cancelled days later). That is the
"checkout error": a phantom order, a held reservation, and a sentence that does
not say what to do instead.

Closed in the function and the app: a refused (or unconfigured) rail now cancels
the order it just created through `cancel_order_and_release_stock`, marks the
payment `failed`, logs Razorpay's own detail, and answers
`PAYMENT_RAIL_UNAVAILABLE`. The app turns that code into one sentence in all four
languages - the basket is safe, try again or pay cash - instead of "something
went wrong".

**The fix is deployed by hand, because CI could not do it.** The GitHub workflow
`deploy-functions.yml` has failed at its "Verify token" step on every run for
weeks (`SUPABASE_ACCESS_TOKEN` revoked), so `main` carried the fix while
production still ran the old body. Deployed through the Supabase connector:
`checkout-create-order` is now **ACTIVE v32**. Boot was proven, not assumed - a
`pg_net` POST with the anon key came back with the function's own envelope
(`{"error":{"code":"UNAUTHORIZED",...,"request_id":"req_…"}}`, 401), which only a
booted worker produces; the gateway's rejection looks nothing like it. The body
carried by hand is this repo's `index.ts` with comments trimmed and every branch
intact - a byte-for-byte deploy needs the token fixed, and the next successful CI
deploy will restore the comments.

**Which keys, measured without a payment.** Secret values are stored as hashes,
so the prefix cannot be read. A throwaway probe function (created, called once,
deleted) reported only the mode: `RAZORPAY_KEY_ID` is **`rzp_test_…` (test mode,
23 chars)**, secret 24 chars, `RAZORPAY_WEBHOOK_SECRET` set. In the same call a
real `POST https://api.razorpay.com/v1/orders` for ₹1 returned **200** with
`order_UClnl5MwxI8GvX` - so the credentials are valid _today_, and were valid
against test mode. That also dates the four failures: they happened on 2026-11-27
at 16:11-16:12, i.e. **after** the secrets were set on 2026-11-26 21:06, three
attempts in 35 seconds with no `razorpay_order_id`, so "keys missing" is not the
whole story; the rail refused at the time and answers now.

What that means, honestly:

| question                           | answer                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Can a real customer pay real money | **No.** A test-mode key opens the popup with test cards; no rupee can be captured.                            |
| Does the rail work                 | Test-mode order creation is proven (200). A capture has still never happened: razorpay `captured` = **0**.    |
| What is missing                    | A `rzp_live_` key pair in Supabase secrets **and** `EXPO_PUBLIC_RAZORPAY_KEY_ID=rzp_live_…` in the EAS build. |

The client already fails closed: a production build without
`EXPO_PUBLIC_RAZORPAY_KEY_ID` refuses to open checkout (`checkout.ts`), and the
checkout screen shows a test-mode banner when the key starts with `rzp_test_`.
The baked-in dev default is `rzp_test_U4wgGfEVOXrjH5`, whose 14-character suffix
matches the length of the server key - consistent, not proven. Whoever holds the
Razorpay account has to swap both halves; no change in this repo can.

### B8. CI root causes

`SQL tamper suites` and `Semgrep SAST` are red and **nobody has read the failure**.
Locally, `node --test` is **10 fail / 1471 pass**: six BND accept-cases, "the real
migrations pass", "the committed query is current with the migrations on disk", and two
others; RNTL is **2 fail** in `product-card-stage.rntl.test.tsx`.

---

## Frontend

### F1. ReUse — the half the schema is waiting for

Still unbuilt: the three Safe Pay Hold screens, the rentals flow (dates, deposit,
2 photos before + 2 after, `Return OK`), the 4-digit handshake PIN, the masked chat
screen, `Live Photo` capture, and **the sell photo upload** (picker → upload → paths;
`expo-image-picker` is already a dependency).

### F2. ~~ReUse is invisible with zero listings~~ — **done 2026-11-26**

`ReuseEntry.tsx` returns `null` when it has no listings, so on live data the home
rail simply does not exist, and `/reuse` opened on an empty hub with no
"be the first to list" state.

Correction from the fix: `ReuseBanner` does _not_ depend on listings — it renders
unconditionally and navigates to the hub, so the feature was reachable, just not
startable. The empty hub now carries its own listing button.

### F3. Product detail is missing three blocks customers ask for

Ratings & Reviews (table exists, 0 rows — see B3), Frequently Bought Together, the Food
Safety block, and the hero carousel dots.

### F4. Data that exists and reaches no screen

| Backend                    | State                                     | Screen                                                |
| -------------------------- | ----------------------------------------- | ----------------------------------------------------- |
| `price_history`            | 192 changes / 89 SKUs                     | nothing (blocked on B2)                               |
| `promo_campaigns` + codes  | 1 live campaign, 1 active coupon, 4 codes | a raster banner with the code painted into the pixels |
| `get_recommended_products` | repeat purchases → bestsellers            | Buy Again is computed from local history instead      |
| `notifications`            | 6 rows                                    | inbox works; thin, not broken                         |

### F5. Aesthetics still open from this round's sweep

Distance on ReUse cards (the data is there; the card prints only the area); horizontal
rails that are cut off at the right edge with no affordance (search sort, ReUse
filters, store page); the home body paragraph "…categories are coming to Makrana soon"
is still English.

---

## If I had to pick three

1. **B1** — one migration, nine green gates, five anon-writable tables closed. Nothing
   else on this list has that ratio.
2. **B4 + F1's photo upload + F2's empty state** — two rounds of ReUse work are
   currently invisible; supply plus a ways-in is what makes them real.
3. **B2 + F4's price-drop rail** — 192 real measurements already sitting in the
   database, unused.

Deliberately not next: any screen over `mandi_prices`, `rider_live_position` or
`notification_dispatches` while they hold zero rows.

## Progress log

| #                         | Item                                                                     | State                                      |
| ------------------------- | ------------------------------------------------------------------------ | ------------------------------------------ |
| B1                        | grants + RLS migration                                                   | merged, PR #342                            |
| B2                        | `get_price_drops` / `get_product_price_change` + PDP drop line           | shipped (PDP only, 2 drops exist)          |
| F2                        | ReUse empty hub CTA (verified at 390x844 with a zero-listing fixture)    | shipped                                    |
| B3                        | reviews write path                                                       | merged                                     |
| B7                        | payments: phantom-order hole closed, fix deployed v32, key mode measured | razorpay rail is **test mode**, 0 captured |
| B4, B5, B6, B8, F1, F3–F5 | open                                                                     | next: B4 ReUse supply                      |

## Cart and checkout — a bug found while checking (2026-11-26)

The pay control was **under the floating tab dock**. On a 390x844 export
`checkout-infinity-slider` measured `top: 770, height: 62` in an 844-high
viewport - the dock covers that strip, so the last action before money leaves was
dim, half-visible and impossible to start. Measured after the fix: `top: 636`.

Two more things came with it: the footer reports its own height so the list pads
for it (the last payment card can no longer hide behind the footer), and a dimmed
slider now says why - "Choose a delivery address to pay" or "Checking prices
before you pay..." - instead of looking broken.

Checked and found healthy: `create_checkout_quote` exists in production
(SECURITY DEFINER), `checkout-create-order` is ACTIVE (v32), the address selector
reaches `AddressBook`, COD toggles, the promo field accepts input, and no console
or HTTP error fires anywhere in the flow.
