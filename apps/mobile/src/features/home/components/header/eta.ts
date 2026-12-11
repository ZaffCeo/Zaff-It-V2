/**
 * "25-30 MIN" — derived from the catalogue, never typed.
 *
 * ## Why this is a function with a test
 *
 * The header has printed the literal string `25-30 MIN` since the first build. It
 * happened to be true for MKN-CENTRAL's grocery catalogue, which is why nobody
 * noticed; it would have stayed "25-30 MIN" through a strike, a monsoon, or a
 * service area sixty kilometres wide. The numbers exist on every product
 * (`eta_min_minutes` / `eta_max_minutes`) and they come from the store, so the
 * honest version of that badge is the range over what is actually on sale right now.
 *
 * ## The rules
 *
 *   - Only **available** rows count. An out-of-stock item's ETA is not a promise
 *     anybody can keep.
 *   - The range is the *widest* honest window: the fastest row sets the floor, the
 *     slowest sets the ceiling, because a customer's basket can contain both.
 *   - Nothing usable → `null`, and the badge is not drawn. An empty badge space is
 *     better than a number we cannot stand behind.
 */

/** The two fields this needs from a product — kept structural so tests stay small. */
export interface EtaBearingProduct {
  eta_min_minutes?: number | null;
  eta_max_minutes?: number | null;
  available_to_sell?: number | null;
}

export interface DeliveryEta {
  minMinutes: number;
  maxMinutes: number;
}

export function deriveDeliveryEta(products: readonly EtaBearingProduct[]): DeliveryEta | null {
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  let seen = false;

  for (const product of products) {
    if (product.available_to_sell !== undefined && (product.available_to_sell ?? 0) <= 0) {
      continue;
    }
    const low = product.eta_min_minutes;
    const high = product.eta_max_minutes;
    if (typeof low !== 'number' || typeof high !== 'number') continue;
    if (!Number.isFinite(low) || !Number.isFinite(high)) continue;
    if (low <= 0 || high < low) continue;

    min = Math.min(min, low);
    max = Math.max(max, high);
    seen = true;
  }

  return seen ? { minMinutes: min, maxMinutes: max } : null;
}

/**
 * The badge's text: "25-30 MIN".
 *
 * A single-minute range ("30-30 MIN") collapses to "30 MIN" — printing a range of
 * one number is how a UI looks generated rather than written.
 */
export function formatEtaLabel(eta: DeliveryEta | null, unit: string): string | null {
  if (!eta) return null;
  const range =
    eta.minMinutes === eta.maxMinutes ? `${eta.maxMinutes}` : `${eta.minMinutes}-${eta.maxMinutes}`;
  return `${range} ${unit}`;
}
