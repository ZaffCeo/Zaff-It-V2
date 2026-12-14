/**
 * The free-delivery meter, as a value — not a progress bar.
 *
 * ## Why this exists
 *
 * `deliveryFee.ts` already answers "what do I pay". It cannot answer the
 * question a customer actually has while shopping: **"how much more until it is
 * free?"** That question is the strongest nudge in a grocery app (every
 * reference screen in the Dribbble set has some version of it: a bar under the
 * cart total, a chip in the header, a tier list in the drawer), and it is the
 * one place where being honest about the numbers is also good business.
 *
 * ## The two rules this keeps
 *
 * 1. **One table.** The thresholds come from `DELIVERY_RULE`, never from a
 *    literal here. Moving ₹199 changes this meter for free.
 * 2. **Never lie about zero.** A free cart returns `unlocked: true` and
 *    `remainingPaise: 0`, so a caller cannot render "add ₹0 more" — a line that
 *    reads like a bug, and worse, like a trick.
 */
import { DELIVERY_RULE, deliveryFeePaise } from './deliveryFee.ts';

/** Where the cart sits on the ladder. `free` is terminal. */
export type DeliveryGoalTier = 'empty' | 'two-steps-away' | 'one-step-away' | 'free';

export type DeliveryGoal = {
  readonly cartPaise: number;
  /** What delivery costs right now. */
  readonly feePaise: number;
  readonly tier: DeliveryGoalTier;
  readonly unlocked: boolean;
  /** The next threshold that changes the fee, or null when already free. */
  readonly nextThresholdPaise: number | null;
  /** How much more to spend to reach it. 0 when free, never negative. */
  readonly remainingPaise: number;
  /** Progress toward `nextThresholdPaise`, 0..1. */
  readonly progress: number;
  /** What delivery will cost at that threshold. */
  readonly nextFeePaise: number | null;
  /** Rupees (paise) the customer saves by getting there. */
  readonly savesPaise: number;
};

const clampCart = (value: number): number =>
  Math.max(0, Math.round(Number.isFinite(value) ? value : 0));

/**
 * Measure a cart against the delivery ladder.
 *
 * `progress` is measured against the **final** threshold (the free row), not the
 * next one. That was a bug found by the monotonicity test: measuring per-tier
 * makes the bar snap from 99% back to 67% the moment the customer crosses ₹199
 * — the most confusing thing a progress bar can do. The bar now only ever
 * grows; `remainingPaise` still points at the *next* step, so the copy stays
 * actionable ("₹41 more and delivery is ₹15").
 *
 * An empty cart is not billed: `feePaise` is 0 at ₹0, matching `orderTotal`,
 * even though the fee table's first row would apply to a real cart.
 */
export function deliveryGoal(cartPaise: number): DeliveryGoal {
  const cart = clampCart(cartPaise);
  const fee = cart === 0 ? 0 : deliveryFeePaise(cart);
  const finalThreshold = DELIVERY_RULE[DELIVERY_RULE.length - 1].minCartPaise;
  const next = DELIVERY_RULE.find((row) => row.minCartPaise > cart) ?? null;
  const unlocked = cart > 0 && next === null;

  if (next === null) {
    return {
      cartPaise: cart,
      feePaise: fee,
      tier: cart === 0 ? 'empty' : 'free',
      unlocked,
      nextThresholdPaise: null,
      remainingPaise: 0,
      progress: 1,
      nextFeePaise: null,
      savesPaise: 0,
    };
  }

  const remaining = next.minCartPaise - cart;
  const stepsLeft = DELIVERY_RULE.filter((row) => row.minCartPaise > cart).length;

  return {
    cartPaise: cart,
    feePaise: fee,
    tier: cart === 0 ? 'empty' : stepsLeft === 1 ? 'one-step-away' : 'two-steps-away',
    unlocked: false,
    nextThresholdPaise: next.minCartPaise,
    remainingPaise: remaining,
    progress: finalThreshold === 0 ? 1 : Math.min(1, cart / finalThreshold),
    nextFeePaise: next.feePaise,
    savesPaise: Math.max(0, fee - next.feePaise),
  };
}
