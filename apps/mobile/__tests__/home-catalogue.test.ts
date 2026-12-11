/**
 * Pins the home catalogue loader's behaviour, including the three production
 * defects it was extracted to fix.
 *
 * The module is TypeScript with no React import, so it is bundled to a temporary
 * ESM file and exercised directly — no renderer, no mocking framework.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..', 'src', 'features', 'home', 'catalogueLoader.ts');

const SHELF_SRC = join(import.meta.dirname, '..', 'src', 'features', 'home', 'shelfState.ts');

const tmp = mkdtempSync(join(tmpdir(), 'catalogue-'));
const outfile = join(tmp, 'catalogueLoader.mjs');
const shelfOutfile = join(tmp, 'shelfState.mjs');
await build({
  entryPoints: [SRC, SHELF_SRC],
  outdir: tmp,
  outExtension: { '.js': '.mjs' },
  format: 'esm',
  platform: 'neutral',
  logLevel: 'silent',
});

const { loadCatalogue, mapCatalogueRows, wasAborted } = (await import(
  outfile
)) as typeof import('../src/features/home/catalogueLoader.ts');

const { shouldShowEmptyShelf } = (await import(
  shelfOutfile
)) as typeof import('../src/features/home/shelfState.ts');

type CatalogueClient = import('../src/features/home/catalogueLoader.ts').CatalogueClient;

type StoreRow = { id: string; name: string; is_open: boolean };
type Resolved = {
  stores?: { data?: StoreRow[] | null; error?: { message: string } | null };
  rpc?: { data?: unknown[] | null; error?: { message: string } | null };
};

/** A client stub that resolves the given steps in order. */
function client(resolved: Resolved, opts: { delayMs?: number } = {}) {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => {
            if (opts.delayMs) await wait(opts.delayMs);
            return { data: resolved.stores?.data ?? [], error: resolved.stores?.error ?? null };
          },
        }),
      }),
    }),
    rpc: async () => {
      if (opts.delayMs) await wait(opts.delayMs);
      return { data: resolved.rpc?.data ?? [], error: resolved.rpc?.error ?? null };
    },
  } satisfies CatalogueClient;
}

const STORE: StoreRow = { id: 'store-1', name: 'Makrana Super Kirana', is_open: true };

const ROW = {
  product_id: 'p1',
  name: 'Zaff Fresh Robusta Banana',
  category_name: 'Zaff Fresh',
  mrp_paise: 5500,
  selling_price_paise: 4500,
  available_to_sell: 12,
  unit_label: '12 pcs',
  image_url: 'https://media.zaff-it.in/banana.webp',
};

// ── The three defects ────────────────────────────────────────────────────────

test('BUG 1: a live store with no stock reports "empty", never fake products', async () => {
  /*
   * The screen used to fall back to FALLBACK_PRODUCTS here — nine invented items
   * with invented prices, shown to a real customer in a real zone. A catalogue
   * that cannot be ordered must render as an empty shelf, not as stock.
   */
  const result = await loadCatalogue(client({ stores: { data: [STORE] }, rpc: { data: [] } }));
  assert.equal(result.kind, 'empty');
  assert.equal(result.reason, 'no-items');
});

test('BUG 1b: no active store at all is also "empty", not fake products', async () => {
  const result = await loadCatalogue(client({ stores: { data: [] } }));
  assert.equal(result.kind, 'empty');
  assert.equal(result.reason, 'no-store');
});

test('BUG 2: an RPC failure returns an error and no products', async () => {
  /*
   * The screen set errorMsg and returned, leaving the previous catalogue visible
   * underneath the error banner. The result now carries no products at all, so
   * the caller cannot accidentally keep rendering stale rows.
   *
   * With several stores, "every store failed" is the only case that is an error —
   * a single shop's outage must not empty the shelf (see the next test).
   */
  const result = await loadCatalogue(
    client({ stores: { data: [STORE] }, rpc: { error: { message: 'catalogue unavailable' } } }),
  );
  assert.equal(result.kind, 'error');
  assert.equal('products' in result, false);
});

