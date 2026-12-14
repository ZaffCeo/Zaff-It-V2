/**
 * COD shortfalls — the money a rider collected short, waiting on an admin decision.
 *
 * ## The loop this closes
 *
 * `083` records one row per COD order with `expected_paise` (copied from the order,
 * never from the client) and `collected_paise` (what the rider actually took). A
 * difference is *recorded* rather than refused, deliberately: refusing is what forces
 * a rider to lie about the amount. The row then sits at `status = 'shortfall'` until
 * an admin makes a decision through `resolve_cod_shortfall()` — `waived` (written off)
 * or `recovered` (cash obtained).
 *
 * `087` made that row visible to the rider through `my_cash_position()`, and the rider
 * screen shows it. Nothing in the app called the resolver, so the decision could not
 * be made: a rider showed "short ₹200, new COD orders blocked" and no operator could
 * ever clear it. The block was permanent by construction.
 *
 * ## Why the client does no arithmetic about who owes what
 *
 * `expected_paise` and `collected_paise` are both stored; the difference is the
 * database's own generated column (`discrepancy_paise`). This module derives it only
 * for display and clamps at zero, because a row at `status = 'shortfall'` should always
 * have `collected < expected` — if one somehow does not, showing a negative "shortfall"
 * would be worse than showing nothing to settle.
 */

export type ShortfallResolution = 'waived' | 'recovered';

export type CodShortfall = {
  orderId: string;
  /** `orders.order_number`, or null when the order row is not readable. */
  orderNumber: string | null;
  riderId: string;
  /** Display name from `profiles` when readable; the screen falls back to an id. */
  riderName: string | null;
  expectedPaise: number;
  collectedPaise: number;
  /** Positive = cash missing. Never negative. */
  shortfallPaise: number;
  collectedAt: string;
  /** The rider's own words, when they gave any. */
  reason: string | null;
};

const nonNegative = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
};

/**
 * Parse the rows from `shield_cod_collections` and the order numbers fetched for
 * them. `orderNumbers` is keyed by order id; a missing key is not an error — the
 * shortfall is still real, it just cannot show a human order number.
 */
export function parseShortfalls(
  rows: unknown,
  orderNumbers: Record<string, string | null> = {},
  names: Record<string, string | null> = {},
): CodShortfall[] {
  if (!Array.isArray(rows)) return [];
  const out: CodShortfall[] = [];

  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const orderId = typeof r['order_id'] === 'string' ? r['order_id'] : '';
    const riderId = typeof r['rider_id'] === 'string' ? r['rider_id'] : '';
    /* A shortfall with no order or no rider cannot be acted on by anyone: the RPC
     * keys off the order, and "who owes" is the rider. Drop it rather than draw a
     * button that will fail. */
    if (orderId === '' || riderId === '') continue;

    const expected = nonNegative(r['expected_paise']);
    const collected = nonNegative(r['collected_paise']);

    out.push({
      orderId,
      orderNumber: orderNumbers[orderId] ?? null,
      riderId,
      riderName: names[riderId] ?? null,
      expectedPaise: expected,
      collectedPaise: collected,
      shortfallPaise: Math.max(0, expected - collected),
      collectedAt: typeof r['collected_at'] === 'string' ? r['collected_at'] : '',
      /* Trimmed, because the column is free text a rider typed on a doorstep and the
       * dialogue quotes it verbatim. */
      reason:
        typeof r['shortfall_reason'] === 'string' && r['shortfall_reason'].trim() !== ''
          ? r['shortfall_reason'].trim()
          : null,
    });
  }

  /* Oldest first: the oldest unexplained gap is the one that has been blocking a
   * rider the longest. A row with no timestamp sorts last. */
  return out.sort((a, b) => {
    const at = Date.parse(a.collectedAt);
    const bt = Date.parse(b.collectedAt);
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return at - bt;
  });
}

/** What the header says: how many decisions, and how much money. */
export function shortfallSummary(list: CodShortfall[]): { count: number; totalPaise: number } {
  let totalPaise = 0;
  for (const s of list) totalPaise += s.shortfallPaise;
  return { count: list.length, totalPaise };
}

/** The SQL check constraint's two values, and nothing else. */
export function isResolution(value: string): value is ShortfallResolution {
  return value === 'waived' || value === 'recovered';
}

/** Whole days a decision has been waiting. Used to age the row, never to decide. */
export function daysWaiting(collectedAt: string, now: number = Date.now()): number {
  const at = Date.parse(collectedAt);
  if (Number.isNaN(at)) return 0;
  return Math.max(0, Math.floor((now - at) / 86_400_000));
}
