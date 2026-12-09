/**
 * Buy Again — what this customer actually bought, in a rail they can add from.
 *
 * ## What "buy again" means here, exactly
 *
 * Every product the customer has ordered before, ranked by **how recently they
 * ordered it** — most recent first. Not "most ordered": a household that buys milk
 * daily and a pressure cooker once should see the cooker near the top of this rail
 * for a while after the purchase, because the rail's job is *recall*, not
 * frequency. Frequency is what the "Your Usuals" rail already does, and the two
 * exist side by side precisely because they answer different questions:
 *
 *   - **Buy Again** — "what did I get last time?" → one tap, exact repeat.
 *   - **Your Usuals** — "what do I get every week?" → the routine.
 *
 * ## Why the list rotates
 *
 * A customer with 40 repeat items and a 7-item rail sees the same 7 every day and
 * stops looking at it. So the rail takes a **window** over the ranked list and
 * moves it one place on every refresh — which is what the brief asked for, and
 * what makes the surface worth re-reading.
 *
 * It is the same `alternateSlice` the morning rail uses, fed a different key. The
 * key is the refresh counter rather than the day, because this rail is *meant* to
 * change when the customer pulls to refresh; the morning rail is not.
 *
 * ## What it must never do
 *
 * - **Never invent a product.** Ids come from past orders; names and prices come
 *   from today's live catalogue. An item that has been delisted simply drops out —
 *   there is no placeholder and no cached price. This is the same rule the Fresh
 *   rail and the Usuals rail already follow, and it is the reason a price here can
 *   never disagree with the product page.
 * - **Never show the same product twice.** One card per product id.
 * - **Never show something out of stock** with a live Add button.
 */

/** One past order, as far as this rail cares. */
export interface PastOrderItem {
  product_id: string;
  qty: number;
}

export interface PastOrder {
  created_at: string;
  order_items: PastOrderItem[] | null;
}

/** How many cards the rail holds. Long enough to scroll, short enough to scan. */
export const BUY_AGAIN_LIMIT = 7;

/**
 * Rank past purchases by recency, then build the rotating window.
 *
 * `recent` is the raw ordered list (newest first) so that a product bought twice
 * takes its **most recent** position rather than its first. Buying milk again last
 * night should move milk to the front; keeping its old position is the behaviour
 * that makes a "buy again" rail feel stale.
 */
export function rankBuyAgain(orders: readonly PastOrder[]): string[] {
  const seen = new Set<string>();
  const ranked: string[] = [];
  for (const order of orders) {
    for (const item of order.order_items ?? []) {
      if (typeof item.product_id !== 'string' || seen.has(item.product_id)) continue;
      seen.add(item.product_id);
      ranked.push(item.product_id);
    }
  }
  return ranked;
}

/**
 * A rotating window over the ranked list.
 *
 * Deliberately its own ten lines rather than an import from the morning rail: the
 * `node:test` suites import source directly and the app's `@/` alias does not
 * resolve under Node's loader, so a shared helper would make this module
 * untestable. Two copies of a pure wrap-around, each with its own tests, is the
 * cheaper trade.
 *
 * `refreshKey` moves the window one place; wrapping keeps the rail full.
 */
function rotate<T>(items: readonly T[], refreshKey: number, limit: number): T[] {
  if (items.length <= limit) return items.slice();
  const offset = ((refreshKey % items.length) + items.length) % items.length;
  return Array.from({ length: limit }, (_, i) => items[(offset + i) % items.length]);
}

/**
 * The rail for the current refresh.
 *
 * `refreshKey` increments once per pull-to-refresh, so the window slides by one
 * each time — the brief's "spin on every refresh, max 5–7 items". It is capped at
 * `BUY_AGAIN_LIMIT` after rotation, so the rail never grows.
 *
 * Resolution against the live catalogue happens in the caller (it needs the whole
 * `products` array); this function only decides *which ids, in what order*.
 */
export function nextBuyAgainIds(
  rankedIds: readonly string[],
  refreshKey: number,
  limit = BUY_AGAIN_LIMIT,
): string[] {
  return rotate(rankedIds, refreshKey, limit);
}

/**
 * The customer's past orders, newest first, as ids only.
 *
 * Kept as a pure shape so the query in the screen stays one short block: fetch,
 * hand to `rankBuyAgain`, resolve against the live catalogue. Nowhere does this
 * module know about Supabase, which is what lets the ranking rules be tested
 * without a database.
 */
export function productIdsFromOrders(orders: readonly PastOrder[]): string[] {
  return rankBuyAgain(orders);
}
