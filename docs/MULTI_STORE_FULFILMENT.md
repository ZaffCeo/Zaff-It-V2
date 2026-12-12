# One basket, several shops — and who decides how it arrives

The product rule, in the founder's words: _"user koi bhi cheez order kar sakta
hai, usko cart ya different seller ka error mat do."_ A basket is not a
constraint. The platform decides fulfilment; the customer sees one checkout.

## What exists today (2026-11-26)

| Piece                   | State                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| Basket in the app       | **one store per cart** — adding from another shop opens `BasketReplaceDialog` ("Items from another store…") |
| `cart-preview`          | single `store_id` in the payload                                                                            |
| `checkout-create-order` | single `store_id`, one order                                                                                |
| `orders` row            | exactly one `store_id` — correct: an order is what one shop packs                                           |
| Fulfilment planner      | **new**: `apps/mobile/src/features/cart/multiStorePlan.ts`, 11 node tests                                   |
| `checkout_groups`       | **new**: migration 104 — one purchase, N orders, a recorded `mode`                                          |

## The decision the platform makes

Input: the basket (lines grouped by shop) and each shop's own numbers (open,
minimum, fee, prep minutes, coordinates).

1. **Nothing is dropped silently.** A closed shop, a shop below its minimum, or a
   shop we could not reach becomes a `caveat` attached to that shop, in plain
   language: _"Makrana Super Kirana is closed right now. Keep these items to order
   when it opens."_
2. **Collection order = packing order.** The shop that is ready soonest is
   collected first, so a rider never waits outside a shop that is still bagging.
   Distance breaks ties, then name — the plan is deterministic.
3. **One rider or several.** Up to **3** pickups inside a **3 km** spread (straight
   line) is one trip and pays **one** fee — the larger of the shops' fees, not the
   sum. Beyond that the basket travels as separate deliveries, each with its own
   rider, each paying its own fee, still one payment.
4. **No invented ETAs.** `prepMinutes` orders the route; it never becomes a
   delivery estimate. `FulfilmentPlan` has no `etaMinutes` field at all — the
   number is absent until a routing source answers, per the standing rule.

## What still has to be wired

This is the honest list — the planner is the brain, not yet the body:

1. **Cart state**: `useAppStore` holds `cartStoreId` and a flat item list. It
   becomes a per-shop map; `BasketReplaceDialog` stops being a blocking confirm
   and becomes the plan summary.
2. **`cart-preview`**: accept `items[]` with per-line stores and return per-shop
   quotes plus the plan (the same rules as the TS module, ported to the function).
3. **`checkout-create-order`**: create one order per shop, insert the
   `checkout_groups` row first, stamp `checkout_group_id` on each order, all in
   one transaction — or fail together.
4. **Rider assignment**: `order-lifecycle` assigns per order today. For
   `single_rider_route` the group must be offered as one task with N pickups; that
   is the next backend batch.
5. **Customer surfaces**: cart grouped by shop with per-shop subtotal and the plan
   sentence; the orders list groups children under one card.

Each of these is a small, testable PR. Doing them out of order is how a checkout
starts failing at 9 pm — so the order above is the order to ship them.

## Why not "just remove the dialog"

Because then the second shop's items would be added to a cart that checkout
prices as one store: the total would be wrong, and the customer would find out at
payment. The block exists for a real reason; the fix is the plan behind it, not
the removal of the guard.
