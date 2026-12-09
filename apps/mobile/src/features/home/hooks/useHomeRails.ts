/**
 * The two rails above the hero banner, and the refresh that moves them.
 *
 * `CustomerHomeScreen` is a view: it reads the store, plans the feed and hands
 * props down. The logic that decides *which* products appear in Buy Again and
 * whether the morning rail is allowed to exist is not view logic, and it was
 * pushing the screen past its line budget — so it lives here, tested through the
 * pure functions in `buyAgain.ts` and `morningEssentials.ts` and reduced here to
 * the two memos and one counter the screen actually consumes.
 *
 * ## Why the refresh key is a number that only goes up
 *
 * Buy Again rotates by `refreshKey % listLength`, so all the hook needs is a
 * monotonically increasing integer. A timestamp would work too but would rotate
 * unpredictably when two refreshes land in the same second; a counter moves the
 * window exactly one place per pull, which is what the brief asked for and what a
 * customer can actually perceive.
 *
 * ## Why `morningProducts` is `null` rather than `[]`
 *
 * `[]` means "the window is open and nothing matched"; `null` means "it is not
 * morning". The header renders nothing for `null` and nothing for `[]`, but only
 * `null` is the honest statement about the clock, and keeping the distinction here
 * stops the view from having to test the hour itself.
 */
import { useCallback, useMemo, useState } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { buildMorningRail, istDayKey } from '../morningEssentials';
import { nextBuyAgainIds } from '../buyAgain';
import { useMorningWindow } from './useMorningWindow';

export interface HomeRailsResult {
  /** Buy Again — recency-ranked, rotated by `refreshKey`. Empty means no history. */
  buyAgainProducts: CatalogueProduct[];
  /** Morning Essentials, or `null` when the 06:00–11:00 IST window is closed. */
  morningProducts: CatalogueProduct[] | null;
  /** Only read to hand the rotation its offset; not needed by the view. */
  refreshKey: number;
  /** Call after a successful pull-to-refresh to move the Buy Again window. */
  bumpRefreshKey: () => void;
}

export function useHomeRails(input: {
  products: CatalogueProduct[];
  regularProductIds: string[];
}): HomeRailsResult {
  const { products, regularProductIds } = input;
  const [refreshKey, setRefreshKey] = useState(0);

  /*
   * Rotation happens over ids, then each id resolves against today's live
   * catalogue. A delisted item simply drops out — no placeholder, no cached price.
   * That is the same rule the Fresh and Usuals rails follow, and it is why a price
   * here can never disagree with the product page.
   */
  const buyAgainProducts = useMemo<CatalogueProduct[]>(() => {
    if (regularProductIds.length === 0) return [];
    const byId = new Map(products.map((p) => [p.product_id, p]));
    return nextBuyAgainIds(regularProductIds, refreshKey)
      .map((productId) => byId.get(productId))
      .filter((p): p is CatalogueProduct => p !== undefined && p.available_to_sell > 0);
  }, [regularProductIds, products, refreshKey]);

  /*
   * The window is decided by `useMorningWindow`, which re-checks on a timer so the
   * rail disappears at 11:00 while the customer is still looking at the screen,
   * rather than lingering until the next cold start.
   */
  const isMorning = useMorningWindow();
  const morningProducts = useMemo<CatalogueProduct[] | null>(() => {
    if (!isMorning) return null;
    return buildMorningRail(products, istDayKey());
  }, [isMorning, products]);

  const bumpRefreshKey = useCallback(() => setRefreshKey((k) => k + 1), []);

  return { buyAgainProducts, morningProducts, refreshKey, bumpRefreshKey };
}
