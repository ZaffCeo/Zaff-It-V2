/**
 * The reward currency: **Z-Coins, always**.
 *
 * ## The rule (founder, 2026-11-26)
 *
 * Every reward this platform pays — welcome offers, referral bonuses, review
 * bonuses, campaign payouts — is granted as Z-Coins. Not a rupee discount, not a
 * cashback line on the bill, not "₹30 off". Rupees are what the customer *spends*;
 * coins are what the customer *earns*.
 *
 * ## Why one module and not a number in each screen
 *
 * The conversion already exists in the database and is easy to get wrong in a
 * hundred places: `045_wave_a_followup.sql` redenominates a wallet at
 * `v_wallet_discount_paise := v_wallet_coins * 10`, i.e. **1 Z-Coin = 10 paise =
 * ₹0.10**. A screen that says "₹30" while the grant is 30 coins is a 10× error
 * worth ₹27, and nothing in TypeScript would notice: both are `number`.
 *
 * So the rate lives here, once, exported as `COIN_VALUE_PAISE`, and
 * `apps/mobile/__tests__/reward-policy.test.ts` reads that SQL file and fails if
 * the two ever disagree.
 *
 * ## Rounding, and which way
 *
 * `paiseToCoins` **rounds up**. A reward is a promise the customer has already
 * been shown; a rounding rule that can pay 299 coins for a promised "₹30" is a
 * complaint, while paying 300 for a promise worth ₹29.90 is a rounding error in
 * the customer's favour. The asymmetry is deliberate. (`coinsToPaise` is exact,
 * because spending must never invent money.)
 */

import { PAISE_PER_COIN, coinsToPaise as coinsToPaiseShared } from './money/convertCurrency.ts';

/**
 * What one Z-Coin is worth, in paise.
 *
 * Re-exported from `money/convertCurrency.ts` rather than written again: this
 * file first shipped its own `10`, and a second conversion is exactly how a 10×
 * money error survives review. There is one rate, it came from the wallet code,
 * and `v_wallet_coins * 10` in SQL is checked against it by a test.
 */
export const COIN_VALUE_PAISE = PAISE_PER_COIN as 10;

/**
 * Coins → paise. The **same implementation** the wallet uses, not a copy.
 *
 * `money/convertCurrency.ts` truncates, and that is right for both directions:
 * a balance must never be rounded up into money the customer did not earn.
 *
 * This wrapper only guards the inputs a reward screen can actually receive: a
 * missing column (`null`/`undefined`), a string from JSON, or `NaN` from a
 * broken sum would otherwise render "₹NaN" or a negative balance as rupees.
 * Fractional coin counts are floored for the same reason — 0.9 of a coin is not
 * nine paise.
 */
export function coinsToPaise(coins: number): number {
  if (typeof coins !== 'number' || !Number.isFinite(coins) || coins <= 0) return 0;
  return coinsToPaiseShared(Math.floor(coins));
}

/** The currency every reward is paid in. Written down so it can be asserted. */
export const REWARD_CURRENCY = 'zcoin' as const;

/** Smallest redemption the app will offer, in coins (₹1). */
export const MIN_REDEEM_COINS = 10 as const;

/**
 * Paise → the coins needed to cover it, rounded up.
 *
 * `Math.ceil` on a non-negative value; nonsense input becomes 0 rather than NaN,
 * because a NaN coin balance reaches the UI as "₹NaN" on a wallet screen.
 */
export function paiseToCoins(paise: number): number {
  if (!Number.isFinite(paise) || paise <= 0) return 0;
  return Math.ceil(Math.round(paise) / COIN_VALUE_PAISE);
}

/**
 * How a reward is described to the customer: coins first, rupees as the
 * translation, because the coin is the thing they will actually hold.
 */
export function describeReward(paise: number): string {
  const coins = paiseToCoins(paise);
  const rupees = (coinsToPaise(coins) / 100).toFixed(coinsToPaise(coins) % 100 === 0 ? 0 : 2);
  return `${coins} Z-Coins (₹${rupees})`;
}
