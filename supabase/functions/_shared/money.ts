/**
 * Money formatting for edge functions — the Deno-side twin of
 * `packages/shared/src/money`.
 *
 * ── WHY A COPY EXISTS AT ALL ────────────────────────────────────────────────
 * Supabase Edge Functions are deployed per-function: `supabase functions deploy`
 * uploads a single directory (plus `_shared/`), and the runtime resolves imports
 * from the deploy root, not from the monorepo. Pointing a function at
 * `../../packages/shared/src/money/index.ts` would work locally and fail on
 * deploy — the file is not part of the uploaded bundle. `deno.json` has no
 * import map that could bridge it, and the functions do not depend on the
 * workspace at all today (verified: no `@zaff-it` import in any function).
 *
 * So this is a deliberate duplicate, and it is the *only* sanctioned one. The
 * duplication is held in place by a contract test
 * (`apps/mobile/__tests__/money-parity.test.ts`) that runs the same table of
 * amounts through both implementations and fails the build if they ever disagree
 * — a copy that cannot drift is different from the five copies this refactor
 * removed, each of which drifted silently.
 *
 * ── DIFFERENCES FROM THE SHARED MODULE ──────────────────────────────────────
 * Deliberately none in output. The shared module's defaults are reproduced
 * exactly: `inr(19900)` → '₹199.00', `inr(19900, { trimZeros: true })` → '₹199'.
 * Functions currently print two decimals inside error strings ("Refund ₹50.00
 * exceeds…"), which is the shared module's document default.
 */

const PAISE_PER_RUPEE = 100;

/** Indian grouping: 12,34,567. */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`;
}

export interface FormatINROptions {
  /** Omit '.00' when there are no paise. Non-zero paise are never omitted. */
  trimZeros?: boolean;
  /** Force two decimals. Takes precedence over `trimZeros`. */
  fixed?: boolean;
  /** Prefix with '₹'. Default true. */
  symbol?: boolean;
}

/**
 * Integer paise → INR string. Mirrors `formatINR` in the shared package.
 *
 * Accepts `unknown` because it is called on values straight out of Postgres
 * (`number | string | null`) — the old `rup()` did `Number(paise ?? 0)` inline at
 * every call site. A value that is not a finite number becomes '₹—', never '₹0',
 * so a missing column cannot masquerade as a free amount.
 */
export function inr(paise: unknown, options: FormatINROptions = {}): string {
  const { trimZeros = false, fixed = false, symbol = true } = options;
  /*
   * `Number(null)` is 0 and `Number('')` is 0 — the classic coercion trap. A
   * Postgres column that came back NULL would render as '₹0.00', i.e. a free
   * order, which is exactly the kind of display bug this module exists to stop.
   * Only actual numbers and non-blank numeric strings are accepted.
   */
  const n =
    typeof paise === 'number'
      ? paise
      : typeof paise === 'string' && paise.trim() !== ''
        ? Number(paise)
        : Number.NaN;
  if (!Number.isFinite(n)) return symbol ? '₹—' : '—';

  const truncated = Math.trunc(n);
  const negative = truncated < 0;
  const abs = Math.abs(truncated);
  const rupees = groupIndian(String(Math.floor(abs / PAISE_PER_RUPEE)));
  const remainder = abs % PAISE_PER_RUPEE;

  const showPaise = fixed || remainder !== 0 || !trimZeros;
  const decimals = showPaise ? `.${String(remainder).padStart(2, '0')}` : '';
  return `${negative ? '-' : ''}${symbol ? '₹' : ''}${rupees}${decimals}`;
}
