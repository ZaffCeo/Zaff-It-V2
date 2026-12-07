/**
 * The money types — one definition each, imported everywhere else.
 *
 * `Paise` was declared in `packages/shared/src/types.ts` (a 400-line file of API
 * shapes) and the formatter lived in a different module. Two places to look for
 * "what is money here" is how the app ended up with five formatters. The type and
 * the guard now live next to the code that consumes them; `types.ts` re-exports
 * both so the 14 existing `@zaff-it/shared/types` imports keep compiling.
 */

/**
 * Integer paise. ₹1 = 100 paise; the database stores every amount this way
 * (`*_paise integer` columns, `money is strictly integer paise` in the charter).
 *
 * Deliberately **not** branded (`number & {__brand:'Paise'}`). Branding would be
 * the type-safe ideal, but it requires every producer — SQL RPC results, RLS
 * row mappers, Razorpay responses, test fixtures — to cast at the boundary, and
 * that is a cross-cutting change to calculation code. This refactor is about
 * formatting; the brand is noted as the next step, not smuggled in.
 */
export type Paise = number;

/** True for a non-negative whole number of paise. Guards real-world payloads. */
export function isValidPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * Options for `formatINR`.
 *
 * Two presets matter in this product, and they are the same function:
 *
 *   document form   formatINR(19900)                     → '₹199.00'
 *   price-tag form  formatINR(19900, { trimZeros: true }) → '₹199'
 *
 * The **default is the document form** — ₹ plus exactly two decimals — because a
 * rupee amount that is displayed anywhere a person might compare it with a
 * receipt must not drop its paise. `trimZeros` exists for price tags and chips,
 * where Indian retail convention is '₹199' and '₹99.50' side by side, and where
 * a trailing '.00' reads as a bug to every customer who sees it.
 */
export interface FormatINROptions {
  /** Omit '.00' when there are no paise. Never omits non-zero paise. */
  trimZeros?: boolean;
  /**
   * Force exactly two decimals. Takes precedence over `trimZeros`.
   * Kept because the pre-refactor helper accepted `{ fixed: true }` at seven
   * invoice/receipt/payout call sites; accepting it means a call site that was
   * not migrated still renders the right thing instead of silently dropping
   * its decimals.
   */
  fixed?: boolean;
  /** Prefix with '₹'. Default true. False is for inputs that print the symbol themselves. */
  symbol?: boolean;
}
