# Delivery fees: one rule, three implementations

The founder's rule (2026-11-26), which is the product promise:

| Cart | Delivery |
| --- | --- |
| below ₹199 | ₹30 |
| ₹199 – ₹298 | ₹15 |
| ₹299 and above | free |

Three places implement a fee. They do not all agree, and the one that charges is
not the one the customer reads.

## 1. The app's rule — `packages/shared/src/pricing/deliveryFee.ts`

`DELIVERY_RULE` is the table above, and `deliveryGoal()` turns it into the meter
copy ("₹41 more and delivery is ₹15"). The cart's meter reads this, and since this
change the **offline bill** reads it too (`computeLocalCartTotalsPaise`).

Before: the offline bill priced off `zone.baseDeliveryFeePaise` (₹20) and
`zone.freeDeliveryThresholdPaise` (free at ₹199) while the meter eight pixels above
it promised ₹30 and free at ₹299. Same screen, two stories, for the several
hundred milliseconds before the server preview lands — and permanently offline.

## 2. Migration 124 — `delivery_fee_for_cart()` / `place_order()`

Implements exactly the ladder. Its header says so, and
`apps/mobile/__tests__/delivery-fee-parity.test.ts` now fails if the SQL branches
and `DELIVERY_RULE` stop matching.

**124 is not applied in production** (prod is at 123), and the customer checkout
screen does not call `place_order` — it posts to the `checkout-create-order` edge
function.

## 3. The live charging path — `create_checkout_order` (025 / 044 / 045)

Reached through `checkout-create-order`, and it prices by **distance**:

| Condition | Fee |
| --- | --- |
| Pro member, or launch month | free |
| payable products ≥ zone threshold (₹199) | free |
| no coordinates | `zone.base_delivery_fee_paise` (₹20) |
| ≤ 3 km | ₹25 |
| ≤ 6 km | ₹30 |
| 6 – 10 km | ₹50 |

`cart-preview` mirrors this exactly, so **the bill and the charge agree with each
other** and both disagree with the meter.

## What that looks like to a customer

| Cart | Distance | Meter says | Bill and charge |
| --- | --- | --- | --- |
| ₹150 | 2 km | ₹30 | ₹25 |
| ₹150 | 8 km | ₹30 | ₹50 |
| ₹250 | 2 km | ₹15 | free |
| ₹250 | 8 km | ₹15 | free |

So the meter is wrong in both directions, and the platform under-collects ₹15 on
every ₹199–₹298 cart that the founder intended to charge ₹15 for.

## What was done here, and what was not

**Done:** the client is internally consistent — one table, one bill, one meter —
and the drift is pinned by a test that reads the SQL rather than a comment.

**Not done, deliberately:** switching the checkout screen to `place_order` (124) to
get the ladder into the charging path. That function has no wallet spend, no
coupon and no Pro/launch-month branch, so switching it on today would silently
drop three money features to fix one fee. The correct sequence is:

1. Apply 124 in production (owner: founder/CI; it has never run there).
2. Port the wallet/coupon/Pro branches into `place_order`, or make
   `create_checkout_order` call `delivery_fee_for_cart()` for the fee.
3. Point `CartCheckoutScreen` at the surviving path.

Until step 2, the distance slabs are the truth and the meter is a promise the
platform does not keep. That sentence belongs in a founder decision, not a client
patch — which is why it is written down here instead of guessed at.

## Enforced by

`apps/mobile/__tests__/delivery-fee-parity.test.ts` — the ladder's boundaries on
both sides of every step, SQL/TS parity with 124, the legacy slabs recorded so a
change to them cannot pass unnoticed, the arithmetic of the divergence, and a ban
on the offline bill reading the zone fee again.
