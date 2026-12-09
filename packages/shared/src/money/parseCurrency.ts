/**
 * Parsing rupee input into integer paise.
 *
 * One reader: what a merchant types. `MerchantStoreScreen` had this inline:
 *
 *     const minRs = Number(editForm.minOrder.trim());
 *     if (!Number.isInteger(minRs) || minRs < 0 || minRs > 5000) { error }
 *     minOrderPaise = minRs * 100;
 *
 * `Number('12.5')` is a float, `Number('12abc')` is NaN, and `Number('')` is 0 —
 * so '12' silently became ₹12 while the field said '12.50', and an empty field
 * could pass the `>= 0` check as a zero minimum order. The guard stopped most of
 * it, but the *reason* it had to was that the conversion and the validation were
 * two different expressions.
 *
 * This module makes "is this a price" and "what is it in paise" one question, and
 * refuses anything ambiguous — a wrong price is worse than a rejected one.
 */

/**
 * Parse a rupee amount typed by a person: `'1,234.50'` → `123450`.
 *
 * Accepts an optional ₹, Indian or western digit grouping, and at most two
 * decimals. Returns `null` for anything else, including:
 *
 *   ''        empty            → null   (not ₹0 — an empty field is not a price)
 *   '-5'      negative         → null   (callers reject, they never negate)
 *   '12abc'   trailing junk    → null   (not ₹12)
 *   '1.234'   three decimals   → null   (paise are the smallest unit)
 *   '1e5'     exponent         → null   (a display format, not an input)
 *   '1.2K'    shorthand        → null   (accepting it invites the rounding bug back)
 *   'Infinity'/'NaN'           → null
 */
export function parseRupeesToPaise(input: string): number | null {
  if (typeof input !== 'string') return null;
  const cleaned = input.replace(/[₹,\s]/g, '');
  /* Plain digits, optional one-or-two-decimal fraction. Nothing else. */
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [whole, fraction = ''] = cleaned.split('.');
  /* Count digits before Number() so 20 digits of rupees cannot reach a float. */
  if (whole.length > 12) return null;

  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

/**
 * Parse a whole-rupee amount, e.g. a minimum-order field that the schema stores
 * in rupees-as-integer? It does not — every amount is paise — so this exists only
 * for the inverse direction: render a paise value back into an editable field.
 *
 * `paiseToRupeeInput(19900)` → `'199'`; `paiseToRupeeInput(19950)` → `'199.50'`.
 * Round-tripping through `parseRupeesToPaise` returns the original paise exactly,
 * which is what makes editing safe: a store whose minimum order is ₹1,234.50 no
 * longer becomes ₹1,235 just because it was opened in the edit sheet.
 */
export function paiseToRupeeInput(paise: number): string {
  if (!Number.isFinite(paise)) return '';
  const truncated = Math.trunc(paise);
  const abs = Math.abs(truncated);
  const whole = Math.floor(abs / 100);
  const remainder = abs % 100;
  const sign = truncated < 0 ? '-' : '';
  return remainder === 0
    ? `${sign}${whole}`
    : `${sign}${whole}.${String(remainder).padStart(2, '0')}`;
}
