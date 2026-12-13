# Checkout — design

Status: **design only**. No order-creation code exists in the customer app today:
every `orders` access is a read. The database has 11 orders and nothing in the
client that could have produced them.

## What is broken right now

| Layer | State |
|---|---|
| `reserve_inventory()` + expiry cron | live in production, tested |
| `close_inventory_reservation()` | live, never called |
| Cart | built, multi-store planning done (`multiStorePlan.ts`) |
| Address, payment, order creation | **absent** |

So the last item of stock can be sold twice: two customers both see stock, both
check out, one gets a cancellation. That is the oversell bug, and it is a
by-product of a half-built checkout rather than a bug in the inventory code.

## Decisions taken (founder authority, 2026-11-26)

1. **Cash on delivery first.** Razorpay KYC and DLT are blocked on GST; Makrana
   pays cash. A payment sheet that cannot be used is not a launch blocker worth
   carrying.
2. **One order per store.** `multiStorePlan` already splits a cart by store; the
   checkout creates one order per group. ZSCFE P1 (a single order across stores)
   stays deferred — it needs `checkout_groups` deployed, which it is not.
3. **Reserve when checkout starts, not when the cart is filled.** Fifteen-minute
   TTL, the interval `reserve_inventory` already uses. Reserving on add-to-cart
   holds stock for browsers; reserving after payment holds nothing at all.
4. **Out of stock blocks the order and offers a substitute.** The substitution
   engine exists; the consent sheet does not. Blocking silently would be worse
   than the current behaviour, so the sheet ships with this work, not after it.

## The shape

```
cart ──▶ POST place_order(group) ──▶ 1. reserve every line (all or nothing)
                                    2. insert order + lines
                                    3. return order id + expires_at

        fail on reserve ─────────────▶ out_of_stock: [lines] ──▶ substitute sheet
```

### `place_order` as a single transaction

Reserving per line from the client means a partial hold: three lines reserved, the
fourth out of stock, and the customer's screen showing a half-placed order. The
RPC must reserve all lines, insert the order, and commit — or roll back and say
which line failed.

Contract (draft, to be written as `infrastructure/database/124_place_order.sql`):

```sql
place_order(
  p_store_id uuid,
  p_lines    jsonb,      -- [{ store_product_id, qty }]
  p_address  jsonb,
  p_payment_method text -- 'cod' for now
) returns jsonb           -- { order_id, expires_at, total_paise }
```

Rules the SQL must enforce itself, never the client:

- Quantities positive, lines non-empty, the store matches the lines.
- `available_to_sell >= qty` **per line**, checked under `FOR UPDATE`.
- The order is priced from the database, never from the request.
- A failed reserve raises; the whole transaction rolls back. No partial orders.

### Closing the hold

| Event | Call |
|---|---|
| Order delivered | `close_inventory_reservation(id, 'consumed')` |
| Order cancelled | `close_inventory_reservation(id, 'released')` |
| Customer never pays / abandons | cron expires it — no client call needed |

The cron already runs every minute, so abandonment cleans itself up. That is why
reserving at checkout start is safe rather than greedy.

## What must not happen

- **No client-side pricing.** Paise come from `store_products`, not the cart.
- **No "reserve later" fallback.** If the RPC cannot reserve, the order does not
  exist. A fallback path is how oversell comes back.
- **No silent substitution.** The sheet states the swap and the price difference,
  and requires a tap.
- **No new order state.** The lifecycle state machine is already written and
  tested; checkout creates an order in its existing first state.

## Order of work

1. `124_place_order.sql` + SQL tests (all-or-nothing, oversell, pricing from DB).
2. `core/api/orders.ts` — typed client wrapper, no UI.
3. Address screen (reuse existing address components).
4. COD confirmation screen.
5. Substitute consent sheet on `out_of_stock`.
6. Maestro: cart → order → tracking, once the Android build is green.

Step 1 is next, and it is the only step that can be proven without a device.

## Honest gaps

- Delivery fee, taxes and minimum order value are **not** specified anywhere I
  can see. COD means the total must be exact at the door, so these need a founder
  decision before step 1 is written.
- Rider assignment is out of scope here; an order with no rider is visible to the
  merchant app, which is where dispatch lives today.
