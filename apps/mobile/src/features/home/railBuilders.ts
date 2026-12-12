/**
 * The two named rails that can be built from data the screen already has.
 *
 * ## Why only two
 *
 * `docs/HOME_RAILS_PLAN.md` records the audit. Under ₹99 and Daily Essentials are
 * pure filters over the catalogue already in memory: no query, no pagination, no
 * bundle cost beyond these functions. New Arrivals needs `created_at`,
 * Best Sellers needs `units_sold`, Trending needs zone order counts — none of
 * those are in the payload, and a rail labelled "Best Sellers" that prints whatever
 * order the RPC returned is a lie with a label on it.
 *
 * ## The rules both rails obey
 *
 *   - **In stock only.** A rail is a promise that these can be bought; the row
 *     underneath already hides sold-out cards, and a rail that does not would be
 *     the one place in the app where a sold-out product is still advertised.
 *   - **No duplicates of the rail above.** The caller passes the ids already shown
 *     in the feed and they are excluded, so the second scroll is new discovery
 *     rather than the same six packets of milk twice.
 *   - **Deterministic.** Under ₹99 is cheapest-first; the essentials rail keeps
 *     catalogue order. Same input, same row, every render.
 */

export interface RailProduct {
  product_id: string;
  name: string;
  selling_price_paise: number;
  mrp_paise?: number;
  available_to_sell: number;
  category_name?: string | null;
}

/** ₹99, in paise. The rail's whole definition. */
export const UNDER_99_PAISE = 9900;

/**
 * What counts as a "daily essential".
 *
 * Matched case-insensitively against the category name, because the catalogue's
 * categories are merchant data: "Breakfast & Dairy", "Dairy & Breakfast" and
 * "dairy" all exist depending on which intake batch wrote them.
 */
export const ESSENTIAL_CATEGORY_HINTS = [
  'dairy',
  'breakfast',
  'atta',
  'grocery',
  'staples',
  'rice',
  'dal',
  'oil',
  'masala',
  'bakery',
  'household',
] as const;

function inStock(product: RailProduct): boolean {
  return Number(product.available_to_sell) > 0;
}

function notAlreadyShown(product: RailProduct, excluded: ReadonlySet<string>): boolean {
  return !excluded.has(product.product_id);
}

/** Cheapest in-stock products under ₹99, cheapest first. */
export function under99<T extends RailProduct>(
  products: readonly T[],
  options: { exclude?: ReadonlySet<string>; limit?: number } = {},
): T[] {
  const excluded = options.exclude ?? new Set<string>();
  return products
    .filter(
      (product) =>
        inStock(product) &&
        notAlreadyShown(product, excluded) &&
        Number(product.selling_price_paise) > 0 &&
        Number(product.selling_price_paise) < UNDER_99_PAISE,
    )
    .sort(
      (a, b) =>
        Number(a.selling_price_paise) - Number(b.selling_price_paise) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, options.limit ?? 10);
}

/** In-stock staples, in catalogue order (the shop's own ordering wins). */
export function dailyEssentials<T extends RailProduct>(
  products: readonly T[],
  options: { exclude?: ReadonlySet<string>; limit?: number } = {},
): T[] {
  const excluded = options.exclude ?? new Set<string>();
  return products
    .filter((product) => {
      if (!inStock(product) || !notAlreadyShown(product, excluded)) return false;
      const category = (product.category_name ?? '').toLowerCase();
      return ESSENTIAL_CATEGORY_HINTS.some((hint) => category.includes(hint));
    })
    .slice(0, options.limit ?? 10);
}
