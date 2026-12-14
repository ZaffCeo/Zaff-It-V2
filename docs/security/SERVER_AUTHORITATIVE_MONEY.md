# Money is server-authoritative

*Written 2026-11-26, with migration 138. Applies to every rupee the platform moves.*

The founder's rule: **koi browser se manipulate, fraud ya cheat na kar sake — har
paise wali cheez server side.** This is the model that makes it true, the one
hole that made it false, and the tests that keep it true.

---

## 1. The model

Three sentences:

1. **A client may name a product and a quantity. It may never name a price, a
   fee, a discount, a payout or a status.**
2. **Every number on an order is computed inside the transaction that creates
   it**, from `store_products` / `products` / `service_zones` rows locked `FOR
   UPDATE` — never from a request body.
3. **Money columns are immutable after creation**, and the tables that hold them
   are not writable by `authenticated` or `anon` at all.

### 1.1 What the client sends, and what comes back

| Path | Client sends | Server decides |
| --- | --- | --- |
| `create_checkout_order` | cart id, address id, `cod`/`razorpay`, idempotency key, optional coupon code, optional `[{product_id, quantity}]` | line prices, tax, delivery fee, handling fee, coin redemption, coupon validity, total |
| `place_order` | store id, `[{store_product_id, qty}]`, address, payment method | the same, line by line, from locked rows |
| `merchant_set_order_status` | order id, one of four statuses, optional reason | whether the transition exists, the timestamps, the stock release |
| `request_seller_plan` | plan key, term | the price, from `subscription_terms` |
| `submit_delivery_feedback` | stars, tags, optional tip | tip bounds (₹10–₹2,000), that the order is yours and delivered |
| `submit_cod_deposit` | order ids, amount | that the amount equals the COD ledger, that the orders are yours and undeposited |

### 1.2 Why the delivery fee lives in two places

`packages/shared/src/pricing/deliveryFee.ts` is the copy the app *renders*;
`delivery_fee_for_cart()` in SQL is the copy that *charges*. Both carry a comment
pointing at the other. This is the one place duplication is correct: a single
shared module would mean the browser computing the number it later pays.

---

## 2. The hole that was open in production

`073_anon_write_grants_drift.sql` granted `INSERT, UPDATE, DELETE` on **all**
public tables to `authenticated`. The RLS policy on `orders` scopes the *row*
(`is_merchant_owner_of_store(store_id)`), never the *columns*.

Amounts were already frozen by `guard_order_amounts_immutable`
(`total_paise`, `subtotal_paise`, `tax_paise`, `discount_paise`,
`delivery_fee_paise`, `handling_fee_paise`, `wallet_discount_paise`). `status`
was not. So one request was enough:

```
PATCH /rest/v1/orders?id=eq.<a shop's own order>   {"status": "delivered"}
```

That fires `trg_settle_on_delivered` and `trg_seller_earnings`, which credit the
settlement ledger. A shop could post itself a payout for a delivery that never
happened — or a COD order nobody paid. Nothing in the app had to be compromised;
a merchant's own Supabase session was enough.

Two smaller ones of the same shape:

- **`rider_tips`** accepted a direct INSERT from any signed-in customer, with any
  amount, any rider, any order — bypassing the ₹10–₹2,000 bound and the "your
  own delivered order" check inside `submit_delivery_feedback`.
- **`return_requests`** accepted a direct INSERT, bypassing the return window,
  ownership and one-open-return rules in `request_order_return`.

`091_financial_authority_and_client_write_guards.sql` had already revoked the
`orders` UPDATE — and a later blanket grant restored it. **A revoke is a
snapshot; the rule has to be a trigger.**

---

## 3. What 138 changes

| Change | Why |
| --- | --- |
| `merchant_set_order_status(order, status, reason)` | The only way a shop moves an order. Owns the transition table, `cancelled_at`/`cancelled_by`, and calls `release_inventory()` per line on cancel. `delivered` is not in its vocabulary. |
| `before insert or update or delete` guard on `orders` | Refuses any write whose `current_user` is `authenticated`/`anon`. Inside a SECURITY DEFINER function `current_user` is the owner, so RPCs pass and browsers never do — no flag a caller could set, and no dependence on a grant that a future migration might re-issue. |
| `revoke insert, update, delete, truncate, references, trigger` on `orders` + 17 money tables | Defence in depth: RLS already blocked most of these, the grant removal means a policy mistake cannot become a write. |
| `guard_store_product_price_band` extended | Runs on INSERT too, and refuses `selling_price_paise > mrp_paise` for non-admins — "MRP ₹999, yours ₹499" is a claim about someone else's product. |

### 3.1 Why `current_user` and not `auth.uid()`

`auth.uid()` is the same inside and outside the function, so it cannot tell a
legitimate RPC call from a forged one. `current_user` is the *session* role: it
is `authenticated` for a PostgREST request and the function's owner (`postgres`)
for a SECURITY DEFINER call. That is exactly the distinction the guard needs, and
it is a property of the connection, not a claim in a header.

