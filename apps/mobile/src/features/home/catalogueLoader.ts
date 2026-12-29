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

import { parseDietary, type CatalogueProduct } from '@zaff-it/shared/types';
import { isRecommendationStoreId } from './recommended.ts';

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
  /**
   * 0…1, higher is better: delivered-on-time share, net of cancellations and
   * open complaints.
   *
   * NOT in the schema yet (`stores` has no reliability columns — see
   * docs/ZSCFE-MAPPING.md). It is optional and *neutral when absent*: the
   * ranking must not punish every shop equally-wrongly for a metric we have
   * never measured. When the cron that derives it lands, the loader starts
   * using it without a rewrite.
   */
  reliability_score?: number | null;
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
  /**
   * Where the shelves come from.
   *
   *  - `'master'` — the catalogue ZAFF-IT sells itself (`get_master_catalogue`).
   *  - `'store'`  — the per-shop merge described below (no master catalogue).
   *  - `'market'` — the home feed once sellers onboard: the master catalogue
   *    (sold by the house store) plus every active seller store's listings,
   *    merged so one product is one card carrying the best offer's real store
   *    id. Home uses this via `HOME_FEED_SOURCE`.
   */
  source?: 'master' | 'store' | 'market';
}

/** What the home screen and its paging hook both ask for — keep them equal. */
export const HOME_FEED_SOURCE = 'market' as const;

/** How many seller stores the marketplace feed reads in one page. */
export const MARKET_STORE_LIMIT = 50;

/** What the feed says the shop is, when the shop is us. */
const MASTER_STORE = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'ZAFF-IT',
  is_open: true,
} as const;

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
 *   2. keep the **best offer** of each product — price, promise and (when we
 *      have it) reliability, scored in `beats` below; cheapest alone let a shop
 *      ₹2 cheaper and twenty minutes slower win;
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
/**
 * Rows per feed page.
 *
 * One constant, because page one and every page after it must ask for the same
 * window: the cursor is an offset into one shelf, so a second page of a different
 * size silently skips or repeats rows. 40 rather than 30 is the endless-feed tune —
 * at 30 a fast thumb reached the footer every ~five screens, and each footer is a
 * visible seam.
 */
export const HOME_PAGE_SIZE = 40;

