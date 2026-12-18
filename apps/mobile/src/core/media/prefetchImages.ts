/**
 * Warm the image cache for pictures the user is *about* to see.
 *
 * ## Why this exists
 *
 * `expo-image` already caches what it has drawn, but it only starts fetching a
 * picture when the component mounts — i.e. exactly when the user swipes to it.
 * On the PDP that is a blank card for one round trip on every swipe past the first
 * photo, and on a good connection that is a visible flash because the picture is
 * the whole point of the screen.
 *
 * ## Why it is a plan, not a loop
 *
 * The interesting part of prefetching is not the fetch, it is *deciding* what is
 * worth fetching: a screen with 40 thumbnails must not fire 40 requests because it
 * mounted, a URL that is already in flight must not be fetched twice, and a rail
 * that re-renders on every cart change must not re-prefetch the same eight images
 * on every keystroke of the quantity stepper.
 *
 * So the decision is a pure function (`planPrefetch`) with a test, and the runner
 * below is six lines of `Image.prefetch` around it. That split exists for the same
 * reason `cartFlightMath` does: the part that can be wrong is arithmetic and set
 * membership, and neither needs a renderer to prove.
 *
 * ## Failure is not an event
 *
 * A prefetch that fails is invisible by design: the real `<Image>` will fetch the
 * picture when it actually renders, and a broken URL is that component's problem.
 * Prefetching never surfaces an error, never retries, and never blocks a render.
 */
import { Image } from 'expo-image';
import { planPrefetch, rememberPrefetched } from './prefetchPlan';

export { PREFETCH_MEMORY, planPrefetch, rememberPrefetched } from './prefetchPlan';
export type { PlanOptions } from './prefetchPlan';

/** Session-level memory of URLs this app has asked the cache for. */
let seen: Set<string> = new Set();

/**
 * Prefetch the pictures a screen is about to show. Fire-and-forget.
 *
 * Returns how many URLs were actually requested, which is only useful to a test
 * or a log — no caller should branch on it.
 */
export function prefetchImages(
  uris: readonly (string | null | undefined)[],
  options: { max?: number; skip?: readonly number[] } = {},
): number {
  const plan = planPrefetch(uris, { max: options.max, skip: options.skip, seen });
  if (plan.length === 0) return 0;
  seen = rememberPrefetched(seen, plan);
  for (const uri of plan) {
    // `catch` on the promise *and* on the call: a synchronous throw here would
    // take down the screen that was merely trying to be quick.
    try {
      void Image.prefetch(uri).catch(() => undefined);
    } catch {
      /* opportunistic by definition */
    }
  }
  return plan.length;
}

/** Test seam: forget everything this session has asked for. */
export function resetPrefetchMemory(): void {
  seen = new Set();
}