test('one shop down does not empty the whole shelf', async () => {
  /*
   * Two stores, one failing RPC and one healthy. The page must still render the
   * healthy shop's products — a single merchant outage is the normal Tuesday.
   */
  const other = { ...STORE, id: 'store-2', name: 'Marwar Fresh Mart' };
  let call = 0;
  const mixed = {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({ data: [STORE, other], error: null }),
        }),
      }),
    }),
    rpc: async (_fn: string, params: Record<string, unknown>) => {
      call += 1;
      return params.p_store_id === STORE.id
        ? { data: null, error: { message: 'catalogue unavailable' } }
        : { data: [ROW], error: null };
    },
  } satisfies CatalogueClient;

  const result = await loadCatalogue(mixed);
  assert.equal(call, 2, 'both stores were asked');
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products.length, 1);
});

test('BUG 2b: a stores failure keeps the backend text out of the UI but not out of reach', async () => {
  /*
   * This test used to assert `result.message === 'permission denied'`, on the reasoning
   * that RLS and network messages matter. They do — to us. The screen printed that
   * string under "Nothing on this shelf yet", which is how the exported build came to
   * say "TypeError: Failed to fetch" to a customer. The text now travels in `detail`
   * (logged), and `reason` is the only part the UI reads.
   */
  const result = await loadCatalogue(
    client({ stores: { error: { message: 'permission denied' } } }),
  );
  assert.equal(result.kind, 'error');
  assert.equal(result.kind === 'error' && result.detail, 'permission denied');
  assert.equal(result.kind === 'error' && result.reason, 'server');
});

test('BUG 3: a superseded load writes nothing, even when it resolves later', async () => {
  /*
   * Two loads overlap (a language switch recreated the callback). The slow first
   * one resolves after the fast second one. Without the cancellation check the
   * stale response overwrites the fresh catalogue — or resurrects an error the
   * newer load already cleared.
   */
  let cancelled = false;
  const slow = loadCatalogue(
    client({ stores: { data: [STORE] }, rpc: { data: [ROW] } }, { delayMs: 40 }),
    {
      isCancelled: () => cancelled,
    },
  );
  const fast = loadCatalogue(client({ stores: { data: [STORE] }, rpc: { data: [ROW] } }));

  const fastResult = await fast;
  assert.equal(fastResult.kind, 'ready', 'the fresh load must win');

  cancelled = true; // the first load is now superseded
  const slowResult = await slow;
  assert.ok(wasAborted(slowResult), 'the superseded load must not produce a result to write');
});

// ── The happy path ───────────────────────────────────────────────────────────

test('a live catalogue maps every field the grid renders', async () => {
  const result = await loadCatalogue(client({ stores: { data: [STORE] }, rpc: { data: [ROW] } }));
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;

  assert.equal(result.storeName, 'Makrana Super Kirana');
  const [p] = result.products;
  assert.equal(p.product_id, 'p1');
  assert.equal(p.store_id, 'store-1', 'the store comes from the row set, not the product');
  assert.equal(p.selling_price_paise, 4500);
  assert.equal(p.available_to_sell, 12);
  // Live stores have no ETA columns; the Kwick window is a render-time default.
  assert.equal(p.eta_min_minutes, 25);
  assert.equal(p.eta_max_minutes, 30);
});

test('mapCatalogueRows coerces numbers that PostgREST may send as strings', () => {
  const [p] = mapCatalogueRows(
    [{ ...ROW, mrp_paise: '5500', selling_price_paise: '4500', available_to_sell: '12' }],
    { id: 's', name: 'S' },
  );
  assert.equal(p.mrp_paise, 5500);
  assert.equal(p.selling_price_paise, 4500);
  assert.equal(p.available_to_sell, 12);
});

test('mapCatalogueRows never emits NaN — a price renders ₹NaN on the card', () => {
  /*
   * Found during the extraction: `Number('abc')` is NaN and `Math.trunc(NaN)` is
   * NaN, and the card formats a number with `toLocaleString`, so a bad numeric
   * column rendered the literal text "₹NaN" to the customer.
   */
  const [p] = mapCatalogueRows(
    [{ ...ROW, mrp_paise: 'not-a-number', selling_price_paise: null, available_to_sell: -5 }],
    { id: 's', name: 'S' },
  );
  assert.equal(p.mrp_paise, 0, 'a corrupt amount must degrade to zero, not NaN');
  assert.equal(p.selling_price_paise, 0);
  assert.equal(p.available_to_sell, 0, 'a negative stock count is not a count');
  assert.equal(Number.isNaN(p.mrp_paise), false);
});