export async function loadCatalogue(
  client: CatalogueClient,
  options: LoadOptions = {},
): Promise<CatalogueResult | typeof ABORTED> {
  const {
    isCancelled = () => false,
    storeLimit,
    limit = HOME_PAGE_SIZE,
    offset = 0,
    source = 'store',
  } = options;

  if (source === 'market') {
    return loadMarketCatalogue(client, {
      isCancelled,
      storeLimit: storeLimit ?? MARKET_STORE_LIMIT,
      limit,
      offset,
    });
  }

  /*
   * ── The master catalogue is the pilot's shelf ──────────────────────────────
   *
   * One call, one page, no store merge: every active row in `catalogue_master`
   * is a product we sell ourselves. It returns the same column list as
   * `get_store_catalogue`, so `mapCatalogueRows` maps it unchanged — the only
   * difference the screen can see is that every card says ZAFF-IT.
   */
  if (source === 'master') {
    const { data, error } = await client.rpc('get_master_catalogue', {
      p_category_id: null,
      p_search: null,
      p_limit: limit,
      p_offset: offset,
    });
    if (isCancelled()) return ABORTED;
    if (error) return { kind: 'error', ...describeFailure(error.message) };
    const rows = mapCatalogueRows(data, MASTER_STORE);
    /* An empty first page is an empty shelf, not an empty *page*: the screen has
     * a specific state for it, and "ready with zero products" would render as a
     * blank where that state should be. */
    if (rows.length === 0 && offset === 0) return { kind: 'empty', reason: 'no-items' };
    /* A page shorter than asked for is the end of the catalogue. Asking again
     * would return nothing and the footer would spin on an honest "no". */
    return {
      kind: 'ready',
      products: rows,
      storeName: MASTER_STORE.name,
      hasMore: rows.length >= limit,
      nextOffset: offset + rows.length,
    };
  }

  const { data: storesData, error: storesError } = await client
    .from('stores')
    .select('id, name, is_open, prep_time_minutes, min_order_paise')
    .eq('is_active', true)
    .limit(storeLimit ?? 5);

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
   * Best *offer* of each product wins, not the lowest number in the price
   * column — see `beats`. Same product id, two shops, one card: showing both
   * would look like a bug to the customer and a tie to the analytics. The
   * `store_name` on the surviving card is the shop they would actually order
   * from, and the only one this card should be added to the basket from.
   */
  const reliabilityOf = (storeId: string) =>
    pages.find((page) => page.store.id === storeId)?.store.reliability_score;
  const best = new Map<string, CatalogueProduct>();
  for (const page of pages) {
    for (const product of page.rows) {
      const existing = best.get(product.product_id);
      if (!existing || beats(product, existing, reliabilityOf)) {
        best.set(product.product_id, product);
      }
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
 * The marketplace home feed: master catalogue + active seller listings.
 *
 * `get_master_catalogue` is ZAFF-IT's own shelf (the house store sells it since
 * 258). A seller's products live in that seller's `store_products` and are read
 * with `get_store_catalogue(store.id)`, so every seller row carries the seller's
 * real store id. The house store is skipped in the per-store loop — the master
 * call already covers its shelf — and demo stores are skipped too.
 *
 * One product sold by two shops is one card: `beats` picks the offer, and the
 * card carries the winner's store id, which is the store the cart and checkout
 * then quote. Master rows carry the house store id from the RPC since 258; if a
 * row has none yet the placeholder stays, and 258 must be applied before sellers
 * go live.
 */
async function loadMarketCatalogue(
  client: CatalogueClient,
  opts: { isCancelled: () => boolean; storeLimit: number; limit: number; offset: number },
): Promise<CatalogueResult | typeof ABORTED> {
  const { isCancelled, storeLimit, limit, offset } = opts;
  let failures = 0;
  let lastErrorMessage: string | null = null;

  const masterRes = await client.rpc('get_master_catalogue', {
    p_category_id: null,
    p_search: null,
    p_limit: limit,
    p_offset: offset,
  });
  if (isCancelled()) return ABORTED;
  const masterRows = masterRes.error ? [] : mapCatalogueRows(masterRes.data, MASTER_STORE);
  if (masterRes.error) {
    failures += 1;
    lastErrorMessage = masterRes.error.message;
  }

  type MarketStore = StoreRow & { is_house?: boolean; is_demo?: boolean };
  const { data: storesData, error: storesError } = await client
    .from('stores')
    .select('id, name, is_open, prep_time_minutes, min_order_paise, is_house, is_demo')
    .eq('is_active', true)
    .order('id')
    .limit(storeLimit);
  if (isCancelled()) return ABORTED;
  if (storesError) {
    failures += 1;
    lastErrorMessage = storesError.message;
  }
  const sellerStores = ((storesData ?? []) as MarketStore[]).filter(
    (store) => store.is_house !== true && store.is_demo !== true,
  );

  const sellerRows: CatalogueProduct[] = [];
  let sellerFullPage = false;
  for (const store of sellerStores) {
    const { data, error } = await client.rpc('get_store_catalogue', {
      p_store_id: store.id,
      p_category_id: null,
      p_search: null,
      p_limit: limit,
      p_offset: offset,
    });
    if (isCancelled()) return ABORTED;
    if (error) {
      failures += 1;
      lastErrorMessage = error.message;
      continue;
    }
    const rows = mapCatalogueRows(data, store);
    if (rows.length >= limit) sellerFullPage = true;
    sellerRows.push(...rows);
  }

  if (masterRows.length === 0 && sellerRows.length === 0 && failures > 0) {
    return { kind: 'error', ...describeFailure(lastErrorMessage ?? 'all-sources-failed') };
  }

  const best = new Map<string, CatalogueProduct>();
  for (const product of [...masterRows, ...sellerRows]) {
    const existing = best.get(product.product_id);
    if (!existing || beats(product, existing)) best.set(product.product_id, product);
  }
  const products = [...best.values()].sort(freshFirst);
  if (products.length === 0 && offset === 0) return { kind: 'empty', reason: 'no-items' };

  return {
    kind: 'ready',
    products,
    storeName:
      sellerStores.length === 0
        ? MASTER_STORE.name
        : `${sellerStores.length + 1} stores in Makrana`,
    hasMore: failures > 0 || masterRows.length >= limit || sellerFullPage,
    nextOffset: failures === 0 ? offset + limit : offset,
  };
}

/**
 * ── Choosing which shop sells the card ──────────────────────────────────────
 *
 * The card is one product sold by several shops. The question is not "who is
 * cheapest" — it is "which of these offers would a reasonable customer accept",
 * and price answers only part of it.
 *
 * The founder's rule (2026-12-09): *a shop ₹2 cheaper that arrives twenty
 * minutes later must not win.* Four rupees of saving is not worth a promise the
 * customer has to re-plan their evening around, and a shop that cancels one
 * order in five is not a better offer at any price.
 *
 * So the comparison is a score in paise, not a sort on price:
 *
 *   score = final price
 *         + minutes of promise × PAISE_PER_MINUTE
 *         + (1 − reliability) × LOW_TRUST_PENALTY_PAISE
 *
 * `PAISE_PER_MINUTE` is ₹1.50 — a *stated* exchange rate between a rupee and a
 * minute, not a discovered constant. It makes the ₹2-for-20-minutes trade a
 * loss by ₹28, and the ₹30-for-10-minutes trade a win by ₹15, which is the
 * behaviour the rule describes. Reliability is neutral (penalty 0) until a shop
 * reports a score, so today's ranking is price+time only.
 *
 * Stock is still absolute and checked *before* any of this: a sold-out listing
 * cannot deliver the promise the score is measuring, so it never represents the
 * product. That ordering is what keeps a ₹40 sold-out mango from hiding a ₹50
 * buyable one.
 */
export const PAISE_PER_MINUTE = 150;

/** A shop at reliability 0 pays this much "extra"; at 1 it pays nothing. */
export const LOW_TRUST_PENALTY_PAISE = 6000;

/** Delivery leg added to a shop's prep time when it publishes no ETA window. */
const DELIVERY_LEG_MINUTES = 15;

/**
 * A shop's promise, from prep time, when the store row has no ETA columns.
 *
 * Live `stores` has `prep_time_minutes` and no ETA (AUDIT H17), so without this
 * every shop in town scored 25–30 and the speed term was decorative. A shop
 * that takes 40 minutes to pack is not a 25–30 minute shop, and the ranking has
 * to see that.
 */
function prepEta(store: Pick<StoreRow, 'prep_time_minutes'>): { min: number; max: number } {
  const prep = Number(store.prep_time_minutes);
  if (!Number.isFinite(prep) || prep < 0) return { min: 25, max: 30 };
  return {
    min: Math.round(prep) + DELIVERY_LEG_MINUTES,
    max: Math.round(prep) + DELIVERY_LEG_MINUTES + 5,
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

/**
 * The paise cost of one offer, lower is better. Exported so the rule can be
 * tested and printed rather than inferred from a sort.
 *
 * ETA is clamped to 5…240 minutes: a corrupt `eta_max_minutes` of 100000 would
 * otherwise make every other shop look infinitely fast, and a negative one
 * would make a slow shop look free.
 */
export function offerScore(offer: {
  selling_price_paise: number;
  eta_max_minutes: number;
  reliability_score?: number | null;
}): number {
  const minutes = clamp(Number(offer.eta_max_minutes), 5, 240);
  const reliability =
    offer.reliability_score === null || offer.reliability_score === undefined
      ? 1
      : clamp(Number(offer.reliability_score), 0, 1);
  return (
    Math.max(0, Number(offer.selling_price_paise) || 0) +
    minutes * PAISE_PER_MINUTE +
    (1 - reliability) * LOW_TRUST_PENALTY_PAISE
  );
}

/**
 * Which of two listings of the same product represents it on a card.
 *
 * Exported for `home-catalogue.test.ts`; the loader is the only caller.
 */
export function beats(
  candidate: CatalogueProduct,
  incumbent: CatalogueProduct,
  reliabilityOf?: (storeId: string) => number | null | undefined,
): boolean {
  const candidateHas = candidate.available_to_sell > 0;
  const incumbentHas = incumbent.available_to_sell > 0;
  if (candidateHas !== incumbentHas) return candidateHas;

  const scoreOf = (p: CatalogueProduct) =>
    offerScore({
      selling_price_paise: p.selling_price_paise,
      eta_max_minutes: p.eta_max_minutes,
      reliability_score: reliabilityOf?.(p.store_id),
    });

  const candidateScore = scoreOf(candidate);
  const incumbentScore = scoreOf(incumbent);
  if (candidateScore !== incumbentScore) return candidateScore < incumbentScore;

  /*
   * A tie means the trade-off was exactly even. Then the plain facts break it, in
   * the order a customer would read them: cheaper first, then faster, then a
   * stable id — without the last one the survivor would depend on Map iteration
   * order and the same catalogue could render a different shop on each load.
   */
  if (candidate.selling_price_paise !== incumbent.selling_price_paise) {
    return candidate.selling_price_paise < incumbent.selling_price_paise;
  }
  if (candidate.eta_max_minutes !== incumbent.eta_max_minutes) {
    return candidate.eta_max_minutes < incumbent.eta_max_minutes;
  }
  return candidate.store_id < incumbent.store_id;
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
  primaryStore: Pick<
    StoreRow,
    'id' | 'name' | 'eta_min_minutes' | 'eta_max_minutes' | 'prep_time_minutes'
  >,
): CatalogueProduct[] {
  const rows = Array.isArray(rpcData) ? (rpcData as Array<Record<string, unknown>>) : [];

  return rows.map((row) => {
    /*
     * A row may name the store that sells it (get_master_catalogue returns the
     * house store since 258). Use that real id; the synthetic master placeholder
     * and non-UUID fallback ids must never reach cart-preview or checkout.
     */
    const rowStoreId = isRecommendationStoreId(row.store_id) ? row.store_id : null;
    const rowStoreName =
      rowStoreId !== null && typeof row.store_name === 'string' && row.store_name.trim()
        ? row.store_name.trim()
        : primaryStore.name;
    return {
      product_id: String(row.product_id),
      store_id: rowStoreId ?? primaryStore.id,
      store_name: rowStoreName,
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
      eta_min_minutes: primaryStore.eta_min_minutes ?? prepEta(primaryStore).min,
      eta_max_minutes: primaryStore.eta_max_minutes ?? prepEta(primaryStore).max,
      image_url:
        typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
      /*
       * Both RPCs have returned `brand` since 007 (store shelf) and 173 (master
       * shelf) — the client simply never read it, so thirty tiles of Tata, Amul and
       * Britannia rendered without the word that tells them apart. Empty, padded or
       * non-string values become `null`; the card draws nothing rather than a blank
       * eyebrow.
       */
      brand: typeof row.brand === 'string' && row.brand.trim() ? row.brand.trim() : null,
      /* The RPCs do not carry `dietary` yet (see `dietLookup.ts`): read it when a
       * future revision adds the column, otherwise `null` means "no mark". */
      dietary: parseDietary(row.dietary),
    };
  });
}

/** `true` when the loader gave up because a newer load started. */
export function wasAborted(result: CatalogueResult | typeof ABORTED): result is typeof ABORTED {
  return result === ABORTED;
}
