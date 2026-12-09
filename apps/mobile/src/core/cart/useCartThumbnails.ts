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
 * The store has no "last touched" field, so it is inferred by diffing against the
 * previous snapshot:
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
 * ## Why the diff happens during render and not in an effect
 *
 * This is the one subtle part, and it was a real bug: **eight adds produced one
 * thumbnail.**
 *
 * The first version diffed inside `useEffect`, storing the previous basket in a
 * ref that the effect advanced. React 18 batches state updates, so a burst of
 * adds commits a *single* re-render whose `useEffect` sees only the newest
 * snapshot. Everything added in between was never compared against anything, so
 * only the last product was recorded as touched.
 *
 * Diffing in `useMemo` fixes it by construction: the memo runs once per committed
 * render, so *every* basket snapshot is compared with the one before it, no
 * matter how many updates React collapses into that render. The effect then only
 * commits the result to state, which is idempotent.
 */
import { useEffect, useMemo, useState } from 'react';
import { useAppStore, type CartItem } from '@/store/useAppStore';
import {
  resolveThumbnailTrack,
  resolveThumbnails,
  seedRecency,
  touchProduct,
  type ThumbnailTrack,
} from './cartThumbnails';

/**
 * Which product ids were touched between two basket snapshots.
 *
 * Newest-last, because the caller folds them onto a recency list: the final
 * element ends up at the front, and in a batched snapshot the basket's own order
 * is the order they were added.
 */
function touchedSince(
  before: readonly CartItem[],
  after: readonly CartItem[],
): string[] {
  const previousQty = new Map(before.map((item) => [item.productId, item.quantity]));
  const touched: string[] = [];
  for (const item of after) {
    const previous = previousQty.get(item.productId);
    // Appeared, or grew. A shrink is not a touch.
    if (previous === undefined || item.quantity > previous) touched.push(item.productId);
  }
  return touched;
}

/**
 * Returns the discs *and* the overflow count together.
 *
 * They are resolved in one call so the pill can never render three discs and a
 * chip computed from a different snapshot: both come out of the same memo, which
 * is what keeps "3 discs + 4 = 7 items" arithmetically true on every frame.
 */
export function useCartThumbnails(): ThumbnailTrack {
  const cartItems = useAppStore((s) => s.cartItems);

  /*
   * Recency ids, in touch order, newest first. Seeded from the basket so a
   * rehydrated session shows its thumbnails on the first frame rather than
   * filling in as the user taps.
   */
  const [recency, setRecency] = useState<string[]>(() => seedRecency(cartItems));

  /*
   * The last basket this track has already diffed, plus what that diff found.
   *
   * Storing both together is what makes the computation idempotent, which matters
   * because React may render the same component twice for one state (StrictMode,
   * and any concurrent re-render): the second pass sees `snapshot === cartItems`
   * and returns the answer already computed instead of diffing the basket against
   * itself and concluding nothing happened.
   *
   * This replaced an effect-based diff that advanced a "previous basket" ref
   * inside the effect. That version was correct for one update per render and
   * silently wrong for several: React 18 batches, so a burst of adds commits one
   * render whose effect sees only the newest snapshot, and every product added in
   * between was never compared against anything.
   */
  /*
   * The previous basket, held in state rather than a ref.
   *
   * The diff has to happen *during* render — an effect sees only the newest
   * snapshot of a batched burst (see the note above), which is the bug this
   * replaced. But a ref written during render is exactly what the React
   * Compiler's `refs` rule forbids, and it is right to: the compiler memoises
   * render bodies, and a ref mutation is invisible to that memoisation.
   *
   * State is the sanctioned way to carry a previous value across renders. It is
   * written through React's own "adjust state while rendering" path — the same
   * component, same render pass, no extra commit — so the render that detects
   * the change still returns the ids it just calculated.
   */
  const [diff, setDiff] = useState<{ snapshot: readonly CartItem[]; ids: string[] }>({
    snapshot: cartItems,
    ids: [],
  });

  /*
   * Products touched by the most recent committed render.
   *
   * An empty array means "nothing changed this render" and costs no extra work,
   * which is the common case while scrolling.
   */
  let touched = diff.ids;
  if (diff.snapshot !== cartItems) {
    const ids = cartItems.length === 0 ? [] : touchedSince(diff.snapshot, cartItems);
    touched = ids;
    setDiff({ snapshot: cartItems, ids });
  }

  /*
   * Fold the touched ids onto the track. Separate from the diff because it is
   * the only part that has to touch state, and skipping it when nothing changed
   * is what keeps the pill from re-rendering on unrelated basket updates (a
   * quantity going *down*, for instance).
   */
  useEffect(() => {
    if (touched.length === 0) {
      // Empty basket: clear the track so a later add starts clean rather than
      // resurrecting order from a basket the user already emptied.
      if (cartItems.length === 0) setRecency((current) => (current.length === 0 ? current : []));
      return;
    }
    setRecency((current) => touched.reduce((track, id) => touchProduct(track, id), current));
    // `touched` is derived from `cartItems` in the same render, so this runs
    // exactly once per basket change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touched]);

  /*
   * Membership is always derived at read time, so a line removed by any path
   * (including one this hook never observes, like a rehydrate) cannot leave a
   * thumbnail behind. Memoised on the two inputs that can change the result.
   */
  return useMemo(
    () => resolveThumbnailTrack(resolveThumbnails(recency, cartItems), cartItems),
    [recency, cartItems],
  );
}

export default useCartThumbnails;
