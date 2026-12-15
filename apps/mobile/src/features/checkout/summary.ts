/**
 * What the checkout screen shows above the Pay button.
 *
 * Pure, and separate from the screen, because every number here is one a customer
 * reads immediately before handing over cash. Three rules it enforces:
 *
 *   1. **One source for the total.** `orderTotal` from `shared/pricing`, the same
 *      function the SQL mirrors. A screen that adds its own numbers is a screen
 *      that will one day disagree with the database.
 *   2. **No invented urgency.** `expiresAt` is passed through, never synthesised;
 *      the hold's real 15 minutes come from the reservation, not from a timer the
 *      UI made up.
 *   3. **Free delivery is a fact, not a nudge.** The hint is only produced when a
 *      cheaper step actually exists.
 */

import {
  orderTotal,
  qualifiesForFreeDelivery,
  spendToNextDeliveryStepPaise,
  type OrderTotal,
} from '@zaff-it/shared/pricing/deliveryFee';

export type SummaryLine = {
  readonly storeProductId: string;
  readonly name: string;
  readonly qty: number;
  readonly unitPricePaise: number;
  /** Already resolved by the catalogue; the summary never guesses availability. */
  readonly available: boolean;
};

export type CheckoutSummary = {
  readonly lines: readonly SummaryLine[];
  readonly blockedLineIds: readonly string[];
  /** True when at least one line cannot be sold, so Pay must be disabled. */
  readonly blocked: boolean;
  readonly itemCount: number;
  readonly totals: OrderTotal;
  readonly freeDelivery: boolean;
  /** Paise still needed for the next cheaper step, or null when already free. */
  readonly spendForCheaperDeliveryPaise: number | null;
};

export function buildCheckoutSummary(lines: readonly SummaryLine[]): CheckoutSummary {
  const usable = lines.filter((line) => line.qty > 0);
  const blockedLineIds = usable
    .filter((line) => !line.available)
    .map((line) => line.storeProductId);

  const cartPaise = usable
    .filter((line) => line.available)
    .reduce((sum, line) => sum + line.unitPricePaise * line.qty, 0);

  return {
    lines: usable,
    blockedLineIds,
    blocked: blockedLineIds.length > 0,
    itemCount: usable.reduce((sum, line) => sum + line.qty, 0),
    totals: orderTotal(cartPaise),
    freeDelivery: qualifiesForFreeDelivery(cartPaise),
    spendForCheaperDeliveryPaise: spendToNextDeliveryStepPaise(cartPaise),
  };
}
