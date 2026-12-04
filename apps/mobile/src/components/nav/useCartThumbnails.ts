/**
 * `useCartThumbnails` — turns basket changes into the pill's last-three track.
 *
 * ## What it watches
 *
 * The basket (`cartItems`) and nothing else. Every mutation path in the app —
 * add, stepper up, stepper down, store switch, sign-out wipe, rehydrate — lands
 * in that one array, so observing it is the only way to be correct for all of
 * them without adding a hook to each. There is no separate "removed" event to
 * subscribe to, which is exactly why the track *reconciles* instead of trying to
 * mirror.
 *
 * ## Telling a touch from a reshuffle
 *
 * The store has no "last touched" field, so it is inferred by diffing against
 * the previous snapshot:
 *
 *   - **quantity went up** on a product → that product was touched (added or
 *     stepper-plus). This is the common case and covers the brief's rule that a
 *     quantity update refreshes recency.
 *   - **a product appeared** that was not there before → touched. Covers a first
 *     add and a store switch's replace.
 *   - **quantity went down** → not a touch. The product did not gain anything and
 *     is very likely on its way out; promoting it to the front of the thumbnails
 *     on a minus press is the opposite of what the user just asked for.
 *
 * A decrement that *drops* a line is handled by the reconcile step in
 * `resolveThumbnails`: the id leaves the basket, so it leaves the track.
 *
 * ## Why state and not a ref
 *
 * The track has to survive re-renders and drive the pill's diff (which thumbnail
 * is new, which moved). A ref would not re-render; a selector in the store would
 * mean persisting ephemeral UI order into the saved basket, which is data the
 * backend does not have and must not be asked about.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore, type CartItem } from '@/store/useAppStore';
import { resolveThumbnails, seedRecency, touchProduct } from './cartThumbnails';

export function useCartThumbnails(): ReturnType<typeof resolveThumbnails> {
  const cartItems = useAppStore((s) => s.cartItems);

  /*
   * Recency ids, in touch order, newest first. Seeded from the basket so a
   * rehydrated session shows its thumbnails on the first frame rather than
   * filling in as the user taps.
   */
  const [recency, setRecency] = useState<string[]>(() => seedRecency(cartItems));

  const previous = useRef<CartItem[]>(cartItems);
  /*
   * Whether the seed still describes this basket. Only the very first snapshot
   * is seeded: after that the track is owned by touches, so seeding again would
   * reset the order the user has been building.
   */
  const seeded = useRef(true);

  useEffect(() => {
    const before = previous.current;
    previous.current = cartItems;

    if (!seeded.current) {
      seeded.current = true;
      setRecency(seedRecency(cartItems));
      return;
    }

    if (cartItems.length === 0) {
      // Emptied (or signed out). Nothing to remember.
      setRecency((current) => (current.length === 0 ? current : []));
      return;
    }

    const beforeById = new Map(before.map((item) => [item.productId, item.quantity]));

    /*
     * Collect every product that qualifies in this diff, then apply them oldest
     * first so the *last* touch ends up at the front of the track. A single
     * snapshot can hold several (a store switch replaces the whole basket); the
     * basket's own order is the only ordering information available, and it is
     * the right one — it is the order they were added.
     */
    const touched: string[] = [];
    for (const item of cartItems) {
      const previousQty = beforeById.get(item.productId);
      if (previousQty === undefined || item.quantity > previousQty) {
        touched.push(item.productId);
      }
    }

    if (touched.length === 0) return;
    setRecency((current) => touched.reduce((track, id) => touchProduct(track, id), current));
  }, [cartItems]);

  /*
   * Membership is always derived at read time, so a line removed by any path
   * (including one this hook never observes, like a rehydrate) cannot leave a
   * thumbnail behind. Memoised on the two inputs that can change the result.
   */
  return useMemo(() => resolveThumbnails(recency, cartItems), [recency, cartItems]);
}

export default useCartThumbnails;
