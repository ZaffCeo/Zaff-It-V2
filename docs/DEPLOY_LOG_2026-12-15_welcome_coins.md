# Deploy log — 2026-12-15 · welcome offers paid in ZAFF coins

Production `mglypwlmwzktxnvlomke`. Five migrations applied the same day: **151**,
**152**, **153**, **154**, **155**. 153 corrects 151's reading; 154 gives WELCOMEFREE its
real meaning (free delivery, not coins). No money moved, no edge
function redeployed, no existing table rewritten.

## The rule, in the founder's words

> "Offer wahi purane rahenge — WELCOME30 / WELCOME50 / WELCOMEFREE — lekin bill
> amount pe minus nahi hoga. 30 / 50 rupees wallet mein milege as Zcoin, jo wo agli
> shopping mein use kar sakta hai. Rule wahi rahega ki coin use karega to maximum
> 10% of the cart size ka. Instant discount nahi denge."

So, precisely:

* **The three offers stay.** Same codes, same ₹30 / ₹50 / free-delivery values.
* **The benefit is coins, not a bill discount.** The customer pays the full price;
  the value is credited to the wallet as ZAFF coins, spendable on the next order.
* **Once per lifetime, first order only.** Unchanged, enforced by the table.
* **Spending coins is capped at 10% of the cart.** That cap already existed in 025
  (`LEAST(spendable, subtotal_paise / 100)` in `create_checkout_order`) and is
  untouched. It is a *spending* rule, never an *earning* rate.

## 151 read it wrong, 153 puts it right

151 took "10% of cart" as the earning rate and invented a `WELCOME10` code paying
10% of the cart in coins. That was a different offer. 153:

* deactivates `WELCOME10` (history kept) and removes its carrier row if no order
  ever used it;
* re-activates the three original codes as coin benefits;
* adds `coin_reward` (`flat` | `delivery_fee` | `percent_of_cart`) and
  `coin_flat_paise`, so a code's value is data:
  * `WELCOME30` → flat ₹30 → **300 coins** after delivery
  * `WELCOME50` → flat ₹50 → **500 coins** after delivery
  * `WELCOMEFREE` → superseded by 154: it waives the fee on the bill
* keeps every guard 151 built: first order only, once in a lifetime, paid at
  delivery, claim-once, clamp at the ₹10,000 wallet cap, and a delivery never
  fails because a coin award did.

## 154 — WELCOMEFREE means free delivery

> "WELCOMEFREE wale offer pe free delivery for first user."

So the third offer is not a coin credit. The delivery fee is waived **on the
bill**, first order only, once in a lifetime. WELCOME30 / WELCOME50 still pay in
coins after delivery; this one is paid at checkout.

The waiver lives inside `compute_checkout_pricing` (139) — the single pricing body
that both the quote the customer sees and the order that is written go through.
Anywhere else (an `orders` trigger, the edge function) would let the displayed
price and the charged price disagree. The fee is zeroed before the total is
computed, and the payload now reports `delivery_fee_waived_paise`.

Eligibility is the same function the order trigger uses (`welcome_offer_eligible`,
067): campaign active, no earlier order, nothing redeemed before. An ineligible
customer is refused **at quote time** with `WELCOME_NOT_FIRST_ORDER`, not after
paying.

How it was deployed matters: rather than retyping 11 059 characters of money math
(that is exactly how `razorpay-webhook` v29 got corrupted), the migration rewrote
the deployed function **in place** — `pg_get_functiondef` → three anchored
`replace()` calls → `EXECUTE` — and aborts without changing anything if the
anchors are not found exactly once. Production result: 11 059 → 12 207 chars,
waiver present, `free_delivery` check present.

Also in 154: `benefit_kind` gains `'free_delivery'`; 152's guard now covers these
codes too (their `promotions` row must stay `('coins', 0)`, so the fee can never
be discounted twice); `validate_coupon` reports `free_delivery: true`; and
`award_welcome_coins` answers `free_delivery_no_coins` — already paid, on the bill.

Production probe:

```
codes   WELCOME10:coins/active=false | WELCOME30:coins/active=true
        | WELCOME50:coins/active=true | WELCOMEFREE:free_delivery/active=true
fresh customer  {"valid":true,"free_delivery":true,"discount_paise":0,
                 "paid_on":"this_order","first_order_only":true,"once_per_customer":true}
repeat customer {"valid":false,"reason":"not_first_order"}
carrier         coins/0
```

## 155 — the ₹199 floor, enforced where the order is written

> "Chuki teeno offers 199 se upar hai to free delivery bhi milegi."

The three welcome codes were created with `min_order_paise = 0`, so a ₹49 cart
could claim ₹50 back in coins — the offer could pay more than the customer spent.
155 sets the floor to ₹199 on all three and enforces it in
`enforce_welcome_campaign` as well as in pricing, so an order written outside the
checkout path cannot take an offer it was never eligible for (`WELCOME_MIN_ORDER`).

**Free delivery is already on for everyone right now, and not because of this
offer.** Both production zones run `launch_free_delivery = true`, and their
thresholds are ₹199 / ₹249 — so delivery is free on every order during the launch
window. WELCOMEFREE therefore does nothing today; it starts mattering the day the
launch flag is switched off, and 154 already wires it to waive the fee on an
eligible first order. The zone flags were **not** touched: switching off a launch
promotion is a dated marketing decision, not a schema change.

