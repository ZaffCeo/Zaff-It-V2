# Deploy log — 2026-12-15 · 151, the welcome offer in ZAFF coins

Production `mglypwlmwzktxnvlomke`. One migration applied, after the repo's SQL
suite was green. No money moved, no edge function redeployed, no existing table
rewritten — 151 adds columns, one code row, four functions and one trigger.

## What the rule became

The founder's rule, applied literally: **the welcome benefit is not a discount.
It is 10% of the cart, credited as ZAFF coins, on the customer's first order, once
in his life.** The three seeded discount codes (`WELCOME30`, `WELCOME50`,
`WELCOMEFREE`) therefore step aside — deactivated, not deleted, so the redemption
history stays readable.

`WELCOME10` is deliberately **absent from `coupons` and from `promotions`**. The
live pricing path reads those two tables, so this code prices at ₹0 off — the
customer pays the real price and earns the 10% back. If it ever appeared in
`coupons`, 147's guard would start treating it as a discount and the customer
would get both.

## The pricing, in the units the ledger uses

One coin = 10 paise (the wallet cap is ₹10,000 = 100,000 coins). So:

| cart | 10% | coins |
|---|---|---|
| ₹199 | ₹19.90 | 199 |
| ₹500 | ₹50.00 | 500 |
| ₹1,000 | ₹100.00 | 1,000 |

Floored, never rounded up, and clamped at the wallet cap instead of failing — a
customer holding ₹9,999 of coins receives the 100 coins that still fit.

## Paid at delivery, not at checkout

A cancelled first order must not pay a welcome bonus, so the credit fires on the
`status → delivered` transition. It is idempotent: the claim is
`UPDATE … WHERE coins_awarded = 0`, so a retried delivery webhook or a repair call
pays once. If the credit itself errors, the claim is released and the order still
delivers — a coin award must never strand a customer's delivery.

## What was reused rather than rebuilt

067 already gave the campaign, the code list, the redemption ledger with a partial
unique index on `(campaign, customer)`, and `welcome_offer_eligible()`. 068 already
gave `enforce_welcome_campaign()`, which refuses a welcome code that is not on the
first order and refuses a second welcome redemption for life. That is the "once in
a lifetime, first order only" rule, already enforced at the table — 151 extends it
with the two flags 068 never read, so a **deactivated** code is now refused by the
database rather than merely hidden by the app.

## Probe output (production, verbatim)

```
codes        WELCOME10:kind=coins:bps=1000:active=true | WELCOME30:kind=discount:active=false
             | WELCOME50:kind=discount:active=false | WELCOMEFREE:kind=discount:active=false
offer        {"code":"WELCOME10","percent":10.0,"coin_bps":1000,"is_active":true,
              "campaign_id":"WELCOME_FIRST_ORDER","coin_cap_paise":null}
preview(50000) {"code":"WELCOME10","coins":500,"percent":10.0,"available":true,
              "expiry_days":90,"value_paise":5000}
preview(19900) {"code":"WELCOME10","coins":199,"percent":10.0,"available":true,
              "expiry_days":90,"value_paise":1990}
readiness    {"ready":true,"funding_engine":"absent","reason":"unfunded_wallet_credit",
              "note":"This database runs the 025 wallet_credit …"}
trigger      trg_welcome_coins_on_delivery present (1)
new columns  promo_redemptions.coins_awarded, coins_awarded_at (2)
anon can call award_welcome_coins → false
```

## 152 — the code was valid but unusable, so it was made usable

Probing production after 151 caught the gap the repo tests could not: the offer
was enforced and priced correctly, but **no customer could use it**.
`validate_coupon('WELCOME10', 50000)` returned `{"valid": false, "reason":
"invalid_or_expired"}`, because the app-side preview reads only `coupons`, and
both order paths (`create_order` in 003 and the live `create_checkout_quote` in
139) look the code up in `promotions` and raise "Invalid or expired coupon code"
for anything not there.

