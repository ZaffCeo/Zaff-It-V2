/**
 * Model tier routing for Zaffy — which request deserves which model.
 *
 * ── WHY THIS FILE IS SEPARATE FROM THE FUNCTION ─────────────────────────────
 * The cost of Zaffy is not "one AI call per chat"; it is "one AI call per
 * round, per user". A one-line "order kahan hai" and a four-step "add atta,
 * change the address, apply the coupon and place the order" used to cost the
 * same because every round went to the biggest model available. On the free
 * tiers we actually run on (Groq: ~1,000 requests and 200,000 tokens a day,
 * Google: single-digit RPM on the Flash tier) that is the difference between a
 * pilot that survives 10k users and one that hits 429 at hour two.
 *
 * Splitting it out means the rule is unit-tested (`apps/mobile/__tests__/
 * zaffy-routing.test.ts`) instead of being buried in a 2,000-line edge
 * function where no CI can see it.
 *
 * ── THE RULE ────────────────────────────────────────────────────────────────
 * `quality` when being wrong is expensive:
 *   - any round after a tool result exists (the answer must be grounded)
 *   - a long, multi-part ask
 *   - anything about money, orders, stock, payment or address
 * `cheap` otherwise: greetings, "kya haal hai", short browsing questions.
 */

export type ModelTier = 'cheap' | 'quality';

/**
 * Words that mean "a wrong answer costs the customer money or trust".
 *
 * Deliberately broad, in all three shipped scripts. A false positive only
 * costs one call on the bigger model; a false negative gives someone a price
 * that does not exist.
 */
const QUALITY_SIGNALS =
  /\b(order|refund|return|cancel|price|discount|coupon|stock|inventory|payment|razorpay|upi|address|deliver|kilo|kg|litre|liter|dozen|rs\.?|rupees|invoice|bill)\b|₹|बिल|ऑर्डर|रिफंड|पता|स्टॉक|कीमत|किलो|दाम|भुगतान|कूपन|छूट|रद्द/i;

/** A question longer than this is usually multi-part; it gets the bigger model. */
export const LONG_QUERY_CHARS = 180;

export function routeTier(query: string, hasToolResult: boolean): ModelTier {
  /* Mid tool loop: the next output is a grounded answer, never cheap out. */
  if (hasToolResult) return 'quality';

  const q = query.trim();
  if (q.length > LONG_QUERY_CHARS) return 'quality';
  if (QUALITY_SIGNALS.test(q)) return 'quality';
  return 'cheap';
}
