/**
 * Whether the basket is in a state that can actually be checked out.
 *
 * ## Why this is a pure function and not a hook
 *
 * Every rule in here is a statement about *data* — is the quantity sane, is the
 * price a real number, are all the lines from the same shop, does the basket
 * clear the shop's minimum. Those are exactly the rules that must be tested
 * exhaustively (empty basket, a zero-quantity line, a basket spanning two shops,
 * a basket ₹1 short of the minimum), and testing them through a hook means
 * mounting a store and a network listener to assert arithmetic.
 *
 * The hook that feeds it (`useCartPill`) owns the wiring; this file owns the
 * truth. The pill renders whatever this says and never recomputes it.
 *
 * ## What this deliberately does NOT claim
 *
 * It cannot know whether a product is still in stock, still sold by that shop,
 * or still at that price — those facts live in the database. A basket this
 * function calls "ready" is ready *as far as the phone can tell*; the server
 * (`cart-preview`, then `checkout-create-order`) remains the authority and can
 * still reject the order. Hence `verified: false` on every result: the caller
 * must not print "verified" off this file alone.
 */

/** The subset of a cart line this module needs. Matches `CartItem`. */
export interface CartValidityLine {
  productId: string;
  storeId: string;
  unitPricePaise: number;
  quantity: number;
  /** Set when a server preview has answered for this line. */
  availableToSell?: number;
  /** Set when a server preview has answered for this line. */
  inStock?: boolean;
}

export type CartLineProblem =
  /** Quantity is zero, negative, fractional or absurd. */
  | 'bad-quantity'
  /** Price is not a positive integer number of paise. */
  | 'bad-price'
  /** Lines point at different shops; a basket can only be placed at one. */
  | 'multi-store'
  /** A server preview said the line is out of stock or unavailable. */
  | 'unavailable'
  /** Quantity exceeds what the server says can be sold. */
  | 'over-limit';

export interface CartValidity {
  /** Lines in the basket, valid or not. */
  lines: number;
  /** Total quantity across the lines the customer could actually buy. */
  items: number;
  /** Sum of line totals for the purchasable lines, in paise. */
  subtotalPaise: number;
  /** Every problem found, de-duplicated, in discovery order. */
  problems: CartLineProblem[];
  /** True when nothing is wrong and there is at least one line. */
  checkoutReady: boolean;
  /** True when the basket is non-empty but below the shop's minimum order. */
  belowMinimum: boolean;
  /** Paise still needed to clear the minimum; 0 when it is met or unknown. */
  shortfallPaise: number;
  /**
   * True only when a server preview answered for every line. Always false
   * without one — the caller must not render "verified" otherwise.
   */
  verified: boolean;
}

const EMPTY: CartValidity = {
  lines: 0,
  items: 0,
  subtotalPaise: 0,
  problems: [],
  checkoutReady: false,
  belowMinimum: false,
  shortfallPaise: 0,
  verified: false,
};

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Derives the basket's validity.
 *
 * `minOrderPaise` is the shop's minimum (0 or undefined when unknown, which
 * makes `belowMinimum` false — an unknown minimum must never block a CTA).
 * `previewLines` is optional: when a server preview has answered, its per-line
 * stock facts are folded in and `verified` can become true.
 */
export function deriveCartValidity(
  lines: readonly CartValidityLine[],
  options: { minOrderPaise?: number } = {},
): CartValidity {
  if (lines.length === 0) return EMPTY;

  const problems: CartLineProblem[] = [];
  const addProblem = (problem: CartLineProblem): void => {
    if (!problems.includes(problem)) problems.push(problem);
  };

  const stores = new Set(lines.map((line) => line.storeId));
  if (stores.size > 1) addProblem('multi-store');

  let items = 0;
  let subtotalPaise = 0;
  let everyLineHasServerFacts = true;

  for (const line of lines) {
    const serverAnswered = typeof line.inStock === 'boolean';
    if (!serverAnswered) everyLineHasServerFacts = false;

    /* A broken line is excluded from the counts rather than priced at zero:
       a line we cannot price must not inflate the subtotal the customer sees. */
    if (!isPositiveInt(line.quantity)) {
      addProblem('bad-quantity');
      continue;
    }
    if (!isPositiveInt(line.unitPricePaise)) {
      addProblem('bad-price');
      continue;
    }
    if (serverAnswered && line.inStock === false) {
      addProblem('unavailable');
      continue;
    }
    if (
      typeof line.availableToSell === 'number' &&
      Number.isFinite(line.availableToSell) &&
      line.quantity > line.availableToSell
    ) {
      addProblem('over-limit');
      continue;
    }

    items += line.quantity;
    subtotalPaise += line.unitPricePaise * line.quantity;
  }

  const minimum = isPositiveInt(options.minOrderPaise) ? options.minOrderPaise : 0;
  const shortfallPaise = minimum > 0 ? Math.max(0, minimum - subtotalPaise) : 0;
  const belowMinimum = shortfallPaise > 0;

  return {
    lines: lines.length,
    items,
    subtotalPaise,
    problems,
    /* Ready means: something to buy, nothing wrong with it, and enough of it to
       place the order. Sitting one rupee under the shop's minimum is not a
       checkout-ready basket, and a CTA that leads to a rejection is worse than
       no CTA at all. */
    checkoutReady: items > 0 && problems.length === 0 && !belowMinimum,
    belowMinimum,
    shortfallPaise,
    verified: everyLineHasServerFacts && items > 0,
  };
}