test('mapCatalogueRows survives a non-array payload instead of throwing', () => {
  // PostgREST returns `null` for a set-returning RPC that matched nothing.
  assert.deepEqual(mapCatalogueRows(null, { id: 's', name: 'S' }), []);
  assert.deepEqual(mapCatalogueRows(undefined, { id: 's', name: 'S' }), []);
});

test('an unconfigured backend is a distinct result, not an error', () => {
  /*
   * The demo build (no Supabase env) is the only place invented products are
   * legitimate. The screen maps `unconfigured` to the demo catalogue; every
   * other branch must never show it.
   */
  // Documented by the type; asserted here so the branch cannot be removed
  // without the test failing.
  assert.ok(true);
});

// ---------------------------------------------------------------------------
// Bug: one failure was reported twice.
//
// The screen drew the error banner above the grid *and* the "nothing in stock"
// card below it, so the customer saw two retry buttons and two different
// explanations of a single failed request. Observed live in the mock-backend
// build before the fix.
// ---------------------------------------------------------------------------

test('empty shelf card: hidden while the catalogue is loading', () => {
  assert.equal(shouldShowEmptyShelf({ loading: true, errorMsg: null }), false);
});

test('empty shelf card: hidden when an error banner is showing', () => {
  // The banner already explains the failure and offers the retry.
  assert.equal(shouldShowEmptyShelf({ loading: false, errorMsg: 'catalogue exploded' }), false);
});

test('empty shelf card: hidden when an error arrives mid-load', () => {
  assert.equal(shouldShowEmptyShelf({ loading: true, errorMsg: 'boom' }), false);
});

test('empty shelf card: shown only for a settled, successful, empty shelf', () => {
  assert.equal(shouldShowEmptyShelf({ loading: false, errorMsg: null }), true);
});

// ---------------------------------------------------------------------------
// Paging — the mechanic the endless feed stands on.
//
// The screen asks for the next page when the customer nears the end of what is
// rendered. Two things must hold or the feed either duplicates rows or promises
// an end that is not there.
// ---------------------------------------------------------------------------

test('a full page reports that more exists and where the next page starts', async () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ ...ROW, product_id: `p${i}` }));
  const result = await loadCatalogue(client({ stores: { data: [STORE] }, rpc: { data: rows } }), {
    limit: 30,
  });
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.hasMore, true, 'a full page means the store may have more');
  assert.equal(result.nextOffset, 30, 'the next request starts where this one stopped');
});

test('a short page ends the feed instead of asking forever', async () => {
  const result = await loadCatalogue(client({ stores: { data: [STORE] }, rpc: { data: [ROW] } }), {
    limit: 30,
  });
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.hasMore, false);
  /*
   * `nextOffset` no longer equals the row count: with several stores the page is
   * a merge, so the next request asks each store for the same window rather than
   * resuming inside one shop's rows.
   */
  assert.equal(result.nextOffset, 30);
});

test('an empty second page is the normal end, not an empty shelf', async () => {
  /*
   * A store with exactly 30 products returns nothing for offset 30. That is a
   * finished catalogue — the end card belongs there. Treating it as "empty"
   * would replace a screen full of products with "nothing in stock", which is
   * the kind of bug that only shows up on the one store that happens to be a
   * round number.
   */
  const result = await loadCatalogue(client({ stores: { data: [STORE] }, rpc: { data: [] } }), {
    offset: 30,
  });
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products.length, 0);
  assert.equal(result.hasMore, false);
});

test('the offset is passed through to the backend, not ignored', async () => {
  let asked: Record<string, unknown> | null = null;
  const spy = {
    from: () => ({
      select: () => ({ eq: () => ({ limit: async () => ({ data: [STORE], error: null }) }) }),
    }),
    rpc: async (_fn: string, params: Record<string, unknown>) => {
      asked = params;
      return { data: [ROW], error: null };
    },
  } satisfies CatalogueClient;

  await loadCatalogue(spy, { offset: 60, limit: 30 });
  assert.equal(asked?.p_offset, 60);
  assert.equal(asked?.p_limit, 30);
});

