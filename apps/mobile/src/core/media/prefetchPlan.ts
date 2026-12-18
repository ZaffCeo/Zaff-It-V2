/**
 * The *decision* half of image prefetching: what is worth fetching, and when to
 * forget that we asked.
 *
 * Split from `prefetchImages.ts` for the same reason `cartFlightMath` is split from
 * its worklet: this file imports nothing, so `node --test` can run it. The runner
 * next door imports `expo-image` and therefore a React Native runtime.
 */

/**
 * How many URLs we remember as "already asked for".
 *
 * Prefetch memory is per app session and grows with every screen visited; an
 * unbounded `Set` would be a slow leak on a long browsing session. 400 covers a
 * deep browse and costs a few tens of KB of strings.
 */
export const PREFETCH_MEMORY = 400;

export interface PlanOptions {
  /** Upper bound on URLs to prefetch in one go. */
  max?: number;
  /** URLs already requested this session. */
  seen: ReadonlySet<string>;
  /**
   * Indexes to leave alone — the one the user is already looking at, typically,
   * because the visible `<Image>` has started that request itself.
   */
  skip?: readonly number[];
}

/**
 * A URL worth prefetching, or null.
 *
 * `data:` and `file:` URLs are already local — fetching them is a no-op at best.
 * Empty strings and whitespace happen more than you would think when a row has a
 * missing `image_url`, and they would otherwise count against the cap.
 */
function usable(uri: unknown): uri is string {
  if (typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (trimmed.length === 0) return false;
  return !trimmed.startsWith('data:') && !trimmed.startsWith('file:');
}

/**
 * The URLs to fetch: valid, de-duplicated, unseen, capped, in the order given.
 *
 * Order is preserved on purpose — callers pass "most likely next" first (the
 * second gallery photo before the fourth), so a cap that bites drops the pictures
 * the user is least likely to reach.
 */
export function planPrefetch(uris: readonly (string | null | undefined)[], options: PlanOptions) {
  const max = options.max ?? 6;
  if (max <= 0) return [];

  const skip = new Set(options.skip ?? []);
  const chosen: string[] = [];
  const taken = new Set<string>();

  for (let index = 0; index < uris.length; index++) {
    if (chosen.length >= max) break;
    if (skip.has(index)) continue;
    const uri = uris[index];
    if (!usable(uri)) continue;
    const key = uri.trim();
    if (taken.has(key) || options.seen.has(key)) continue;
    taken.add(key);
    chosen.push(key);
  }

  return chosen;
}

/**
 * Fold new URLs into the "already asked for" memory, oldest out first.
 *
 * Exported and pure so the eviction has a test: the failure mode here is not a
 * crash, it is a cache that quietly stops prefetching after 400 images — which
 * nobody would notice until someone read this file.
 */
export function rememberPrefetched(
  seen: ReadonlySet<string>,
  uris: readonly string[],
  memory: number = PREFETCH_MEMORY,
): Set<string> {
  const next = new Set(seen);
  for (const uri of uris) next.add(uri);
  // `Set` iterates in insertion order, so the front is the oldest entry.
  while (next.size > memory) {
    const oldest = next.values().next();
    if (oldest.done) break;
    next.delete(oldest.value);
  }
  return next;
}
