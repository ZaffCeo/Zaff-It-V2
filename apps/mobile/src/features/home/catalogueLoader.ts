/**
 * Loads the home catalogue, with the failure modes made explicit.
 *
 * This was ~80 lines inside `CustomerHomeScreen`, where three things had gone
 * wrong and none of them could be tested:
 *
 *  1. **Fake products in production.** When the store list came back empty the
 *     screen fell back to `FALLBACK_PRODUCTS` — nine invented items with invented
 *     prices. A real customer in a real zone with no live stock would browse a
 *     catalogue that does not exist and could not be ordered. The demo fallback
 *     belongs to the unconfigured-demo build only, not to a live backend.
 *
 *  2. **Stale rows under an error banner.** An RPC failure set `errorMsg` and
 *     returned, leaving the previous catalogue on screen. The error banner
 *     rendered *above* the old products, so the grid looked fine and only the
 *     banner hinted something had broken.
 *
 *  3. **A race between loads.** `loadCatalogue` was recreated whenever
 *     `t.errorGeneric` changed (i.e. on a language switch) and the effect re-ran.
 *     Two overlapping requests both called `setProducts`; the slower one won and
 *     could overwrite a newer catalogue or resurrect an error that a later,
 *     successful load had already cleared.
 *
 * The loader below is pure with respect to React: it takes a client and returns
 * a discriminated result. The screen maps the result to state. That makes every
 * branch above testable without a renderer — see
 * `apps/mobile/__tests__/home-catalogue.test.ts`.
 */

import type { CatalogueProduct } from '@zaff-it/shared/types';

/** The slice of the Supabase client this module needs — keeps it mockable. */
export interface CatalogueClient {
  from: (table: string) => any;
  rpc: (fn: string, params: Record<string, unknown>) => any;
}

export interface StoreRow {
  id: string;
  name: string;
  // AUDIT H17: live stores table has no store_type / eta_* columns — it has
  // prep_time_minutes. Kwick window stays 25-30 at render.
  store_type?: string;
  is_open: boolean;
  prep_time_minutes?: number | null;
  eta_min_minutes?: number;
  eta_max_minutes?: number;
}

/**
 * What the screen should do next. Every branch is explicit so the caller cannot
 * forget one:
 *
 *  - `ready`         live products (possibly zero — an honest empty shelf)
 *  - `empty`         no live store or no items: show the empty state, never fakes
 *  - `error`         a real failure; show the banner and show no stale rows
 *  - `unconfigured`  no backend at all: this is the demo build, fakes allowed
 */
export type CatalogueResult =
  | {
      kind: 'ready';
      products: CatalogueProduct[];
      storeName: string;
      /**
       * A full page came back, so asking for the next offset may return more.
       * A short page means the store has no further items — the feed is allowed
       * to end, and the end card is honest rather than a spinner that never
       * resolves.
       */
      hasMore: boolean;
      /** The offset the next page must request. */
      nextOffset: number;
    }
  | { kind: 'empty'; reason: 'no-store' | 'no-items' }
  /*
   * `reason` is for the customer, `detail` is for us.
   *
   * This result used to carry `message`, and the screen printed it. That is how a
   * shelf ends up saying **"TypeError: Failed to fetch"** under the heading "Nothing
   * on this shelf yet" — measured on the exported build, not imagined. The contract
   * this file's own comment described ("the message is a *code*, not a sentence") was
   * never true: `rpcError.message` is a PostgREST sentence at best and a JavaScript
   * `TypeError` at worst.
   *
   * So the split is explicit: `reason` is one of two things a customer can act on,
   * and `detail` is the verbatim backend text, logged and never rendered.
   */
  | { kind: 'error'; reason: 'offline' | 'server'; detail: string }
  | { kind: 'unconfigured' };

/**
 * Aborts quietly between network steps when a newer load has started.
 * Returning a value (rather than throwing) keeps the control flow readable.
 */
