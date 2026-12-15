/**
 * Which expiry warning a wallet should show, if any.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * Z-Coins expire: 90 days for earn/bonus credits, 180 for refunds
 * (`025_w6_wallet_rules.sql`, R3), and a nightly sweep zeroes whatever has passed.
 * Until migration 128 nothing in the app mentioned it, so the first news a customer
 * got was the disappearance. `get_z_coin_summary()` now returns
 * `expiring_7d`, `expiring_30d` and `next_expiry_at`; this module is the one place
 * that decides what those numbers mean to a person.
 *
 * ── THE RULE, AND WHY IT IS NOT IN THE SCREEN ───────────────────────────────
 * `expiring_30d` INCLUDES `expiring_7d` (it is a window, not a bucket). A screen that
 * rendered both would tell a customer about the same 40 coins twice. So: the tighter
 * window wins, and the wider one is only shown when the tighter one is empty.
 *
 * That decision is one function, so it can be tested without mounting a 985-line
 * screen — and the awkward inputs (undefined fields from an older server, junk
 * numbers, a next-expiry in the past) each have an answer that is written down here
 * rather than discovered in production.
 */

export interface ExpiryInput {
  /** Coins whose expiry falls inside the next seven days. */
  expiring7d?: number | null;
  /** Coins whose expiry falls inside the next thirty days — INCLUDES the seven. */
  expiring30d?: number | null;
  /** ISO timestamp of the soonest expiry, or null when nothing expires. */
  nextExpiryAt?: string | null;
}

export type ExpiryWindow = 'week' | 'month';

export interface ExpiryNotice {
  window: ExpiryWindow;
  coins: number;
}

/** Count a number only if it is a positive, finite integer. */
const countOf = (value: number | null | undefined): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
};

/**
 * The notice to show, or `null` when there is nothing to say.
 *
 * A missing or broken field reads as zero — an older server, or a summary fetched
 * before 128 shipped, must produce silence rather than a scary fabricated number.
 */
export function expiryNotice(input: ExpiryInput | null | undefined): ExpiryNotice | null {
  if (input === null || input === undefined) return null;
  const week = countOf(input.expiring7d);
  if (week > 0) return { window: 'week', coins: week };
  const month = countOf(input.expiring30d);
  if (month > 0) return { window: 'month', coins: month };
  return null;
}

/**
 * Whole days until the soonest expiry, for the card's own wording ("in 6 days").
 *
 * Rounded UP: four hours left is "1 day", not "0 days", because "0 days" reads as
 * already gone. A past or unparseable timestamp returns `null` — the caller then
 * falls back to the window, never to a negative number.
 */
export function daysUntilExpiry(
  nextExpiryAt: string | null | undefined,
  now: number = Date.now(),
): number | null {
  if (typeof nextExpiryAt !== 'string') return null;
  const at = Date.parse(nextExpiryAt);
  if (Number.isNaN(at)) return null;
  const remaining = at - now;
  if (remaining <= 0) return null;
  return Math.max(1, Math.ceil(remaining / 86_400_000));
}
