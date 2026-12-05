/**
 * The last-three thumbnail track in the cart pill — pure logic, no React.
 *
 * ## What the pill shows
 *
 * Up to three small product images, being the three most recently *touched*
 * unique products still in the basket. "Touched" means added, or had its
 * quantity changed. Adding a fourth product pushes the oldest out; bumping an
 * existing product moves it back to the front instead of adding a second copy.
 *
 * ## Why recency is tracked here and not read off the basket
 *
 * The basket (`cartItems`) is an array in insertion order with no notion of
 * "last touched": quantity changes mutate an item in place and leave its index
 * alone. Deriving recency from that array would mean the thumbnails only ever
 * reorder on add, never on a stepper press — which is precisely the case the
 * brief asks to animate.
 *
 * ## Why the recency list is pruned on every read
 *
 * Entries can leave the basket without this module seeing it: a store switch
 * replaces the whole basket, sign-out clears it, a persisted basket rehydrates
 * with a different set. Rather than fight for an "on remove" hook in every one
 * of those paths, the list is *reconciled* against `cartItems` every time it is
 * read. The recency order is state; membership is always derived. A product that
 * is no longer in the basket cannot be in the thumbnail track, by construction.
 */

import type { CartItem } from '@/store/useAppStore';

/** How many thumbnails the pill shows. */
export const THUMBNAIL_LIMIT = 3;

export interface ThumbnailEntry {
  productId: string;
  name: string;
  /** Catalogue image, when the item has one. */
  imageUrl: string | null;
  quantity: number;
}

/**
 * The thumbnail track plus the count the pill cannot show.
 *
 * The pill shows three discs and then a "+N" chip for the rest. That number is
 * *unique products*, not quantity: three discs plus "+4" means seven different
 * things in the basket, which is what the chip reads as. A quantity total would
 * say "+11" next to three products and read as eleven more products.
 */
export interface ThumbnailTrack {
  /** Up to three entries, newest first — what the discs render. */
  visible: ThumbnailEntry[];
  /** Unique products in the basket that do not fit in `visible`. */
  overflow: number;
}

/**
 * Records that `productId` was just touched.
 *
 * Returns a new array with the id at the front. Ids are de-duplicated, so
 * calling this for a product already in the track *moves* it rather than
 * duplicating it — the "quantity-update refreshes recency" rule, and the reason
 * a stepper press can never produce two thumbnails for one product.
 *
 * The result is trimmed to `THUMBNAIL_LIMIT`: a touch that pushes the list to
 * four drops the oldest, which is what makes room for the new thumbnail and is
 * the only place the limit is enforced.
 */
export function touchProduct(previous: readonly string[], productId: string): string[] {
  if (!productId) return [...previous];
  const next = [productId, ...previous.filter((id) => id !== productId)];
  return next.slice(0, THUMBNAIL_LIMIT);
}

/**
 * Drops ids that are no longer in the basket, preserving recency order.
 *
 * This is the reconcile step described above: the track may hold a product that
 * was removed, a store switch wiped, or a rehydrate never had. Called on every
 * read, so the track cannot show a thumbnail for something the user cannot see
 * in their basket.
 */
export function pruneToCart(
  recency: readonly string[],
  cartItems: readonly Pick<CartItem, 'productId'>[],
): string[] {
  const inCart = new Set(cartItems.map((item) => item.productId));
  return recency.filter((id) => inCart.has(id));
}

/**
 * Seeds a recency track from a basket that has no track yet.
 *
 * Used on the first render after a hydrate or a store switch: without a seed the
 * pill would show thumbnails only for items touched *since* mount, so a user
 * reopening the app with a full basket would see an empty track next to
 * "3 Items". Seeding from the basket's own order keeps the pill truthful from
 * the first frame; the most recently *added* items are at the tail of
 * `cartItems`, so the tail is reversed to become the front of the track.
 */
export function seedRecency(cartItems: readonly Pick<CartItem, 'productId'>[]): string[] {
  return cartItems
    .map((item) => item.productId)
    .slice(-THUMBNAIL_LIMIT)
    .reverse();
}

/**
 * Resolves a recency track into the entries the pill renders.
 *
 * Order is recency order (index 0 is the newest). Entries carry the fields the
 * thumbnail needs, flattened out of `CartItem` so the pill does not have to know
 * the basket's shape.
 */
export function resolveThumbnails(
  recency: readonly string[],
  cartItems: readonly CartItem[],
): ThumbnailEntry[] {
  const order = pruneToCart(recency, cartItems);
  const byId = new Map(cartItems.map((item) => [item.productId, item]));

  return order
    .map((id) => byId.get(id))
    .filter((item): item is CartItem => Boolean(item))
    .map((item) => ({
      productId: item.productId,
      name: item.name,
      imageUrl: item.imageUrl ?? null,
      quantity: item.quantity,
    }));
}

/**
 * The discs plus how many unique products they leave out.
 *
 * Overflow is counted from the *basket*, not from a recency list that might be
 * shorter than the basket: a product can be in the basket without having been
 * touched since mount (a rehydrate that seeded only three ids). Measuring the
 * track against itself would then report "+0" while the basket clearly holds
 * more, so the basket's own unique count is the baseline.
 */
export function resolveThumbnailTrack(
  track: readonly ThumbnailEntry[],
  cartItems: readonly CartItem[],
): ThumbnailTrack {
  const uniqueInCart = new Set(cartItems.map((item) => item.productId)).size;
  return {
    visible: [...track],
    overflow: Math.max(0, uniqueInCart - track.length),
  };
}
