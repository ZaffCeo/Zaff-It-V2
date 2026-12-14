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

## Still to wire, in order

1. **Wallet catalogue** (`screens/customer/account/walletRewards.ts`) already
   prices redemptions in coins (100 coins = ₹10) — consistent, but the labels say
   "₹10 OFF" first. Under the rule the coin should be the headline and the rupee
   the translation: `describeReward()` does the formatting.
2. **Referral** (`InviteScreen`) shows a reward amount; it should show coins, from
   the same module.
3. **Campaign composer** (`features/zaffcoin`) already speaks in `rewardCoins` —
   the admin side is ahead of the customer side here.
4. **Bill savings chip** is *not* a reward and stays a rupee figure. Savings is a
   fact about the cart; a reward is something granted.

## Enforced by

- `apps/mobile/__tests__/reward-policy.test.ts` — the rate, the rounding
  direction, the round trip, and the SQL parity check.
- `apps/mobile/__tests__/welcome-offer-data.test.ts` — every welcome offer is
  worth a whole number of coins, and the amount matches the benefit.
