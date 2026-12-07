/**
 * `@zaff-it/shared/money` — the public surface.
 *
 * Split into format / parse / convert by concern, exported as one specifier. The
 * five-way drift this replaces came from a formatter living inside a UI kit and a
 * second copy living in the store; a single entry point with one export per name
 * is the structural answer. There is no second source of truth: every name below
 * is defined in exactly one of these files.
 *
 * `@zaff-it/shared/money` is also listed in `package.json` `exports`, and
 * `packages/shared/src/money.ts` is a compatibility shim that re-exports this
 * index — so both the new specifier and the old one resolve to the same code.
 */

/* Types */
export type { Paise, FormatINROptions } from './money.types.ts';
export { isValidPaise } from './money.types.ts';

/* Format */
export { formatINR, formatINRCompact, groupIndianDigits } from './formatCurrency.ts';

/* Parse */
export { parseRupeesToPaise, paiseToRupeeInput } from './parseCurrency.ts';

/* Convert */
export {
  PAISE_PER_RUPEE,
  PAISE_PER_COIN,
  rupeesToPaise,
  paiseToRupees,
  coinsToPaise,
  paiseToCoins,
} from './convertCurrency.ts';

/* ── Backwards-compatible aliases ──────────────────────────────────────────────
 *
 * Every one of these is a reference to the function above — not a second
 * implementation. They keep the ~45 existing `formatPaise` / `formatRupees`
 * imports working while new code reads the vocabulary in the request
 * (formatINR, parseRupeesToPaise, coinsToPaise).
 *
 * `formatPaise` is the **document form**, identical to `formatINR` — and that is
 * a contract, not an accident. `packages/shared/__tests__/shared.test.ts` has
 * asserted `formatPaise(19900) === '₹199.00'` since the package existed; the
 * first draft of this refactor made it the price-tag form and that test failed,
 * which is exactly what it is for. Changing the alias would change ~86 money
 * strings across the app — product cards, cart, invoices — as a side effect of a
 * *formatting* refactor. Display convention is a separate, visual decision.
 */
import { formatINR } from './formatCurrency.ts';
import type { FormatINROptions, Paise } from './money.types.ts';

/** Document form by default: ₹199.00, ₹99.50. Identical to `formatINR`. */
export function formatPaise(paise: Paise, options: FormatINROptions = {}): string {
  return formatINR(paise, options);
}

/** Alias of `formatPaise` — the name the UI kit has always exported. */
export const formatRupees = formatPaise;
