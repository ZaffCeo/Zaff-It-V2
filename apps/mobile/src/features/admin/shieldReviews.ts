/**
 * Shield reviews — the queue behind "our team will review this".
 *
 * ## The promise, quoted
 *
 * `file_appeal()` (086) answers the customer with:
 *
 *     'Thanks — our team will review this and get back to you.'
 *
 * Nothing in the app read `shield_reviews` and `resolve_review()` had no caller, so
 * there was no team and no review: a customer contesting a COD pause got a warm
 * sentence and then silence, while the pause kept its own clock running. The screen
 * that lifts a restriction directly (`lift_cod_restriction`) covers the support phone
 * call; this covers the written appeal, which is the path the customer is actually
 * pointed at.
 *
 * ## Why the actions are per review type
 *
 * `resolve_review` validates the *action*, not the review type, so a client that
 * offered all six on every row would occasionally apply a cash action to a risk
 * review. Only the two restriction actions make sense for a customer contesting a COD
 * pause, so only those — plus `no_action`, which closes a ticket without changing
 * anything — are offered, and only on the review types where that is true.
 *
 * A `cash_discrepancy` or `rto_attribution` review belongs to a money or delivery
 * decision that this screen does not carry the context for. Those rows are still
 * listed (an operator should know they exist) but with no acting buttons, because a
 * button that cannot be pressed correctly is worse than a sentence saying where it
 * goes.
 */
export type ReviewAction =
  | 'restriction_lifted'
  | 'restriction_upheld'
  | 'no_action';

export type ShieldReview = {
  id: string;
  customerId: string;
  /** Display name from `profiles` when readable. */
  name: string | null;
  orderId: string | null;
  reviewType: string;
  /** 1 = most urgent. */
  priority: number;
  /** The customer's own words for an appeal; the system's sentence otherwise. */
  summary: string;
  createdAt: string;
};

export type ReviewChoice = { action: ReviewAction; kind: 'lift' | 'uphold' | 'close' };

/** Review types where a COD restriction decision is the right answer. */
const RESTRICTION_REVIEWS = new Set(['appeal', 'risk_decision']);

const nonNegativeInt = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
};

export function parseShieldReviews(
  rows: unknown,
  names: Record<string, string | null> = {},
): ShieldReview[] {
  if (!Array.isArray(rows)) return [];
  const out: ShieldReview[] = [];

  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const id = typeof r['id'] === 'string' ? r['id'] : '';
    const customerId = typeof r['subject_id'] === 'string' ? r['subject_id'] : '';
    if (id === '' || customerId === '') continue;

    const summary = typeof r['summary'] === 'string' ? r['summary'].trim() : '';
    out.push({
      id,
      customerId,
      name: names[customerId] ?? null,
      orderId: typeof r['order_id'] === 'string' ? r['order_id'] : null,
      reviewType: typeof r['review_type'] === 'string' ? r['review_type'] : 'unknown',
      /* priority 1 is the most urgent; a missing one sorts last, not first, so a bad
       * row cannot jump the queue. */
      priority: nonNegativeInt(r['priority'], 9),
      summary,
      createdAt: typeof r['created_at'] === 'string' ? r['created_at'] : '',
    });
  }

  /* Priority first, then oldest first within a priority: two equally urgent tickets
   * are settled in the order they were filed. */
  return out.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const at = Date.parse(a.createdAt);
    const bt = Date.parse(b.createdAt);
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return at - bt;
  });
}

/** Can this review be settled with a COD-restriction decision? */
export function isRestrictionReview(review: ShieldReview): boolean {
  return RESTRICTION_REVIEWS.has(review.reviewType);
}

/**
 * The buttons for one row.
 *
 * Empty means "listed, not actionable here" — the screen says so in words rather than
 * drawing a control it cannot honour.
 */
export function reviewChoices(review: ShieldReview): ReviewChoice[] {
  if (!isRestrictionReview(review)) return [];
  return [
    { action: 'restriction_lifted', kind: 'lift' },
    { action: 'restriction_upheld', kind: 'uphold' },
    { action: 'no_action', kind: 'close' },
  ];
}

/** Whole days a ticket has been open. Never negative, 0 for an unreadable date. */
export function daysOpen(createdAt: string, now: number = Date.now()): number {
  const at = Date.parse(createdAt);
  if (Number.isNaN(at)) return 0;
  return Math.max(0, Math.floor((now - at) / 86_400_000));
}

export function reviewSummary(list: ShieldReview[]): { count: number; actionable: number } {
  return {
    count: list.length,
    actionable: list.filter((r) => reviewChoices(r).length > 0).length,
  };
}
