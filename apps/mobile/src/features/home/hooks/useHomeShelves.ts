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
import type { PriceDropCard } from '../priceDrops';
import { usePriceDrops } from './usePriceDrops';
import { useRecommendedProducts } from './useRecommendedProducts';

export type HomeShelvesWithRecommended = HomeShelvesResult & {
  /** "Aapke liye" — server recommendations, empty for guests or on failure. */
  recommendedProducts: CatalogueProduct[];
  /** "Price drops" — live recent drops, empty when there is no honest row. */
  priceDropCards: PriceDropCard[];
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

  const priceDropExcludeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const list of [
      breakfastProducts,
      buyAgainProducts,
      freshRail.items,
      recommendedProducts,
    ]) {
      for (const product of list) ids.add(product.product_id);
    }
    return ids;
  }, [breakfastProducts, buyAgainProducts, freshRail.items, recommendedProducts]);
  const priceDropCards = usePriceDrops({ products, excludeIds: priceDropExcludeIds });

  const shelves = useMemo(
    () =>
      buildHomeShelves({
        products,
        breakfastProducts,
        buyAgainProducts,
        freshRail,
        recommendedProducts,
        priceDropCards,
        recentlyViewed,
      }),
    [
      products,
      breakfastProducts,
      buyAgainProducts,
      freshRail,
      recommendedProducts,
      priceDropCards,
      recentlyViewed,
    ],
  );
  return { ...shelves, recommendedProducts, priceDropCards };
}
