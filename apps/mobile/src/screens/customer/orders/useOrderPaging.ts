/**
 * Paging for the order history.
 *
 * ## The bug this replaces
 *
 * `OrdersAndSupportScreen` loaded `.limit(25)` and offered no way to reach row 26.
 * A customer with a year of orders could not see their older history, and nothing
 * on screen said a page had been cut — the list simply stopped. The audit filed
 * this under "no `.range()` paging"; the honest description is "the app forgets
 * your orders after twenty-five".
 *
 * ## Why keyset and not `range(25, 50)`
 *
 * The list is `created_at desc`, so every new order lands at the top and shifts
 * everything below it down by one. An offset cursor counts *positions*, so after
 * one order is placed while page one is being read, page two repeats an order the
 * customer already saw and skips the one that fell across the boundary. Keyset
 * paging asks "what came after the last row I have" instead of "what is at
 * position 25", which is stable under inserts by construction.
 *
 * The tiebreaker matters as much: two orders created in the same millisecond
 * compare equal on `created_at`, so `lt(created_at)` can drop whichever sits on the
 * boundary. The cursor is therefore `(created_at, id)` — a total order.
 *
 * ## Why this is a hook and not inline
 *
 * Three guards make paging correct (exhausted, an in-flight ref, and the cursor
 * itself), and all three are invisible until a customer scrolls fast. Pulling them
 * into one place means they are written once, tested once, and reused by the other
 * lists that need the same treatment, instead of three screens each getting two of
 * the three right.
 *
 * ## Why `loadMore` returns the page instead of calling a setter
 *
 * The hook does not own the list. Returning the rows keeps it a pure paging
 * machine with no subscription to the screen's state, so the caller's `setState`
 * is the only thing that decides what is rendered — including the dedupe, which
 * needs to see the previous items.
 */
import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/core/api/supabase';
import {
  keysetFilter,
  nextPageRequest,
  readPage,
  type KeysetCursor,
} from '@/shared/data/keysetPaging';

export interface OrderPagingArgs<Row, Mapped> {
  /** The select string shared with the first-page query. */
  select: string;
  /** The customer whose rows these are. */
  userId: string | null;
  pageSize: number;
  /** Converts one raw row into the shape the screen renders. */
  mapRow: (row: Row) => Mapped;
  /**
   * The screen's own error sink. Called for a *later* page only — a failed page
   * must not blank the list already on screen.
   */
  onError: (message: string) => void;
}

export interface OrderPaging<Mapped> {
  /**
   * Append the next page, or `null` when there is nothing to fetch (already
   * exhausted, or a request is in flight, or no cursor yet).
   */
  loadMore: () => Promise<Mapped[] | null>;
  /** Reset to page one — call after a refresh or a user change. */
  reset: (firstPage: readonly Mapped[]) => void;
  loadingMore: boolean;
  exhausted: boolean;
  /** True when the last *later* page failed, so the footer can offer a retry. */
  failed: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useOrderPaging<Row, Mapped extends { id: string; created_at: string }>({
  select,
  userId,
  pageSize,
  mapRow,
  onError,
}: OrderPagingArgs<Row, Mapped>): OrderPaging<Mapped> {
  const [cursor, setCursor] = useState<KeysetCursor | null>(null);
  /*
   * Starts exhausted. A list that has not been loaded yet is not "more to come" —
   * flipping this on mount would fire a query before the first page exists.
   */
  const [exhausted, setExhausted] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(0);

  /*
   * The synchronous guard.
   *
   * `loadingMore` is state, and state is not visible to a second scroll event that
   * fires inside the same frame — which is exactly what a fast flick produces. Two
   * requests for the same cursor then race, both append, and the list shows the
   * same page twice. The ref is set before the first `await` and cleared in
   * `finally`, so it closes the window that state cannot.
   */
  const inFlight = useRef(false);

  const reset = useCallback(
    (firstPage: readonly Mapped[]) => {
      const last = firstPage[firstPage.length - 1];
      setCursor(last ? { createdAt: last.created_at, id: last.id } : null);
      // A short first page means there is nothing after it. A full one does not.
      setExhausted(firstPage.length < pageSize);
      setLoaded(firstPage.length);
      setFailed(false);
    },
    [pageSize],
  );

  const loadMore = useCallback(async (): Promise<Mapped[] | null> => {
    if (exhausted || inFlight.current || cursor === null || userId === null) return null;

    const req = nextPageRequest(loaded, cursor, pageSize, exhausted);
    if (!req.hasMore) return null;

    inFlight.current = true;
    setLoadingMore(true);
    setFailed(false);

    try {
      let query = supabase
        .from('orders')
        .select(select)
        /*
         * An impossible uuid returns an empty (honest) set instead of a 400 when
         * the stored id is a demo value — the same guard the first query uses.
         */
        .eq('customer_id', UUID_RE.test(userId) ? userId : '00000000-0000-0000-0000-000000000000')
        .order('created_at', { ascending: false })
        // The tiebreaker, without which a same-millisecond pair loses a row.
        .order('id', { ascending: false });

      const filter = keysetFilter(cursor);
      if (filter !== null) query = query.or(filter);

      const { data, error } = await query.limit(req.fetchLimit);

      if (error) {
        setFailed(true);
        onError(error.message);
        return null;
      }

      const rows = ((data ?? []) as unknown[]).map((r) => {
        const m = mapRow(r as Row);
        return { ...m, createdAt: m.created_at };
      });
      const { page, exhausted: done, cursor: next } = readPage(rows, pageSize);

      setCursor(next);
      setExhausted(done);
      setLoaded((n) => n + page.length);

      // `readPage` typed its rows as `{...Mapped, createdAt}`; the extra field is
      // only for the cursor and the caller does not need it.
      return page as unknown as Mapped[];
    } finally {
      inFlight.current = false;
      setLoadingMore(false);
    }
  }, [cursor, exhausted, loaded, mapRow, onError, pageSize, select, userId]);

  return { loadMore, reset, loadingMore, exhausted, failed };
}
