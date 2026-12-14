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
