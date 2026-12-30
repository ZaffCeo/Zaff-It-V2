/**
 * Pure shelf builder behind `useHomeShelves`.
 *
 * Home's header shelves — Under ₹99, Daily Essentials and Recently viewed — are
 * filters over data already in memory. This module owns the dedupe rule:
 *
 *   - each shelf hides what the shelves above it already show: breakfast and Buy
 *     Again and Zaff Fresh ids never enter Under ₹99, Under ₹99 ids never enter
 *     Daily Essentials, and Recently viewed drops anything already on a rail;
 *   - `railIds` is every id the header shelves show, so the feed below can skip
 *     the same products and a customer never sees one card twice on one page.
 *
 * Kept free of React so `node --test` can pin the rule.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { PriceDropCard } from './priceDrops.ts';
import { dailyEssentials, under99 } from './railBuilders.ts';

/** The minimal view-history row the Recently viewed shelf reads. */
export interface ViewedProductLike {
  productId: string;
}

export interface HomeShelvesInput {
  products: readonly CatalogueProduct[];
  breakfastProducts: readonly CatalogueProduct[];
  buyAgainProducts: readonly CatalogueProduct[];
  freshRail: { items: readonly CatalogueProduct[] };
  recentlyViewed: readonly ViewedProductLike[];
  /**
   * "Aapke liye" — server recommendations, already resolved against the live
   * catalogue and already free of the ids shown above it. Optional so existing
   * callers and tests keep working; when absent it behaves as an empty rail.
   */
  recommendedProducts?: readonly CatalogueProduct[];
  /**
   * "Price drops" — RPC rows resolved against the live catalogue and already
   * free of the ids shown above it. Optional so existing callers and tests keep
   * working; when absent it behaves as an empty rail.
   */
  priceDropCards?: readonly PriceDropCard[];
}

export interface HomeShelvesResult {
  under99Products: CatalogueProduct[];
  essentialsProducts: CatalogueProduct[];
  recentlyViewedProducts: CatalogueProduct[];
  /** "Price drops" rail cards, in the order the server ranked them. */
  priceDropCards: PriceDropCard[];
  /** Product ids already shown in the header shelves — excluded from the feed. */
  railIds: Set<string>;
}

export function buildHomeShelves(input: HomeShelvesInput): HomeShelvesResult {
  const { products, breakfastProducts, buyAgainProducts, freshRail, recentlyViewed } = input;

  const byId = new Map(products.map((p) => [p.product_id, p]));
  const recentlyViewedProducts = recentlyViewed
    .map((viewed) => byId.get(viewed.productId))
    .filter((p): p is CatalogueProduct => p !== undefined && p.available_to_sell > 0)
    .slice(0, 8);

  /* Every shelf hides what the shelves above it already show. */
  const shownIds = new Set<string>();
  for (const product of breakfastProducts) shownIds.add(product.product_id);
  for (const product of buyAgainProducts) shownIds.add(product.product_id);
  for (const product of freshRail.items) shownIds.add(product.product_id);
  for (const product of input.recommendedProducts ?? []) shownIds.add(product.product_id);
  const priceDropCards = [...(input.priceDropCards ?? [])];
  for (const card of priceDropCards) shownIds.add(card.product.product_id);

  const under99Products = under99(products, { exclude: shownIds });
  for (const product of under99Products) shownIds.add(product.product_id);

  const essentialsProducts = dailyEssentials(products, { exclude: shownIds });
  for (const product of essentialsProducts) shownIds.add(product.product_id);

  const recent = recentlyViewedProducts.filter((p) => !shownIds.has(p.product_id));
  for (const product of recent) shownIds.add(product.product_id);

  return {
    under99Products,
    essentialsProducts,
    recentlyViewedProducts: recent,
    priceDropCards,
    railIds: shownIds,
  };
}

/**
 * The feed the customer scrolls after the header shelves.
 *
 * Drops every product the header shelves already show, so a product never
 * appears twice on Home. If that would leave the feed empty (a tiny catalogue
 * whose every item is in a shelf), the full list is returned instead — an empty
 * feed would look broken.
 */
export function feedAfterShelves<T extends { product_id: string }>(
  products: readonly T[],
  railIds: ReadonlySet<string>,
): T[] {
  const rest = products.filter((p) => !railIds.has(p.product_id));
  return rest.length > 0 ? rest : [...products];
}
