# Built in the database, missing from the screen

**Asked on 2026-11-26:** *"back-end me check karo kya ban gaya jo frontend pe ab tak nahi aaya"*.

This is the answer, measured against the production project (`mglypwlmwzktxnvlomke`, Postgres 17.12)
on the day it was written. Every "no caller" below is a grep of `apps/mobile/src` and
`packages/shared/src`, not an impression; every row count is from the live database.

## What is live and unused

| Backend | State in production | Reached by | Customer-visible today |
| --- | --- | --- | --- |
| `get_active_flash_sales()` | function + grants (`anon, authenticated`) | **no caller** | nothing. It returns `[]` right now — no sale is live, so there is nothing to show yet either |
| `price_history` + `record_price_change()` | **192 rows**, 89 SKUs, all inside 30 days | `get_price_drops` + `get_product_price_change` (migration 181) | the product page shows the last drop (`describePriceDrop`); Home shows a "Price drops" rail with a "₹X less" chip, hidden when there is no real recent drop |
| `promo_campaigns` / `promo_campaign_codes` / `redeem_welcome_offer()` | **1 live campaign, 4 codes** | **no caller** | the welcome slider, which is raster art with `CODE: WELCOME` baked into the pixels |
| `get_recommended_products(store_id, limit)` | repeat purchases, then store bestsellers | "Aapke liye" rail on Home (`useRecommendedProducts`), called only for a signed-in customer and a real store id (263) | the rail is hidden when the RPC returns no rows |
| `reuse_deals` / `reuse_rentals` / `reuse_handshakes` | tables, RLS, PIN RPC, 48-hour pause all applied | schema only | nothing — the screens are the open half of the ReUse build |
| `mandi_prices` | **0 rows** | no caller | nothing, and correctly so: there is no data to draw a price story from |
| `rider_live_position` | **0 rows** | no caller | the order screen has no live position |
| `notification_dispatches` | **0 rows** | no caller | no in-app inbox |

## What is live and used

- `get_store_catalogue`, `get_master_catalogue`, `get_home_catalogue` — the home
  shelf. Home asks `get_home_catalogue` (264), which merges the master shelf and
  active seller listings into one page of 40 (see the endless-feed note below).
  `get_store_catalogue` stays as the per-store view.
- `reuse_listings` — 100 listings behind the home rail and the `/reuse` hub.
- Order, cart, checkout, offers-on-order and the rider dispatch engine.

## The endless feed, measured

The home already pages: `useCataloguePaging` → `onEndReached` → `get_master_catalogue`
with an offset, de-duplicated by product id, and the end card is only appended when the
backend says there is no next page (`feedPlan.ts`: `if (!inv.hasMore)`).

Verified on the exported web build with a three-page fixture shelf:

| Page | Offset | Rows returned |
| --- | --- | --- |
| 1 | 0 | 30 (of 40 asked, on the figure build) |
| 2 | 30 | 30 |
| 3 | 60 | 20 — short page, so `hasMore=false` and the end card appears |

Production holds 295 rows and the RPC caps a page at 100, so the real feed is eight
pages of 40. Two changes came out of the measurement:

1. `HOME_PAGE_SIZE = 40` is now one exported constant used by **both** the first page
   and every page after it. The cursor is an offset into one shelf; a page-two of a
   different size skips or repeats rows. It was two independent `30` literals.
2. The price row sits at the bottom of the card (`marginTop: 'auto'`) and the name no
   longer reserves a fixed box, so a one-line name does not leave a two-line hole and
   prices still share a baseline across a row.

## What to build next, in the order the data supports it

1. **Price drops** — `get_price_drops(limit)` as a `SECURITY DEFINER` RPC returning
   `product_id, previous_price_paise, new_price_paise, changed_at` (no store, no actor),
   then a "₹7 less since 14 Nov" line on the product card and a "Prices that fell" rail.
   192 real changes are sitting in the table today.
2. **Server-side Buy Again** — call `get_recommended_products` for the signed-in
   customer and merge it with the local history; it is the only personalisation the
   backend has.
3. **Welcome offer redemption** — `redeem_welcome_offer()` plus the four live codes,
   so the offer stops being a picture of a code.
4. **ReUse screens** — deals, rentals, handshakes. Tables first, screens second, which
   is where that work stands.
5. **Flash sales** — wire it when a sale is actually live; a rail on `[]` is a lie.

Not on this list: `mandi_prices`, `rider_live_position`, `notification_dispatches` —
all three are empty in production, so a screen for them would render nothing.