const ABORTED = Symbol('aborted');

/**
 * Turn a backend message into the one thing the customer can act on.
 *
 * "Failed to fetch", "Network request failed", "The operation timed out" and a bare
 * `TypeError` are all the same fact to a customer — the request never reached us — and
 * they are the only failures where "check your connection" is true advice. Everything
 * else (a 500, an RLS denial, a missing RPC) is ours to fix and must not be described
 * as the customer's problem.
 */
function describeFailure(message: string): { reason: 'offline' | 'server'; detail: string } {
  const offline =
    /failed to fetch|network request failed|network error|timed? ?out|offline|ENOTFOUND|ECONNREFUSED/i.test(
      message,
    );
  return { reason: offline ? 'offline' : 'server', detail: message };
}

export interface LoadOptions {
  /** Set by the caller when this load has been superseded. */
  isCancelled?: () => boolean;
  /** How many stores to consider; the first active one is the primary store. */
  storeLimit?: number;
  /** Catalogue page size. */
  limit?: number;
  /**
   * How many rows to skip. Paging exists so the feed can be endless without
   * loading a whole store's catalogue into memory first — the home screen asks
   * for the next page as the customer approaches the end of what is rendered.
   */
  offset?: number;
}

/**
 * Fetch the catalogue the Home feed renders.
 *
 * ## Why this reads every active store, not `[0]`
 *
 * The previous version fetched five active stores and then used `activeStores[0]`.
 * That made the marketplace single-tenant by accident, and the founder saw the
 * consequence: **the Zaff Fresh rail never appeared.** In production the first
 * store by creation order is "Makrana Super Kirana - Station Road" — six items,
 * zero produce — while the godown with eight fruits in stock was *third*. The
 * rail's own logic was correct and its data was unreachable.
 *
 * So the page is now the merge of every active store's catalogue:
 *
 *   1. ask `get_store_catalogue` once per store (same offset/limit, so paging
 *      stays one page per store per request rather than a growing window);
 *   2. keep the **cheapest** listing of each product — a customer choosing
 *      between two kirana shops should see the better price on the card, and the
 *      shop name on it says who is selling;
 *   3. sort so produce leads. Fruits and vegetables are the top of the founder's
 *      brief and the first rail on the screen; leaving them 300 rows down a feed
 *      is the same as not having them.
 *
 * A store whose RPC fails is skipped rather than failing the page: one broken
 * shop must not empty the town's shelf. If *every* store fails the call returns
 * `error`, because then there is nothing to show and the banner is honest.
 *
 * Cancellation is unchanged: `isCancelled` is checked after every `await`, and a
 * superseded request writes nothing.
 */
