# Rewards are paid in Z-Coins

Founder's rule, 2026-11-26: **every reward this platform pays is granted as
Z-Coins.** Not a rupee discount, not a cashback line, not "₹30 off" — coins.

Rupees are what the customer *spends*. Coins are what the customer *earns*.

## The rate, and where it comes from

**1 Z-Coin = 10 paise = ₹0.10.**

That is not a design choice made here; it is what the database already does.
`045_wave_a_followup.sql` redenominates a wallet at

```sql
v_wallet_discount_paise := v_wallet_coins * 10;
```

so `packages/shared/src/reward.ts` exports `COIN_VALUE_PAISE = 10` and
`reward-policy.test.ts` **reads that SQL file** and fails if the two ever drift.
Two constants in two languages that must agree is exactly the kind of thing that
silently becomes a 10× error.

## Rounding, and which way it goes

`paiseToCoins` rounds **up**. A reward is a promise the customer has already been
shown, so a rule that pays 299 coins for a promised "₹30" is a complaint, while
300 coins for a promise worth ₹29.90 is an error in the customer's favour.
`coinsToPaise` is exact — spending must never invent money.

## How the three welcome offers read under the rule

| offer | benefit | value | paid as |
|---|---|---|---|
| WELCOME30 | ₹30 off | ₹30 | **300 Z-Coins** |
| WELCOME50 | ₹50 off | ₹50 | **500 Z-Coins** |
| WELCOME FREE | free delivery at ₹199 (fee is ₹15 there) | ₹15 | **150 Z-Coins** |

`rewardCoinsFor()` computes these from the fee table, so a fee change moves the
coin value with it instead of leaving a stale literal in a banner.

## What this changed, and what it deliberately did not

- **Changed:** WELCOME30's data no longer claims "FREE DELIVERY". At ₹299 the fee
  table already charges nothing, so the badge was crediting the customer for what
  they already had. The headline in data now reads "₹30 OFF"; the *artwork* still
  prints the old line and is listed with the founder-blocked design items
  (regenerating a banner is a design job, not a data edit).
- **Unchanged:** what each coupon is worth. This was a copy fix plus a currency
  rule, not a repricing.
- **Unchanged:** the server remains authoritative. These numbers are the ones the
  app *shows*; `promotions` and the coin ledger decide what is actually granted.

## What the rule found when it was applied backwards

Auditing the surfaces that already existed — rather than only writing new code
against the rule — turned up three defects. All three are fixed here.

1. **`InviteScreen` under-reported every reward by 10×.** It rendered
   `formatINR(coinsToPaise(coins / 10))`, applying the 10-paise rate twice: 500
   earned coins showed as ₹5 instead of ₹50. A customer looking at "Coins Earned"
   saw a tenth of what they had. Fixed to `coinsToPaise(coins)`; a source-level
   test now fails the build on any coin amount divided by the rate before a paise
   conversion, and on any `formatINR(<identifier>coins)` that skips conversion.
2. **The wallet sold "₹50 OFF" for 450 coins.** At 1 coin = 10 paise, 450 coins
   are ₹45, so the label promised ₹5 that checkout would never apply. The discount
   keeps its word and now costs 500 coins; the catalogue carries `valuePaise` and
   derives the price with `paiseToCoins`, so label and price cannot drift again.
   Perks whose value is a thing rather than money (Xerox, Good Day, VIP pass, free
   delivery) declare `valuePaise: null` and keep an explicit coin price.
3. **Two conversions existed.** `reward.ts` had shipped its own
   `coins → paise` beside `money/convertCurrency.ts`. It now re-exports the
   implementation the wallet already used, keeping only a guard for `null`/`NaN`/
   fractional input — a reward screen is fed by API JSON, and "₹NaN" on a wallet
   is a support ticket. One rate, one rounding, one function.

The lesson generalises: a currency rule is only real when the *existing* screens
obey it. New code follows a rule by default; old code has to be read.

### The fourth defect: a tap that took coins and gave nothing

The perk cards were a vending machine that was not connected to the till.
Tapping one called `redeem()`, which in demo builds subtracted the coins from the
local balance, wrote a passbook row and said the perk would "apply automatically
at checkout". Nothing carried it there: the **only** way coins leave a balance is
`p_use_wallet` on order creation (`025_w6_wallet_rules.sql`), which spends up to a
tenth of the product subtotal. So the coins vanished and the perk never arrived.

Two of the six perks also promised what the server structurally cannot do:
`FREE Delivery` (fees are never wallet-paid — R5) and `Free Good Day` (a free
item is a store fulfilment, not a balance debit). `VIP Fast Pass` needs a rider
priority queue that does not exist, and the Xerox perk needs a store-side voucher.

### The fifth and sixth defects: two sentences the ledger contradicts

The FAQ and the tier list made claims no migration implements.

- *"Earned coins stay valid for 12 months, and 18 months for Gold members."*
  `025_w6_wallet_rules.sql` R3 expires earn **and** bonus credits after **90
  days, for every member**, with no tier extension anywhere in the schema. A
  customer reading that FAQ would plan around a year and lose the coins in three
  months. Copy now says 90 days, with the 180-day refund expiry stated separately
  because it is a genuinely different rule.
- *"2000+ coins = Kohinoor tier: free delivery hamesha, priority runner, 24/7
  concierge hotline."* There is no tier branch in the fee calculation, no rider
  priority queue and no concierge surface. The tiers are now described as what
  they are today — badges — and the FAQ says plainly that tier perks are not
  live yet instead of listing three that will never arrive.

Both were caught by reading the SQL next to the copy, not by running the app: the
screens render perfectly, and the wrong number is the one the customer trusts.

Decision on the vending machine, taken without asking because none of it changes
what a customer is owed: **the wallet is a rate card, not a vending machine.** Each perk now says
whether checkout can honour it (`redeemableAtCheckout`); the two rupee discounts
do, the other four are labelled `SOON` and tapping one explains why instead of
spending coins. `redemptionMessage()` is the single place that copy lives, and it
never mutates a balance. A tap cannot lose money any more — that is the invariant
worth having, independent of when the remaining four ship.

## Still to wire, in order

1. **Wallet catalogue labels** read "₹10 OFF" with the coin price on the card's
   badge, which is already the right order on screen (coins are the price, rupees
   are the promise). No wording change is needed there after the repricing; the
   remaining work is i18n (11 strings) so the section reads in Hindi/Hinglish too.
2. **Referral** headlines stay rupee-framed ("Gift ₹50, Get ₹50") because the
   benefit *is* a ₹50 reward, and the earned figure is coin-labelled beside them.
   The 10× defect above was in that figure, not in the framing. i18n outstanding:
   9 strings.
3. **Campaign composer** (`features/zaffcoin`) already speaks in `rewardCoins` —
   the admin side is ahead of the customer side here.
4. **Bill savings chip** is *not* a reward and stays a rupee figure. Savings is a
   fact about the cart; a reward is something granted.

## Enforced by

- `apps/mobile/__tests__/reward-policy.test.ts` — the rate, the rounding
  direction, the round trip, and the SQL parity check.
- `apps/mobile/__tests__/welcome-offer-data.test.ts` — every welcome offer is
  worth a whole number of coins, and the amount matches the benefit.
- `apps/mobile/__tests__/wallet-perk-values.test.ts` — a perk's rupee label is
  exactly what its coins buy, goods declare no rupee promise, and affordability is
  inclusive at the boundary.
- `apps/mobile/__tests__/cart-promo.test.ts` — the promo sentence quotes the
  discount the bill applies and the minimum that is enforced.