### 3.2 The vocabulary bug this uncovered

`orders.status` accepted `preparing`; the merchant app was sending `packing`,
which the CHECK constraint rejects — so the shop's "Packing" button had never
worked. The RPC now maps `packing → preparing` in one place
(`DB_STATUS_FOR` in `useMerchantOrders.ts`) and rejects invented statuses by name.

---

## 4. What is still open (and why it is not fraud)

- **Riders hold COD cash.** `submit_cod_deposit` forces the deposit to equal the
  ledger, but a rider can simply not deposit. That is a cash-handling control
  (admin verification, shortfall records), not a browser exploit.
- **A merchant sets its own shelf price.** That is their business decision; the
  10x band and the MRP ceiling stop the two abuses that hurt customers.
- **Stock edits are direct writes** (`inventory`, `inventory_movements`) from the
  merchant app. Stock is not money, and the order path re-checks availability
  under `FOR UPDATE` before it charges anything.
- **No commission invoice, no plan invoice.** Rows exist; the document generator
  does not (see `docs/product/seller-subscriptions.md` §14.5, §15.5).

---

## 5. How this is proven

| Check | What it runs |
| --- | --- |
| `scripts/test-sql-client-cannot-move-money.mjs` (in `npm run test:sql`) | The attack, as the real `authenticated` role: PATCH a delivery, rewrite a total, insert an order, delete an order, type a ₹2,000 tip, type a return, rewrite a line price, mint wallet coins — all refused. Then the shop's real work: accept → preparing → ready, cancel with stock returned, `delivered` refused, another shop refused, cancelled order not revivable, and a **re-granted** `UPDATE` still refused by the trigger. |
| `apps/mobile/__tests__/client-cannot-move-money.test.ts` | No client file writes `orders`; both merchant writes go through the RPC; the revokes and the guard are still in the migration; the price band still checks MRP. |

Run them with:

```
npm run test:sql          # real Postgres (PGlite), roles and all
npm run test:node         # the static half
```

If either fails, money is movable from a browser. Treat it as a security
incident, not a red test.

---

## 6. The price the customer agreed to (139)

Server-pricing (sections 1–3) answers *"can the client set the price?"* — no.
It does not answer *"is the customer charged what they were shown?"* Between
`cart-preview` and `create_checkout_order` the catalogue can move, a promo can hit
its cap, or the coin balance can change on another device, and the order is priced
from the new state. The customer saw one number and paid another.

### The rule now

```
create_checkout_quote(...)   → a priced promise, id + 15-minute life
create_checkout_order(..., p_quote_id)
                             → charges that promise
                             → or refuses with PRICE_CHANGED:<old, new, breakdown>
```

A refusal is a rollback, not a warning: no order row, no reservation, no promo
count, no coins. The customer is shown `₹249 → ₹274` and must tap Pay again, which
re-quotes at the current price. **There is no path that increases a payable amount
without that second tap**, and none at all that charges an amount the server did
not compute.

Both calls price through the same function, `compute_checkout_pricing`, so "the
quote said ₹X" and "the order charged ₹X" are the same arithmetic rather than two
implementations that agree today.

### What the client may say

`apps/mobile/src/features/checkout/quote.ts` builds the request: store, address,
payment method, coupon, wallet flag, and `{product_id, quantity}` lines. There is
no amount field to fill in, and the unit test asserts no key matching
`price|paise|amount|total|discount|gst|tax|fee|charge|subtotal` exists in it.

### Flow status and payment status are different columns

`orders.status` is fulfilment (placed → delivered), written by the merchant/rider
flows. `orders.payment_state` is derived from `payments` by
`trg_sync_order_payment_state` and cannot be written by a client or by the
checkout RPC. "Delivered but unpaid" is now expressible — which is exactly the
state that the §2 attack tried to create and then collect on.

### Known deploy skew (read before applying 139)

Production's `create_checkout_order` is **not** the version in the repo. It still
carries the pre-090 coin rule:

```sql
v_wallet_coins := LEAST(v_spendable, FLOOR(v_subtotal_paise / 100));
```

while `090_zaffcoin_funding_engine.sql` replaced it with
`zaffcoin_redemption_quote(user, subtotal, discount)` and its `min(cap, wallet,
funded, safe)` limits. 139 ships the repo version, so applying it to production
also fixes that drift — and shrinks the coin discount a customer can get at
checkout, because the funded/safe caps now apply. That is a deliberate money
change, not a refactor; it should be applied in a quiet window and announced.

Order of operations when deploying: **migration first, Edge Function second, app
last.** The RPC keeps `p_quote_id` and `p_payload_hash` defaulted, so the currently
deployed function keeps working against the new schema; the app also tolerates a
database that has not been migrated yet (`isQuoteRpcUnavailable` → check out the
way the previous release did).

---