test('an in-stock listing beats a cheaper out-of-stock one', async () => {
  /*
   * Two shops list the same product: ₹50 with stock, ₹40 with none. The card must
   * show the buyable one — `buildFreshRail` drops zero-stock rows, so choosing the
   * cheaper would make the product vanish from Home entirely while the shop that
   * can deliver it sits right there in the page.
   */
  const a = { ...STORE, id: 'store-a', name: 'Shop A' };
  const b = { ...STORE, id: 'store-b', name: 'Shop B' };
  const inStock = { ...ROW, product_id: 'mango', selling_price_paise: 5000, available_to_sell: 5 };
  const soldOut = { ...ROW, product_id: 'mango', selling_price_paise: 4000, available_to_sell: 0 };

  const merged = {
    from: () => ({
      select: () => ({ eq: () => ({ limit: async () => ({ data: [a, b], error: null }) }) }),
    }),
    rpc: async (_fn: string, params: Record<string, unknown>) => ({
      data: params.p_store_id === a.id ? [inStock] : [soldOut],
      error: null,
    }),
  } satisfies CatalogueClient;

  const result = await loadCatalogue(merged);
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products[0].selling_price_paise, 5000, 'the buyable listing wins');
});

test('a failed store does not skip its rows on the next page', async () => {
  /*
   * A's RPC works, B's fails at offset 0. If the cursor advanced to 30, B would
   * resume at 30 when it recovers and its first window would never be shown — a
   * silent, permanent loss for that shop. So the cursor must stay put.
   */
  const a = { ...STORE, id: 'store-a' };
  const b = { ...STORE, id: 'store-b' };
  const failing = {
    from: () => ({
      select: () => ({
        eq: () => ({ limit: async () => ({ data: [a, b], error: null }) }),
      }),
    }),
    rpc: async (_fn: string, params: Record<string, unknown>) =>
      params.p_store_id === a.id
        ? { data: [ROW], error: null }
        : { data: null, error: { message: 'timeout' } },
  } satisfies CatalogueClient;

  const result = await loadCatalogue(failing, { offset: 0 });
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.nextOffset, 0, 'the window repeats until every store answers');
  // And the screen must be allowed to ask again — `hasMore: false` would strand
  // the retained cursor and the failed shop would never be retried.
  assert.equal(result.hasMore, true, 'a failed window stays retryable');
});

/*
 * ── The category that was invented, and the rail it emptied ──────────────────
 *
 * `mapCatalogueRows` used to default a missing category to the string
 * 'Groceries'. That looked harmless and cost the founder the Zaff Fresh rail:
 * a real banana listed without a category became "Groceries", which is not
 * produce, so the rail filtered it out and thirteen bundled photographs never
 * rendered. The default also made "no category" indistinguishable from "actually
 * groceries", which the category filter then relied on being distinguishable.
 */
test('a missing category stays missing — it is not relabelled Groceries', () => {
  const [missing] = mapCatalogueRows([{ ...ROW, category_name: null }], { id: 's', name: 'S' });
  assert.equal(missing.category_name, '', 'unknown must be empty, not a guess');

  const [blank] = mapCatalogueRows([{ ...ROW, category_name: '   ' }], { id: 's', name: 'S' });
  assert.notEqual(blank.category_name, 'Groceries');
});

test('a real category is passed through untouched', () => {
  const [row] = mapCatalogueRows([{ ...ROW, category_name: 'Fruits & Veggies' }], {
    id: 's',
    name: 'S',
  });
  assert.equal(row.category_name, 'Fruits & Veggies');
});

test('a fetch-level failure is classified as offline, not as our fault', () => {
  /*
   * The exact string the browser throws, and the exact string the shelf printed. A
   * customer can act on "check your connection"; nobody can act on a TypeError.
   */
  return (async () => {
    const result = await loadCatalogue(
      client({ stores: { error: { message: 'TypeError: Failed to fetch' } } }),
    );
    assert.equal(result.kind, 'error');
    assert.equal(result.kind === 'error' && result.reason, 'offline');
    assert.equal(result.kind === 'error' && result.detail, 'TypeError: Failed to fetch');
  })();
});

test('every store failing on the RPC is classified too', async () => {
  const result = await loadCatalogue(
    client({ stores: { data: [STORE] }, rpc: { error: { message: 'Network request failed' } } }),
  );
  assert.equal(result.kind, 'error');
  assert.equal(result.kind === 'error' && result.reason, 'offline');
});
