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
  | { kind: 'error'; message: string }
  | { kind: 'unconfigured' };

/**
 * Aborts quietly between network steps when a newer load has started.
 * Returning a value (rather than throwing) keeps the control flow readable.
 */
const ABORTED = Symbol('aborted');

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
 * Fetch the catalogue for the first active store.
 *
 * Cancellation: pass `isCancelled`. The loader checks it after every `await`,
 * so a superseded request cannot write anything — not products, not an error.
 * That is what closes the race described in the header.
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
  if (storesError) return { kind: 'error', message: storesError.message };

  const activeStores = (storesData ?? []) as StoreRow[];
  if (activeStores.length === 0) return { kind: 'empty', reason: 'no-store' };

  const primaryStore = activeStores[0];
  const { data: rpcData, error: rpcError } = await client.rpc('get_store_catalogue', {
    p_store_id: primaryStore.id,
    p_category_id: null,
    p_search: null,
    p_limit: limit,
    p_offset: offset,
  });

  if (isCancelled()) return ABORTED;
  if (rpcError) return { kind: 'error', message: rpcError.message };

  const products = mapCatalogueRows(rpcData, primaryStore);
  // An empty page *after* the first is the normal end of a store's catalogue,
  // not an empty shelf — the caller distinguishes them by the offset it asked for.
  if (products.length === 0 && offset === 0) return { kind: 'empty', reason: 'no-items' };

  return {
    kind: 'ready',
    products,
    storeName: primaryStore.name,
    hasMore: products.length === limit,
    nextOffset: offset + products.length,
  };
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
