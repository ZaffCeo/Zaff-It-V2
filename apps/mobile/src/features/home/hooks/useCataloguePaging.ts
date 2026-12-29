/**
 * Paging for the endless home feed.
 *
 * ## What "endless" honestly means here
 *
 * A single-store home feed is endless because it fronts one store's whole
 * inventory. Ours shows one store's catalogue on the home screen, and for the
 * Makrana pilot that is around thirty products — fifteen rows. Calling that
 * endless without paging would be advertising a scroll that stops.
 *
 * So the feed asks for the next page as the customer nears the bottom of what is
 * rendered, and keeps going while the backend returns full pages. When a page
 * comes back short, the feed ends — honestly, with a card that says so.
 *
 * ## The three failures this hook exists to prevent
 *
 * 1. **Double fetch.** `onEndReached` fires on every scroll bounce and layout
 *    pass. Without a guard two pages land at once and the grid shows every
 *    product on the boundary twice.
 * 2. **Duplicates at the boundary.** Even one request at a time can repeat a row:
 *    the catalogue can change between offset 0 and offset 30, shifting everything
 *    up. Deduplicating by product id on merge is cheaper than being wrong.
 * 3. **A failed page wiping a good feed.** Page three failing must not clear the
 *    forty products the customer is already looking at. It stops asking, and the
 *    end card takes over where the feed ran out.
 */
import { useCallback, useRef, useState } from 'react';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  HOME_FEED_SOURCE,
  HOME_PAGE_SIZE,
  loadCatalogue,
  wasAborted,
} from '@/features/home/catalogueLoader';

export interface UseCataloguePagingArgs {
  /**
   * How many products the screen is currently showing.
   *
   * Used for the boundary dedupe. The hook deliberately takes the *count* and a
   * merge callback rather than the array: keeping the catalogue in the hook's
   * dependency list would rebuild `loadMore` on every page and every quantity
   * change, which is exactly the sort of churn that makes a flat list stutter.
   */
  loadedIds: ReadonlySet<string>;
  /** Set while a first load is in flight — paging must wait for it. */
  loading: boolean;
  /** The screen's generation counter; a stale page must not append. */
  loadSeqRef: React.RefObject<number>;
  /** Merge the page into the screen's state. */
  onPage: (products: readonly CatalogueProduct[]) => void;
}

export interface UseCataloguePagingResult {
  /** The backend said the last page was full — there may be more. */
  hasMore: boolean;
  /** A page is in flight. Drives the quiet footer, never a skeleton grid. */
  loadingMore: boolean;
  /** Accept a freshly loaded first page and reset the cursor to its end. */
  reset: (page: { hasMore: boolean; nextOffset: number }) => void;
  /** A first load failed or came back empty — stop asking. */
  stop: () => void;
  /** `onEndReached` handler. */
  loadMore: () => Promise<void>;
}

export function useCataloguePaging({
  loadedIds,
  loading,
  loadSeqRef,
  onPage,
}: UseCataloguePagingArgs): UseCataloguePagingResult {
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextOffsetRef = useRef(0);

  const reset = useCallback((page: { hasMore: boolean; nextOffset: number }) => {
    setHasMore(page.hasMore);
    nextOffsetRef.current = page.nextOffset;
  }, []);

  const stop = useCallback(() => setHasMore(false), []);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || loading || !isSupabaseConfigured()) return;
    const seq = loadSeqRef.current;
    setLoadingMore(true);
    try {
      const result = await loadCatalogue(supabase, {
        offset: nextOffsetRef.current,
        isCancelled: () => seq !== loadSeqRef.current,
        /* Must match the first page, or page 2 would come from a different
         * shelf than page 1 — the cursor is an offset into one catalogue. Both
         * sides read `HOME_PAGE_SIZE` for the same reason. */
        source: HOME_FEED_SOURCE,
        limit: HOME_PAGE_SIZE,
      });
      if (wasAborted(result)) return;
      if (result.kind !== 'ready') {
        setHasMore(false);
        return;
      }
      // A row that is already on screen must not appear twice. The page is the
      // authority on what came next; the ids in hand are the authority on what
      // has been shown.
      const fresh = result.products.filter((item) => !loadedIds.has(item.product_id));
      if (fresh.length > 0) onPage(fresh);
      /*
       * A full page that is entirely duplicates means the cursor is pointing at
       * rows we already have — the catalogue shifted between requests, or the
       * offset was repeated after a failed store. Asking again lands on the same
       * rows, so the feed would spin its loading footer forever while the backend
       * honestly answered "a full page". Stop: the quiet end is the honest one,
       * and a pull-to-refresh resets the cursor from the top.
       */
      setHasMore(result.hasMore && fresh.length > 0);
      nextOffsetRef.current = result.nextOffset;
    } catch {
      // Keep what is on screen; stop asking. A quiet end beats a loud failure.
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loading, loadingMore, loadSeqRef, loadedIds, onPage]);

  return { hasMore, loadingMore, reset, stop, loadMore };
}
