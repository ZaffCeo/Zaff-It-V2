/**
 * The one sentence the PDP may say about a price change.
 *
 * `price_history` records every move, up or down. Only a drop is worth a line on
 * the product page: a shop that announces "₹5 more than last week" is being honest
 * and still losing the sale, and the customer can see two prices on the shelf
 * either way. What they cannot see is *when* it changed, which is the thing this
 * adds.
 *
 * Pure and time-injectable, because "since 14 Nov" is a fact that must be tested
 * without waiting for November.
 */

export interface PriceDrop {
  /** Whole rupees off, always positive. */
  dropRupees: number;
  /** `14 Nov` — the day the price changed. */
  dayLabel: string;
  /** Days since the change, for an "older than…" cutoff. */
  ageDays: number;
}

/** A change older than this is history, not news; the line stays quiet. */
export const PRICE_DROP_MAX_AGE_DAYS = 120;

/**
 * `changedAt` is the timestamp from `get_product_price_change`.
 *
 * Returns `null` for a rise, for no change at all, and for a drop that happened so
 * long ago that calling it new would be misleading.
 */
export function describePriceDrop(
  previousPaise: number | null | undefined,
  currentPaise: number | null | undefined,
  changedAt: string | null | undefined,
  now: Date = new Date(),
): PriceDrop | null {
  if (previousPaise == null || currentPaise == null || !changedAt) return null;
  const drop = Math.trunc(previousPaise) - Math.trunc(currentPaise);
  if (drop <= 0) return null;

  const when = new Date(changedAt);
  if (Number.isNaN(when.getTime())) return null;
  const ageDays = Math.floor((now.getTime() - when.getTime()) / 86_400_000);
  if (ageDays < 0 || ageDays > PRICE_DROP_MAX_AGE_DAYS) return null;

  return {
    // ₹0.40 off is not a line on a product page; whole rupees are read as money.
    dropRupees: Math.round(drop / 100),
    dayLabel: when.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    ageDays,
  };
}