export async function loadCatalogue(
  client: CatalogueClient,
  options: LoadOptions = {},
): Promise<CatalogueResult | typeof ABORTED> {
  const { isCancelled = () => false, storeLimit = 5, limit = 30, offset = 0 } = options;

  const { data: storesData, error: storesError } = await client
    .from('stores')
    .select('id, name, is_open, prep_time_minutes, min_order_paise')
    .eq('is_active', true)
    .limit(storeLimit);

  if (isCancelled()) return ABORTED;
  if (storesError) return { kind: 'error', ...describeFailure(storesError.message) };

  const activeStores = (storesData ?? []) as StoreRow[];
  if (activeStores.length === 0) return { kind: 'empty', reason: 'no-store' };

  /*
   * One RPC per store. Sequential, not `Promise.all`: five parallel catalogue
   * calls on a 3G connection in Makrana finish slower than five ordered ones,
   * and the ordered version lets `isCancelled` stop the work that is no longer
   * wanted instead of paying for all of it.
   */
  const pages: Array<{ store: StoreRow; rows: CatalogueProduct[] }> = [];
  let failures = 0;
  let lastErrorMessage: string | null = null;

  for (const store of activeStores) {
    const { data: rpcData, error: rpcError } = await client.rpc('get_store_catalogue', {
      p_store_id: store.id,
      p_category_id: null,
      p_search: null,
      p_limit: limit,
      p_offset: offset,
    });
    if (isCancelled()) return ABORTED;
    if (rpcError) {
      failures += 1;
      lastErrorMessage = rpcError.message;
      continue;
    }
    const rows = mapCatalogueRows(rpcData, store);
    if (rows.length > 0) pages.push({ store, rows });
  }

  if (failures === activeStores.length) {
    /*
     * Every store failed. The reason is a *code*, not a sentence: this module is pure
     * (no dictionary, no hooks), so the screen decides how to say it in the customer's
     * language. The verbatim text rides along in `detail` for the log.
     */
    return { kind: 'error', ...describeFailure(lastErrorMessage ?? 'all-stores-failed') };
  }

  /*
   * Cheapest listing of each product wins. Same product id, two shops, one card:
   * showing both would look like a bug to the customer and a tie to the
   * analytics. The `store_name` on the surviving card is the shop they would
   * actually order from.
   */
  const best = new Map<string, CatalogueProduct>();
  for (const page of pages) {
    for (const product of page.rows) {
      const existing = best.get(product.product_id);
      if (!existing || beats(product, existing)) best.set(product.product_id, product);
    }
  }

  /*
   * ── Known limitation: cross-page price comparison ─────────────────────────
   *
   * Each store pages independently, ordered by stock/category/name rather than
   * price, so the same product can be ₹50 in A's first window and ₹40 in B's
   * second. This function only sees one window per store per call, so the card
   * can hold A's price on page 1 and switch to B's when page 2 arrives.
   *
   * Fixing it *here* would mean remembering listings across calls, which makes a
   * pure loader stateful — and a stale module-level cache leaks between tests and
   * between towns. The honest fix is server-side: a `get_home_catalogue` RPC that
   * unions every active store and picks `DISTINCT ON (product_id) … ORDER BY
   * in_stock DESC, selling_price_paise` before pagination. Until that exists this
   * comment is the record; the alternative is a cache whose freshness nobody can
   * reason about.
   */
  const products = [...best.values()].sort(freshFirst);
  if (products.length === 0 && offset === 0) return { kind: 'empty', reason: 'no-items' };

  /*
   * `hasMore` is true when *any* store filled its page. A short page from one
   * shop says nothing about the others.
   */
  /*
   * `hasMore` must agree with the cursor. If a store failed, this window is being
   * repeated (see `nextOffset` below) — and a repeat is only worth asking for if
   * the feed is allowed to ask. Returning `false` here while retaining offset 0
   * meant the failed shop could never be retried: the screen stops paging, so the
   * retained cursor is dead state.
   */
  const anyFullPage = failures > 0 || pages.some((page) => page.rows.length >= limit);

  return {
    kind: 'ready',
    products,
    storeName:
      activeStores.length === 1 ? activeStores[0].name : `${activeStores.length} stores in Makrana`,
    hasMore: anyFullPage,
    /*
     * ── A failed store must not skip its rows (CodeRabbit) ────────────────────
     *
     * The old `offset + limit` advanced *every* store, including one whose RPC
     * just failed. If B recovers on the next request it would resume at offset
     * 30 and its first 30 rows would never be shown — silent, permanent data loss
     * for that shop.
     *
     * The cursor therefore only advances when **every** store answered. When one
     * did not, the next request repeats this window; the merge dedupes what is
     * already on screen (`useCataloguePaging` filters by loaded ids), so a repeat
     * costs a request, not a duplicate card.
     */
    nextOffset: failures === 0 ? offset + limit : offset,
  };
}

