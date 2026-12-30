/**
 * The home shelves that sit above the feed: Under ₹99, Daily Essentials and
 * Recently viewed — plus the ids they show, so the feed below never repeats a
 * product the customer just scrolled past in a shelf.
 *
 * The dedupe rule lives in the pure `buildHomeShelves` module (pinned by
 * `home-shelves.test.ts`); this hook only feeds it the persisted view history
 * and memoises the answer.
 */
import { useMemo } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { useAppStore } from '@/store/useAppStore';
import { buildHomeShelves, type HomeShelvesResult } from '../homeShelves';
import { useRecommendedProducts } from './useRecommendedProducts';

export type HomeShelvesWithRecommended = HomeShelvesResult & {
  /** "Aapke liye" — server recommendations, empty for guests or on failure. */
  recommendedProducts: CatalogueProduct[];
};

export function useHomeShelves(
  products: CatalogueProduct[],
  breakfastProducts: CatalogueProduct[],
  buyAgainProducts: CatalogueProduct[],
  freshRail: { items: CatalogueProduct[] },
  stores: readonly { id: string }[],
): HomeShelvesWithRecommended {
  const recentlyViewed = useAppStore((s) => s.recentlyViewed);
  const userId = useAppStore((s) => s.userId);
  const recommendedProducts = useRecommendedProducts({
    products,
    stores,
    userId,
    breakfastProducts,
    buyAgainProducts,
    freshRailItems: freshRail.items,
  });

  const shelves = useMemo(
    () =>
      buildHomeShelves({
        products,
        breakfastProducts,
        buyAgainProducts,
        freshRail,
        recommendedProducts,
        recentlyViewed,
      }),
    [products, breakfastProducts, buyAgainProducts, freshRail, recommendedProducts, recentlyViewed],
  );
  return { ...shelves, recommendedProducts };
}