`promotions` will not hold a free row — `discount_value > 0` and the type check
allowed only `flat_paise` / `percent_bps` — so 152 adds the type the offer
needed:

* `discount_type = 'coins'`, with `discount_value = 0` as its only legal value.
  Pricing code that branches `flat_paise` / "otherwise percent" computes
  `0 × bps` — a real zero, with no pricing function touched.
* A **guard trigger** refuses to let any code whose benefit is paid in coins be
  anything but `('coins', 0)` in `promotions`. That is the double-payment hole
  closed structurally: a customer cannot get 10% off the bill *and* 10% in coins.
* `validate_coupon` gains the coin branch: valid, `discount_paise: 0`, the coin
  preview, and this customer's real eligibility.

Production probe, verbatim:

```
carrier      coins/0/active=true
guard        1 trigger
type check   CHECK (discount_type = ANY (ARRAY['flat_paise','percent_bps','coins']))
fresh customer      {"valid":true,"coins":500,"discount_paise":0,"coin_bps":1000,
                     "paid_on":"delivery","first_order_only":true,"once_per_customer":true}
customer w/ orders  {"valid":false,"reason":"not_first_order"}
ZAFFFIRST           {"valid":true,"discount_type":"flat","discount_paise":5000}   (unchanged)
```

Remaining app-side work: the checkout screen should render `discount_type:
"coins"` as "10% back in ZAFF coins" rather than as a rupee discount, and the
shared `DiscountType` union now includes `'coins'` so TypeScript cannot drift.

## A finding that changes the coin programme

**Production has no coin funding engine.** `public.coin_campaigns`,
`public.coin_funding_lots` and `public.coin_platform_config` do not exist, and
`wallet_ledger` has no `campaign_id` / `funding_lot_id` columns. The
`wallet_credit` in production is the 025 original (1 463-byte body, no funding
reference), not the 129 version that refuses a credit no collected money covers.
So on production **coins are not linked to anyone's money at all** — the vault
described in `docs/ZAFFCOIN_FUNDING_ENGINE.md` was never applied there.

151 is written to be honest about this rather than to paper over it:
`welcome_coin_readiness()` reports `funding_engine: "absent"` on production and
`"enforced"` (with the pot, the collected total, and how many bonuses it can pay)
wherever the vault does exist. The test harness runs the vault, so the enforced
branch is covered by tests; production exercises the absent branch.

This is a **separate decision**, not a bug to fix in passing: applying 090/129 to
production would retro-link new credits to funding lots and start refusing
unfunded ones, which changes how referral, service and campaign coins behave. It
needs its own session and its own approval.

## Verification

| gate | result |
|---|---|
| `npm run test:sql` | 514 checks, 0 failed, 15 suites (new: `test-sql-welcome-coins`, 22 checks) |
| `npm run test:e2e` | 30 passed, 0 failed |
| `npm run check:db` | 151 migrations · 156 tables · 174 functions (155 definer) |
| `npm run parity:sql:check` | 291 functions, 154 tables, up todate |
| prod probes | as above, for 151 and 152 |

The production probe proves installation, not behaviour — behaviour is proved by
the SQL suite against a real Postgres (first order accepted, second refused,
prior-order customer refused, deactivated code refused, coins credited on
delivery, retry pays nothing, cancelled order pays nothing, cap clamps, and the
code is in neither pricing table).

## Still held, still deliberate

144 (GST invoice engine), 145 (seller payouts), 146 (finance ledger, **after**
145 because of the `payout_id` FK and `trg_fl_on_payout`), 148 (admin risk
console, **after** all three because it calls their functions). ~2 600 lines, one
file per session, probes between files.

**F3 is still live**: `sms_test_otp="123456=8320070695"` (valid to 2026-12-30) is
an auth bypass, and it cannot be cleared from this environment — only from the
dashboard (Authentication → Providers → Phone → test OTP) or
`PATCH /v1/projects/<ref>/config/auth`.
