/**
 * The home shelves that sit above the feed: Under ₹99, Daily Essentials and
 * Recently viewed — plus the ids they show, so the feed below never repeats a
 * product the customer just scrolled past in a shelf.
 *
 * Every rail is an honest filter over data already in memory (railBuilders.ts)
 * or the persisted view history, and each one excludes the ids the other shelves
 * already show. The returned `railIds` is the set removed from the feed plan.
 */
import { useMemo } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { useAppStore } from '@/store/useAppStore';
import { dailyEssentials, under99 } from '../railBuilders';

export interface HomeShelvesResult {
  under99Products: CatalogueProduct[];
  essentialsProducts: CatalogueProduct[];
  recentlyViewedProducts: CatalogueProduct[];
  /** Product ids already shown in the header shelves — excluded from the feed. */
  railIds: Set<string>;
}

export function useHomeShelves(input: {
  products: CatalogueProduct[];
  breakfastProducts: CatalogueProduct[];
  buyAgainProducts: CatalogueProduct[];
  freshRail: { items: CatalogueProduct[] };
}): HomeShelvesResult {
  const { products, breakfastProducts, buyAgainProducts, freshRail } = input;

  const recentlyViewed = useAppStore((s) => s.recentlyViewed);
  const recentlyViewedProducts = useMemo<CatalogueProduct[]>(() => {
    if (recentlyViewed.length === 0) return [];
    const byId = new Map(products.map((p) => [p.product_id, p]));
    return recentlyViewed
      .map((viewed) => byId.get(viewed.productId))
      .filter((p): p is CatalogueProduct => p !== undefined && p.available_to_sell > 0)
      .slice(0, 8);
  }, [recentlyViewed, products]);

  const shallowIds = useMemo(() => {
    const shown = new Set<string>();
    for (const product of breakfastProducts) shown.add(product.product_id);
    for (const product of buyAgainProducts) shown.add(product.product_id);
    for (const product of freshRail.items) shown.add(product.product_id);
    for (const product of recentlyViewedProducts) shown.add(product.product_id);
    return shown;
  }, [breakfastProducts, buyAgainProducts, freshRail.items, recentlyViewedProducts]);

  const under99Products = useMemo(
    () => under99(products, { exclude: shallowIds }),
    [products, shallowIds],
  );
  const essentialsProducts = useMemo(
    () => dailyEssentials(products, { exclude: shallowIds }),
    [products, shallowIds],
  );

  const railIds = useMemo(() => {
    const ids = new Set<string>(shallowIds);
    for (const product of under99Products) ids.add(product.product_id);
    for (const product of essentialsProducts) ids.add(product.product_id);
    return ids;
  }, [shallowIds, under99Products, essentialsProducts]);

  return { under99Products, essentialsProducts, recentlyViewedProducts, railIds };
}
