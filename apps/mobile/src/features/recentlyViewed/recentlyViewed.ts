/**
 * What the customer looked at, most recent first.
 *
 * A "recently viewed" list is easy to get subtly wrong: viewed twice must move
 * the row to the front, never duplicate it; a cap must drop the oldest, not the
 * newest; and the rail must not suggest the page the customer is already on.
 * Those are pure list rules, so they live here with a node test rather than in a
 * screen where the only coverage is "it looked fine when I tapped it".
 */
export interface ViewedProduct {
  productId: string;
  storeId: string;
  name: string;
  unitLabel: string;
  sellingPricePaise: number;
  mrpPaise: number;
  imageUrl: string | null;
  availableToSell: number;
  /** Epoch ms of the most recent view; keeps the order stable on rehydrate. */
  viewedAt: number;
}

export const RECENTLY_VIEWED_CAP = 20;

/**
 * The list after the customer opened `item`. Re-viewing an existing product
 * moves it to the front (one row per product, newest first) and the tail beyond
 * `cap` is dropped.
 */
export function recordRecentlyViewed(
  list: readonly ViewedProduct[],
  item: Omit<ViewedProduct, 'viewedAt'>,
  now: number,
  cap: number = RECENTLY_VIEWED_CAP,
): ViewedProduct[] {
  const deduped = list.filter((p) => p.productId !== item.productId);
  return [{ ...item, viewedAt: now }, ...deduped].slice(0, Math.max(1, cap));
}

/** The rows a rail should show: newest first, without the product on screen. */
export function railFromRecentlyViewed(
  list: readonly ViewedProduct[],
  currentProductId: string | null,
  cap = 8,
): ViewedProduct[] {
  return list.filter((p) => p.productId !== currentProductId).slice(0, Math.max(0, cap));
}
