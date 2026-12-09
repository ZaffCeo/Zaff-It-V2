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
 * ## Why the rail is no longer `null` after 11:00
 *
 * It used to vanish, and the rationale was "a Morning Essentials header at 9 PM is
 * a lie". That is still true — but the fix was wrong. The items (milk, bread,
 * curd) are needed all day, so the row now stays and its **name** follows the
 * clock: `Morning Essentials` before 11:00, `Breakfast & Dairy` after. `[]` still
 * means "genuinely nothing matched" and still renders nothing.
 *
 * The delivery-closed case is separate and comes from the caller's store state,
 * not from this hook — see `useBreakfastRail`.
 */
import { useCallback, useMemo, useState } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { buildMorningRail, istDayKey } from '../morningEssentials';
import { nextBuyAgainIds } from '../buyAgain';
import { useBreakfastRail, type BreakfastRailState } from './useBreakfastRail';

export interface HomeRailsResult {
  /** Buy Again — recency-ranked, rotated by `refreshKey`. Empty means no history. */
  buyAgainProducts: CatalogueProduct[];
  /** The breakfast rail — same items all day, only the header changes. */
  breakfastProducts: CatalogueProduct[];
  /** Which name to wear, and whether delivery is currently shut. */
  railState: BreakfastRailState;
  /** Only read to hand the rotation its offset; not needed by the view. */
  refreshKey: number;
  /** Call after a successful pull-to-refresh to move the Buy Again window. */
  bumpRefreshKey: () => void;
}

export function useHomeRails(input: {
  products: CatalogueProduct[];
  regularProductIds: string[];
  /**
   * The stores the header already shows. Only `is_open` is read.
   *
   * Delivery closure is decided **here** and not in the screen because it is a
   * judgement, not data: the zone closes at 21:00 but MKN-CENTRAL runs kwick until
   * 01:00, and a merchant can shut early with their own toggle — so the only honest
   * source is store state. A hard-coded hour would be wrong for exactly the
   * late-night customers this state exists for.
   */
  stores: readonly { is_open: boolean }[];
}): HomeRailsResult {
  const { products, regularProductIds, stores } = input;

  /*
   * Closed only when there is at least one store and none of them is open. An
   * empty list means "we do not know yet", and guessing "closed" from missing data
   * would disable every Add button on a cold start.
   */
  const deliveryClosed = stores.length > 0 && !stores.some((st) => st.is_open);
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
   * The rail itself does not depend on the hour any more — only its header does, so
   * the products are built once per catalogue and the phase is a separate value.
   * That is why a customer crossing 11:00 sees a rename rather than a rebuild: the
   * cards keep their images, their scroll position and their cart steppers.
   */
  const breakfastProducts = useMemo<CatalogueProduct[]>(
    () => buildMorningRail(products, istDayKey()),
    [products],
  );

  const railState = useBreakfastRail(deliveryClosed);

  const bumpRefreshKey = useCallback(() => setRefreshKey((k) => k + 1), []);

  return { buyAgainProducts, breakfastProducts, railState, refreshKey, bumpRefreshKey };
}
