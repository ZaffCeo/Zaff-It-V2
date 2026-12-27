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

export function useHomeShelves(
  products: CatalogueProduct[],
  breakfastProducts: CatalogueProduct[],
  buyAgainProducts: CatalogueProduct[],
  freshRail: { items: CatalogueProduct[] },
): HomeShelvesResult {
  const recentlyViewed = useAppStore((s) => s.recentlyViewed);

  return useMemo(
    () =>
      buildHomeShelves({
        products,
        breakfastProducts,
        buyAgainProducts,
        freshRail,
        recentlyViewed,
      }),
    [products, breakfastProducts, buyAgainProducts, freshRail, recentlyViewed],
  );
}
