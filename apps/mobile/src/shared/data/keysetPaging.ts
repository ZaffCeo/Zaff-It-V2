/**
 * Keyset paging for lists that only ever grow at one end.
 *
 * ## Why not `offset`
 *
 * Orders are ordered `created_at desc`, and every new order lands at the top. An
 * offset cursor (`range(25, 50)`) counts from a *position* in that order, so one
 * order placed while the customer is reading page one shifts every later row down
 * by one — and page two silently repeats an order they already saw. On a feed that
 * is a cosmetic oddity; on an order history it is the app showing the same order
 * twice and, worse, skipping one.
 *
 * `/orders/user/:id` and `Notifications` have the same shape, which is why this is
 * a function rather than three copies of the same five lines.
 *
 * ## Why `created_at` alone is not enough
 *
 * Two orders created in the same millisecond (a double-tap on "Place order", a
 * batch import) compare equal on `created_at`, and `lt(created_at)` then drops
 * whichever of the pair sits on the boundary. The tiebreaker is `id`: the cursor
 * is `(created_at, id)` and the predicate is
 *
 *     created_at < t  OR  (created_at = t AND id < id)
 *
 * which is a total order, so no row can be lost or repeated.
 *
 * ## The honest count problem
 *
 * PostgREST returns no total unless you ask for one, and asking costs a `count:
 * 'exact'` on every page. Instead the caller asks for `pageSize + 1` and this
 * function reports whether the extra row existed — the standard
 * "is there a next page" trick that costs one row rather than a count.
 *
 * ## Why this file has no `supabase` import
 *
 * It is pure: it takes page size and a cursor state and produces the parameters.
 * That keeps every edge case (`first page`, `page grew short`, `cursor partial`)
 * testable without a database, and it means the same helper serves a Supabase
 * query and an RPC that takes the same arguments.
 */

/** The last row on the page just rendered. */
export interface KeysetCursor {
  /** ISO timestamp of the last row's `created_at`. */
  createdAt: string;
  /** Its `id`, the tiebreaker. */
  id: string;
}

/** What a caller should ask the database for next. */
export interface PageRequest {
  /** Rows to fetch — one more than will be shown, to detect a next page. */
  fetchLimit: number;
  /** Rows to show. */
  pageSize: number;
  cursor: KeysetCursor | null;
  /** True when the caller should fetch at all. */
  hasMore: boolean;
}

/**
 * Build the request for the next page.
 *
 * `loaded` is the number of rows already on screen. It is not used to build an
 * offset — it only decides whether the first page has been requested, because
 * "empty list" and "loaded a full first page" must not both look like `null`.
 */
export function nextPageRequest(
  loaded: number,
  lastRow: KeysetCursor | null,
  pageSize: number,
  exhausted: boolean,
): PageRequest {
  return {
    // One extra row is asked for and discarded; its presence means "there is more".
    fetchLimit: pageSize + 1,
    pageSize,
    cursor: lastRow,
    hasMore: !exhausted && (loaded === 0 || lastRow !== null),
  };
}

/**
 * Split a fetched page into what to render and how to continue.
 *
 * "Sticky exhaustion" lives in `nextPageRequest` (`hasMore` is false forever once
 * the caller sets `exhausted`), so this function only has to answer the question
 * for *this* page. Keeping the stickiness in one place is why the two functions
 * take different arguments rather than both carrying a flag.
 */
export function readPage<R extends KeysetCursor>(
  rows: readonly R[],
  pageSize: number,
): {
  page: R[];
  exhausted: boolean;
  cursor: KeysetCursor | null;
} {
  if (rows.length > pageSize) {
    const page = rows.slice(0, pageSize);
    const last = page[page.length - 1];
    return { page, exhausted: false, cursor: { createdAt: last.createdAt, id: last.id } };
  }
  /*
   * A short page (or an empty one) is the end, and the end is sticky — see the
   * `exhausted` note on the signature. A page of exactly `pageSize` reached this
   * branch only because the caller asked for `pageSize + 1` and got fewer, which is
   * itself the end signal.
   */
  const last = rows[rows.length - 1];
  return {
    page: rows.slice(),
    exhausted: true,
    cursor: last ? { createdAt: last.createdAt, id: last.id } : null,
  };
}

/** The filter for a keyset page, as PostgREST wants it. */
export function keysetFilter(cursor: KeysetCursor | null): string | null {
  if (!cursor) return null; // first page: no filter
  /*
   * PostgREST can express this as one `or` clause. Kept as a string because the
   * query builder's `or()` takes exactly that, and building it here means the
   * tiebreaker cannot be forgotten in one of the three calling screens.
   */
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`;
}
