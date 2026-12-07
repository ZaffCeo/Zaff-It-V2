/**
 * The one INR formatter.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * The app had five ways to write a rupee amount, all reachable in one order:
 *
 *   store/useAppStore      ₹1234.50     no grouping
 *   shared/ui/CoreKit      ₹1,234.50    grouping (the "correct" one)
 *   MerchantDashboard      ₹1,234.50    Intl.NumberFormat('en-IN')
 *   orders/invoiceBill     ₹1234.50     toFixed(2)
 *   WelcomeOffersSlider    ₹1,235       Math.round — paise silently dropped
 *
 * Two of them were actively wrong (the slider rounded ₹99.50 up to ₹100; the
 * tip screen promised ₹51 for a ₹50.50 tip), and the rest just looked different
 * from each other. This file is the single answer.
 *
 * ── DECISIONS THAT LOOK ARBITRARY BUT ARE NOT ───────────────────────────────
 *
 * **Grouping is manual, not `Intl`.** `Intl.NumberFormat('en-IN')` produces the
 * right string on V8 and depends on the engine's ICU build on Hermes (Android)
 * and JSC (iOS) — the same order can group differently on the three platforms
 * this app ships to. Indian grouping (12,34,567 — pairs after the last three,
 * *not* western thousands) is four lines and identical everywhere.
 *
 * **Integers only.** Money is never a float; the only arithmetic here is
 * `Math.floor`, `/100` and `%100` on integers, so ₹0.1+0.2 never appears. A
 * fractional input is truncated at the paise, not the rupee (₹12.349 → ₹12.34).
 *
 * **Sign outside the symbol.** `-₹99.50`, not `₹-99.50` — the symbol is part of
 * the number's label, the sign belongs to the whole amount.
 *
 * **Defaults are the document form.** `formatINR(19900)` → `'₹199.00'`. Every
 * place that prints money for a person to compare against a receipt gets two
 * decimals for free. Price tags ask for `{ trimZeros: true }` explicitly, so
 * "₹199" is a decision at the call site rather than a silent default.
 */
import type { FormatINROptions, Paise } from './money.types.ts';

/** Indian digit grouping: 12,34,567 — the last three digits, then pairs. */
export function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`;
}

/**
 * Format integer paise as an INR string.
 *
 *   formatINR(123450)                       → '₹1,234.50'
 *   formatINR(19900)                        → '₹199.00'
 *   formatINR(19900, { trimZeros: true })   → '₹199'
 *   formatINR(9950, { trimZeros: true })    → '₹99.50'
 *   formatINR(0)                            → '₹0.00'
 *   formatINR(-9950)                        → '-₹99.50'
 *   formatINR(123456700)                    → '₹12,34,567.00'
 *   formatINR(123450, { symbol: false })    → '1,234.50'
 *   formatINR(NaN)                          → '₹—'
 */
export function formatINR(paise: Paise, options: FormatINROptions = {}): string {
  const { trimZeros = false, fixed = false, symbol = true } = options;

  /* A non-finite amount means the value never arrived (a null RPC column
   * coerced to NaN, a divide that hit zero). Rendering '₹—' keeps the layout and
   * tells the truth; rendering '₹0.00' would invent a price. */
  if (!Number.isFinite(paise)) return symbol ? '₹—' : '—';

  const truncated = Math.trunc(paise);
  const negative = truncated < 0;
  const abs = Math.abs(truncated);
  const rupees = groupIndianDigits(String(Math.floor(abs / 100)));
  const paiseRemainder = abs % 100;

  const showPaise = fixed || paiseRemainder !== 0 || !trimZeros;
  const decimalPart = showPaise ? `.${String(paiseRemainder).padStart(2, '0')}` : '';

  return `${negative ? '-' : ''}${symbol ? '₹' : ''}${rupees}${decimalPart}`;
}

/**
 * Compact form for offer chips and badges: ₹1.2K, ₹12.3L, ₹1.2Cr.
 *
 * Returns `null` below ₹1,000 so callers fall back to `formatINR` — a chip that
 * reads '₹0.9K' is worse than one reading '₹950'. This is the *only* function
 * allowed to round a displayed amount, and it is opt-in by name.
 */
export function formatINRCompact(paise: Paise): string | null {
  if (!Number.isFinite(paise)) return null;
  const abs = Math.abs(Math.trunc(paise));
  const sign = paise < 0 ? '-' : '';
  const rupees = abs / 100;
  const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');

  if (rupees < 1000) return null;
  if (rupees < 100_000) return `${sign}₹${one(rupees / 1_000)}K`;
  if (rupees < 10_000_000) return `${sign}₹${one(rupees / 100_000)}L`;
  return `${sign}₹${one(rupees / 10_000_000)}Cr`;
}
