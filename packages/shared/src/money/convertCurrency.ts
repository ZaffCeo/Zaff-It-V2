/**
 * Currency conversion helpers — coin ↔ paise, rupees ↔ paise.
 *
 * These are **not** business logic. Rate arithmetic (delivery fees, discounts,
 * commissions, the 10% wallet cap) stays in SQL and in the stores that own it;
 * a formatting refactor must not move rates into the client. This module only
 * owns the two fixed, product-defined ratios, so they stop being retyped:
 *
 *   ₹1 = 100 paise        (the charter, `types.ts`, every `*_paise` column)
 *   1 coin = 10 paise     (documented at 025_w6_wallet_rules.sql and confirmed by
 *                          every calc: `subtotal_paise / 100` coins = 10% of
 *                          subtotal, `wallet_discount_paise / 10` coins)
 *
 * The coin ratio was previously written as `/ 10` in five places and `* 10` in
 * two — the same constant, spelled seven ways, none of which said "coin".
 */

export const PAISE_PER_RUPEE = 100;

/** 10 coins = ₹1 — see infrastructure/database/025_w6_wallet_rules.sql. */
export const PAISE_PER_COIN = 10;

/**
 * ₹1 → 100 paise.
 *
 * Uses `Math.round`, not `Math.trunc`, and this is not a style choice:
 *
 *     19.99 * 100 === 1998.9999999999998   → trunc 1998  (₹19.98, one paisa gone)
 *      0.29 * 100 ===   28.999999999999996 → trunc   28
 *      4.35 * 100 ===  434.99999999999994  → trunc  434
 *
 * The float product is *below* the intended integer often enough to matter —
 * every one of those is a real rupee amount a merchant could type. Rounding
 * restores the intended value; the only inputs where it differs from truncation
 * are those float tails, plus genuinely fractional rupees whose fraction is not
 * a whole number of paise (19.995 → 2000), which callers should have parsed with
 * `parseRupeesToPaise` instead.
 */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * PAISE_PER_RUPEE);
}

/**
 * Integer paise → whole rupees, truncated.
 * For *display only* — and prefer `formatINR`, which never loses the paise.
 */
export function paiseToRupees(paise: number): number {
  return Math.trunc(paise / PAISE_PER_RUPEE);
}

/** ZaffCoins → paise. 10 coins = ₹1. Truncates fractional input. */
export function coinsToPaise(coins: number): number {
  return Math.trunc(coins * PAISE_PER_COIN);
}

/**
 * Paise → whole coins, truncated.
 * Matches the SQL (`FLOOR(v_subtotal_paise / 100)` for a 10% cap); it is the
 * number of coins *earned or spendable*, so rounding up would mint money.
 */
export function paiseToCoins(paise: number): number {
  return Math.floor(paise / PAISE_PER_COIN);
}