Production probe: `WELCOME30:min=19900 | WELCOME50:min=19900 | WELCOMEFREE:min=19900`,
trigger contains `WELCOME_MIN_ORDER`, three ₹0 carriers.

## 152 — the codes have to be accepted at checkout

Probing production after 151 caught a gap the unit tests could not: the offer was
enforced and priced correctly but **nobody could use it**. `validate_coupon`
reads only `coupons`, and both order paths (`create_order` 003 and the live
`create_checkout_quote` 139) read `promotions` and raise "Invalid or expired
coupon code" for anything else. `promotions` will not hold a free row — it
required `discount_value > 0` and two types — so 152 adds the type the offer
needs:

* `discount_type = 'coins'`, legal only with `discount_value = 0`. Existing pricing
  branches compute `0 × bps`, so **no pricing function changed**;
* a guard trigger keeps any coin-benefit code at `('coins', 0)` forever — the
  "discount *and* coins" double payment is refused by the table, not by a code
  review;
* `validate_coupon` gains the coin branch: valid, `discount_paise: 0`, the coin
  value, `paid_on: "delivery"`, `spend_cap: "10% of cart"`, and the caller's real
  first-order/lifetime eligibility.

## Production probe output (verbatim)

```
codes        WELCOME10:coins/percent_of_cart/-/active=false | WELCOME30:coins/flat/3000/active=true
             | WELCOME50:coins/flat/5000/active=true | WELCOMEFREE:coins/delivery_fee/-/active=true
promotions   WELCOME30:coins/0, WELCOME50:coins/0, WELCOMEFREE:coins/0,
             ZAFFFIRST:flat_paise/5000, ZAFFMAKRANA:flat_paise/2500      (untouched)
preview W30  {"code":"WELCOME30","coins":300,"value_paise":3000,"coin_reward":"flat"}
preview W50  {"code":"WELCOME50","coins":500,"value_paise":5000,"coin_reward":"flat"}
preview FREE {"code":"WELCOMEFREE","coins":290,"value_paise":2900,"coin_reward":"delivery_fee"}
preview fns  1 overload (151's misleading one-argument version dropped)

fresh customer, WELCOME50:
  {"valid":true,"coins":500,"discount_paise":0,"description":"Welcome offer — ₹50 back in ZAFF coins",
   "paid_on":"delivery","spend_cap":"10% of cart","first_order_only":true,"once_per_customer":true}

customer who has already ordered, WELCOMEFREE:
  {"valid":false,"reason":"not_first_order"}
```

## A finding that changes the coin programme

**Production has no coin funding engine.** `public.coin_campaigns`,
`public.coin_funding_lots` and `public.coin_platform_config` do not exist, and
`wallet_ledger` has no `campaign_id` / `funding_lot_id` columns. The
`wallet_credit` in production is the 025 original (1 463-byte body, no funding
reference), not the 129 version that refuses a credit no collected money covers.
So on production **coins are not linked to anyone's money at all** — the vault
described in `docs/ZAFFCOIN_FUNDING_ENGINE.md` was never applied there.

The welcome code is honest about this rather than papering over it:
`welcome_coin_readiness()` reports `funding_engine: "absent"` on production and
`"enforced"` (with the pot, the collected total, and how many bonuses it can pay)
wherever the vault exists. The test harness runs the vault, so the enforced branch
is covered by tests; production exercises the absent branch.

This is a **separate decision**: applying 090/129 would retro-link new credits to
funding lots and start refusing unfunded ones, which changes how referral, service
and campaign coins behave. It needs its own session and its own approval.

## Verification

| gate | result |
|---|---|
| `npm run test:sql` | 526 checks, 0 failed, 15 suites (`test-sql-welcome-coins` now 34) |
| `npm run test:e2e` | 30 passed, 0 failed |
| `npm run check:db` | 155 migrations · 156 tables · 174 functions (155 definer) |
| `npm run parity:sql:check` | 292 functions, 154 tables, up to date |
| prod probes | as above |

The suite proves behaviour against a real Postgres: each code pays its own value,
a second welcome order is refused, a prior-order customer gets none, a cancelled
first order pays nothing, a retried delivery pays nothing, the wallet cap clamps
(200 coins fit → 200 paid), every carrier row refuses to become a discount, and
the 10%-of-cart spending cap is still present in the checkout functions.

## Remaining app-side work

The checkout screen should show WELCOME30/50 as "₹30 / ₹50 back in ZAFF coins"
(from `validate_coupon`'s `coins` / `paid_on` / `spend_cap` fields) — never as a
rupee deduction — and WELCOMEFREE as "free delivery" applied to the fee line.
The wallet screen should say coins expire 90 days after they are credited.
`DiscountType` in `packages/shared` already includes `'coins'`.

## Still held, still deliberate

144 (GST invoice engine), 145 (seller payouts), 146 (finance ledger, **after** 145
because of the `payout_id` FK and `trg_fl_on_payout`), 148 (admin risk console,
**after** all three because it calls their functions). ~2 600 lines, one file per
session, probes between files.

**F3 is still live**: `sms_test_otp="123456=8320070695"` (valid to 2026-12-30) is an
auth bypass and cannot be cleared from this environment — only from the dashboard
(Authentication → Providers → Phone → test OTP) or
`PATCH /v1/projects/<ref>/config/auth`.