/**
 * Which of two listings of the same product represents it on a card.
 *
 * In stock beats cheaper, always. A shop listing mangoes at ₹40 with zero stock
 * is not a better offer than one at ₹50 that can deliver — it is an out-of-stock
 * card in the first rail on Home, which `buildFreshRail` drops anyway, so the
 * cheaper rule alone would hide the *buyable* mango behind a sold-out one.
 */
function beats(candidate: CatalogueProduct, incumbent: CatalogueProduct): boolean {
  const candidateHas = candidate.available_to_sell > 0;
  const incumbentHas = incumbent.available_to_sell > 0;
  if (candidateHas !== incumbentHas) return candidateHas;
  return candidate.selling_price_paise < incumbent.selling_price_paise;
}

/**
 * Produce first, then the rest in the order they arrived.
 *
 * The Home screen's first rail is Fruits & Vegetables; a feed that buries the
 * eight items it exists to sell under thirty rows of detergent makes the rail's
 * own filter work look broken. This is a *page* ordering, not a re-rank of the
 * catalogue — nothing here changes which products exist.
 */
function freshFirst(a: CatalogueProduct, b: CatalogueProduct): number {
  const fresh = (p: CatalogueProduct) =>
    /fruit|veg|sabzi|sabji|फल|सब्ज़ी|सब्जी/i.test(p.category_name) ? 0 : 1;
  return fresh(a) - fresh(b);
}

/**
 * Coerce to a non-negative integer paise amount.
 *
 * `Number('abc')` is `NaN` and `Math.trunc(NaN)` is `NaN`, which the price
 * component renders literally as `₹NaN`. A bad numeric column must degrade to
 * zero, never to visible garbage.
 */
function toPaise(value: unknown): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Same contract for stock counts: finite and non-negative, else 0. */
function toCount(value: unknown): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * The RPC's rows as the grid's product type.
 *
 * Every field is coerced: the RPC returns numbers as numbers today, but a
 * numeric column can arrive as a string through PostgREST, and `NaN` in a price
 * renders as `₹NaN` on a card rather than failing loudly.
 */
export function mapCatalogueRows(
  rpcData: unknown,
  primaryStore: Pick<StoreRow, 'id' | 'name' | 'eta_min_minutes' | 'eta_max_minutes'>,
): CatalogueProduct[] {
  const rows = Array.isArray(rpcData) ? (rpcData as Array<Record<string, unknown>>) : [];

  return rows.map((row) => ({
    product_id: String(row.product_id),
    store_id: primaryStore.id,
    store_name: primaryStore.name,
    name: String(row.name),
    /*
     * Empty when the RPC could not resolve a category, NOT `'Groceries'`.
     *
     * The old default was a quiet lie with a visible consequence: a product whose
     * `categories` row is missing was labelled `Groceries`, which is not produce,
     * not dairy, not breakfast — so `buildFreshRail` skipped it and every
     * category rail on Home silently lost rows. The founder saw an empty Zaff
     * Fresh rail with thirteen photographs sitting unused in the bundle.
     *
     * The contract is now honest: `''` means "the catalogue does not say", and the
     * rails fall back to the product *name* (which is what `isMorningProduct` and
     * `freshMatch` already do) instead of trusting a category we invented.
     */
    category_name: typeof row.category_name === 'string' ? row.category_name : '',
    mrp_paise: toPaise(row.mrp_paise),
    selling_price_paise: toPaise(row.selling_price_paise),
    available_to_sell: toCount(row.available_to_sell),
    unit_label: String(row.unit_label ?? '1 unit'),
    // Zaff Kwick promise (founder rule) — live stores carry prep time, not ETA
    // columns; render the 25-30 window when the store has none.
    eta_min_minutes: primaryStore.eta_min_minutes ?? 25,
    eta_max_minutes: primaryStore.eta_max_minutes ?? 30,
    image_url: typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
  }));
}

/** `true` when the loader gave up because a newer load started. */
export function wasAborted(result: CatalogueResult | typeof ABORTED): result is typeof ABORTED {
  return result === ABORTED;
}