## 7. Why there are no seller sub-orders (and what the snapshot holds)

### Single-seller by construction, not by convention

A customer cannot order from two shops at once, and this is a schema fact rather
than a UI rule:

- `carts` has `UNIQUE (user_id, store_id)` **and** a partial
  `UNIQUE (user_id) WHERE status = 'active'` (001) — one live basket, one shop.
- `create_checkout_order` prices `cart_items` joined to `store_products` filtered
  by that cart's `store_id`, and `orders.store_id` is `NOT NULL`.
- Rider assignment, `delivery_tasks`, settlements and COD deposits all key off
  `order_id` + `store_id`; a sub-order layer would have to re-key four workflows
  to gain nothing today.

So §5 of the spec ("if customers can order from multiple sellers, implement
sub-orders") does not apply yet: the precondition is false. If multi-seller carts
ever land, the migration is `orders` → parent + `order_sellers (order_id,
store_id, subtotal_paise, …)` with `order_items.store_id`, and the rider flow
gains a pickup set instead of a single pickup — that is a project, not a column.
Adding `order_items.store_id` now would be a second copy of `orders.store_id`
with nothing enforcing "they agree".

### What a line records at the moment of sale

| Field | Column | Why it must be a snapshot |
| --- | --- | --- |
| Product name | `product_name_snapshot` | Renames must not rewrite history |
| Product id | `product_id` | The catalogue identity, even if the listing is deleted |
| Seller listing | `store_product_id` | The exact listing sold (price band, pack size) |
| Store | `orders.store_id` | One shop per order — see above |
| SKU | `sku_snapshot` (139) | `products.sku` is editable |
| Quantity | `qty` | — |
| Unit selling price | `unit_price_paise` | The price the customer agreed to |
| MRP | `mrp_paise` | The legal reference price at the time of sale |
| Discount | `orders.discount_paise` (+ `coupon_code`) | Applies to the order, not the line |
| GST rate | `gst_bps` | The rate charged, not today's rate |
| Taxable value | `taxable_value_paise` (140, generated) | `line_total - tax`; the invoice figure |
| Tax amount | `tax_paise` | GST-inclusive pricing, extracted |
| Line total | `line_total_paise` | GST-inclusive, what the customer paid per line |
| Delivery / handling | `orders.delivery_fee_paise` / `handling_fee_paise` | Order-level, frozen by `guard_order_amounts_immutable` (081) |
| Order total | `orders.total_paise` | Same trigger |

`orders` and `order_items` are immutable after creation (`081`), and the only
writer is `create_checkout_order` (`138` revokes client writes and guards the
trigger). That is what makes "historical prices never change" a property rather
than a promise.

### Reservation lifecycle, end to end

| Moment | What happens | Owner |
| --- | --- | --- |
| Checkout | `reserve_inventory` writes a hold with a 15-minute deadline | `create_checkout_order` |
| Payment captured | order leaves `payment_pending`; hold stays, stock still not deducted | `razorpay-webhook` |
| Delivered | `settle_delivered_order_inventory` consumes the hold: on-hand drops | delivery flow |
| Cancel / refund | `release_inventory` closes the hold **and** returns the units (141) | cancel + refund RPCs |
| Abandoned payment | cron every 15 min: `expire_stale_payment_pending_orders(30)` cancels and releases | pg_cron |
| Reservation TTL | cron every minute: `expire_inventory_reservations` closes stale holds | pg_cron |
| Any drift | `inventory_reservation_drift()` must return zero rows | daily check + test suite |

Before 141 the middle row of that table was a lie: `release_inventory` returned
the units without closing the hold, so the sweeper released them a second time.
The proof is in `scripts/test-sql-checkout-quote.mjs` ("with no hold left behind",
"the reservation ledger still agrees with inventory").

---

## 8. Payment, refund & reconciliation (142/143 + Razorpay functions)

The cart and order half of this document stops at `orders.payment_state`. The
gateway half — signature verification, capture, refunds, COD and reconciliation —
is documented in **[`RAZORPAY_PAYMENT_ENGINE.md`](./RAZORPAY_PAYMENT_ENGINE.md)**,
organised by the eight requirements of the payment task.

Three facts from that document that belong here, because they are ledger rules:

1. **Only `captured` is collected.** `payments.status` is the only source; the
   app's success screen, a screenshot and a client "success" call are not inputs
   to it. `payment_state` on `orders` is derived from it by trigger (139/142).
2. **A refund can never exceed what is left.** `payment_refundable_paise(id)` =
   captured − Σ(pending+processed refunds), enforced by
   `trg_refund_balance_guard` on `refunds`, so no caller (Edge Function, SQL,
   dashboard repair) can over-refund a payment.
3. **A partial refund is its own state.** `payments.status='partially_refunded'`
   (and the same value on `orders.payment_state`) means part of the money came
   back; the order keeps its fulfilment status. Only a full refund moves the
   order to `refunded`.
