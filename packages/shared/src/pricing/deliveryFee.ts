/**
 * Delivery charge, in paise, decided in one place.
 *
 * ## The rule (founder, 2026-11-26)
 *
 *   cart below ₹199        → ₹30
 *   cart ₹199 to ₹298      → ₹15
 *   cart ₹299 and above    → free
 *
 * ## Why it is a table and not an if-chain
 *
 * The numbers will change. A threshold moved in a comparison is a threshold
 * moved in four places six months later; here it is one row, and the tests name
 * the boundaries on both sides of every step so an off-by-one is caught rather
 * than discovered at a doorstep in Makrana.
 *
 * ## Why paise, always
 *
 * Floating rupees accumulate error across a cart of twenty tins. Nothing in this
 * module ever holds a fractional rupee: `119_900` paise, never `1199.0`.
 *
 * ## What this does not do
 *
 * It does not decide tax. GST is a separate question with a separate answer, and
 * folding it in here would make "why is delivery ₹15" unanswerable without
 * arithmetic. `taxPaise` stays zero until a rate is agreed, and says so out loud.
 */

export const DELIVERY_RULE = [
  /* Ordered from the cheapest cart up; the first row whose threshold the cart
     reaches wins, so the list must stay ascending. */
  { minCartPaise: 0, feePaise: 3_000 }, // below ₹199
  { minCartPaise: 19_900, feePaise: 1_500 }, // ₹199 to ₹298
  { minCartPaise: 29_900, feePaise: 0 }, // ₹299 and above
] as const;

/** True when the free-delivery row is the one that applies — used by the pill. */
export function qualifiesForFreeDelivery(cartPaise: number): boolean {
  return deliveryFeePaise(cartPaise) === 0 && cartPaise > 0;
}

export function deliveryFeePaise(cartPaise: number): number {
  const cart = Math.max(0, Math.round(Number.isFinite(cartPaise) ? cartPaise : 0));
  let fee: number = DELIVERY_RULE[0].feePaise;
  for (const row of DELIVERY_RULE) {
    if (cart >= row.minCartPaise) fee = row.feePaise;
  }
  return fee;
}

/**
 * How much more is needed to reach the next cheaper delivery step.
 *
 * Returns null when the cart is already free, so callers do not render
 * "add ₹0 more" — a line that reads as a bug.
 */
export function spendToNextDeliveryStepPaise(cartPaise: number): number | null {
  const cart = Math.max(0, Math.round(Number.isFinite(cartPaise) ? cartPaise : 0));
  for (const row of DELIVERY_RULE) {
    if (cart < row.minCartPaise) return row.minCartPaise - cart;
  }
  return null;
}

export type OrderTotal = {
  readonly cartPaise: number;
  readonly deliveryPaise: number;
  readonly taxPaise: number;
  readonly totalPaise: number;
};

/**
 * The one place a payable amount is assembled.
 *
 * Tax is zero by contract for now: COD means the rider collects exactly
 * `totalPaise`, so a silently applied rate would be a cash dispute.
 */
export function orderTotal(cartPaise: number): OrderTotal {
  const cart = Math.max(0, Math.round(Number.isFinite(cartPaise) ? cartPaise : 0));
  /* An empty cart is not an order: no items, no delivery, nothing to collect. */
  if (cart === 0) {
    return { cartPaise: 0, deliveryPaise: 0, taxPaise: 0, totalPaise: 0 };
  }
  const deliveryPaise = deliveryFeePaise(cart);
  const taxPaise = 0;
  return {
    cartPaise: cart,
    deliveryPaise,
    taxPaise,
    totalPaise: cart + deliveryPaise + taxPaise,
  };
}
