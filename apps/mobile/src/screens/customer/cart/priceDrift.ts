/**
 * When the shelf price moved between adding to the basket and paying for it.
 *
 * ## The problem this solves
 *
 * `cart-preview` has always returned the **live** per-line price
 * (`items[].unit_price_paise`, from `store_products.selling_price_paise`) and the
 * checkout screen has always called it. But the screen only read the *totals* —
 * `subtotal_paise`, `grand_total_paise` — and the basket lines kept rendering the
 * price snapshot the customer saw when they tapped ADD (`CartItem.unitPricePaise`,
 * persisted with the cart).
 *
 * So a customer who added ₹40 tomatoes saw ₹40 on the line and ₹45 in the total,
 * with nothing explaining the ₹5. The order was always correct — the server
 * prices it — but the *screen* was two sources of truth at once, and the customer
 * had no way to tell which one to believe. On a marketplace whose whole pitch is
 * "mandi rates, no surprises", that is a trust bug, not a rounding bug.
 *
 * ## The rule
 *
 * **Show the live price, and say when it moved.** Not "hide the difference" and
 * not "block the order":
 *
 *  - The line renders `liveUnitPricePaise` — what they will actually be charged.
 *  - If it differs from the snapshot, the line says so, in rupees, with the
 *    direction. A rise and a fall are both worth saying; a silent fall teaches
 *    the customer that the total is unpredictable too.
 *  - If the server says the item is gone or out of stock, that is a *bigger*
 *    change than a price and is reported as its own thing.
 *
 * ## Why a pure function
 *
 * The comparison is rupee arithmetic on integers and the interesting cases are all
 * edge cases (item removed, quantity capped, stock gone, price identical). Those
 * are cheap to test and expensive to discover in production, so the logic lives
 * here with tests and the screen only renders the result.
 */

/** One line as the cart has it (the snapshot the customer saw). */
export interface CartLineSnapshot {
  productId: string;
  name: string;
  quantity: number;
  /** Price per unit at the moment it was added, in paise. */
  unitPricePaise: number;
}

/** One line as `cart-preview` reports it (the truth right now). */
export interface LiveCartLine {
  product_id: string;
  name: string;
  quantity: number;
  /** What the customer will actually be charged per unit, in paise. */
  unit_price_paise: number;
  mrp_paise: number;
  in_stock: boolean;
  available_to_sell: number;
  max_qty_per_order: number;
}

/** How a line changed, in a form the UI can render without arithmetic. */
export interface PriceDriftLine {
  productId: string;
  name: string;
  /** The price to render on the line. Live wins whenever we have it. */
  displayUnitPricePaise: number;
  /** Positive = the price went up. Zero = unchanged. */
  deltaPaise: number;
  /** True when the quantity the customer asked for is no longer available. */
  quantityReducedTo: number | null;
  /** True when the item vanished from the store's catalogue entirely. */
  removed: boolean;
  /** True when it is still listed but cannot be bought right now. */
  outOfStock: boolean;
}

export interface PriceDrift {
  lines: PriceDriftLine[];
  /** Sum of every positive delta — what the basket costs more than it looked. */
  totalIncreasePaise: number;
  /** Sum of every negative delta, as a positive number. */
  totalDecreasePaise: number;
  /** True when there is anything at all worth telling the customer. */
  hasChanges: boolean;
}

/**
 * Compare what the basket shows against what the server just quoted.
 *
 * Lines are matched on `product_id`. A snapshot line with no live counterpart has
 * been removed from the store's catalogue (or the store stopped selling it), which
 * is reported rather than silently dropped — a line that disappears without a word
 * is the same lie as a fabricated balance, one step quieter.
 */
export function computePriceDrift(
  snapshot: readonly CartLineSnapshot[],
  live: readonly LiveCartLine[],
): PriceDrift {
  const liveById = new Map(live.map((line) => [line.product_id, line]));
  const lines: PriceDriftLine[] = [];
  let totalIncreasePaise = 0;
  let totalDecreasePaise = 0;

  for (const item of snapshot) {
    const current = liveById.get(item.productId);

    if (!current) {
      /*
       * Gone from the catalogue. `displayUnitPricePaise` keeps the snapshot price
       * so the line still has a number to show next to its "no longer available"
       * note — showing ₹0 there would read as "it is free".
       */
      lines.push({
        productId: item.productId,
        name: item.name,
        displayUnitPricePaise: item.unitPricePaise,
        deltaPaise: 0,
        quantityReducedTo: null,
        removed: true,
        outOfStock: false,
      });
      continue;
    }

    const deltaPaise = current.unit_price_paise - item.unitPricePaise;
    if (deltaPaise > 0) totalIncreasePaise += deltaPaise * item.quantity;
    if (deltaPaise < 0) totalDecreasePaise += -deltaPaise * item.quantity;

    /*
     * Quantity can be quietly impossible now: a per-order cap, or fewer units left
     * than the basket holds. Reporting the ceiling lets the screen offer to trim
     * rather than fail at payment with a generic error.
     */
    const ceiling = Math.min(current.available_to_sell, current.max_qty_per_order);
    const quantityReducedTo =
      current.in_stock && ceiling < item.quantity ? Math.max(0, ceiling) : null;

    lines.push({
      productId: item.productId,
      name: item.name,
      // Always the live price: this is what they will be charged.
      displayUnitPricePaise: current.unit_price_paise,
      deltaPaise,
      quantityReducedTo,
      removed: false,
      outOfStock: !current.in_stock,
    });
  }

  return {
    lines,
    totalIncreasePaise,
    totalDecreasePaise,
    hasChanges: lines.some(
      (line) =>
        line.removed || line.outOfStock || line.deltaPaise !== 0 || line.quantityReducedTo !== null,
    ),
  };
}

/**
 * The one-line sentence for a line that moved, or `null` when it did not.
 *
 * Kept out of the component so the copy is testable and so the rupee formatting
 * happens once. `formatRupees` is injected because `@zaff-it/shared/money` is the
 * app's single source for that and this module must not re-implement it.
 */
export function driftNote(
  line: PriceDriftLine,
  formatRupees: (paise: number) => string,
): string | null {
  if (line.removed) return 'No longer available — remove it to continue';
  if (line.outOfStock) return 'Out of stock right now';
  if (line.quantityReducedTo !== null) {
    return line.quantityReducedTo === 0
      ? 'Sold out — remove it to continue'
      : `Only ${line.quantityReducedTo} left, so the quantity was reduced`;
  }
  if (line.deltaPaise > 0) return `Price went up by ${formatRupees(line.deltaPaise)}`;
  if (line.deltaPaise < 0) return `Price went down by ${formatRupees(-line.deltaPaise)}`;
  return null;
}
