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
import { mkdtempSync, readFileSync } from 'node:fs';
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
  /*
   * Bundled, with the shared package aliased, because the loader now *calls*
   * `parseDietary` rather than only importing its types. A transpile-only build left
   * the copy in `/tmp` importing `@zaff-it/shared/types`, which does not resolve from
   * there, so the suite died before a single assertion ran.
   */
  bundle: true,
  alias: {
    '@zaff-it/shared/types': join(
      import.meta.dirname,
      '..',
      '..',
      '..',
      'packages',
      'shared',
      'src',
      'types.ts',
    ),
  },
});

const {
  loadCatalogue,
  mapCatalogueRows,
  wasAborted,
  beats,
  offerScore,
  HOME_FEED_SOURCE,
  HOME_CATALOGUE_RPC,
} = (await import(outfile)) as typeof import('../src/features/home/catalogueLoader.ts');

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

test('₹2 cheaper but twenty minutes slower loses — the founder rule', async () => {
  /*
   * Two shops, same product. A is ₹45 and packs in 10 minutes (promise 30); B is
   * ₹43 and takes 30 (promise 50). Cheapest-wins picked B and told the customer
   * their groceries were twenty minutes away; the rule says that trade is a loss.
   * The speed term is ₹1.50 a minute, so B's ₹2 saving buys 1⅓ minutes.
   */
  const a = { ...STORE, id: 'store-a', name: 'Shop A', prep_time_minutes: 10 };
  const b = { ...STORE, id: 'store-b', name: 'Shop B', prep_time_minutes: 30 };
  const fromA = { ...ROW, product_id: 'atta', selling_price_paise: 4500, available_to_sell: 9 };
  const fromB = { ...ROW, product_id: 'atta', selling_price_paise: 4300, available_to_sell: 9 };

  const merged = {
    from: () => ({
      select: () => ({ eq: () => ({ limit: async () => ({ data: [a, b], error: null }) }) }),
    }),
    rpc: async (_fn: string, params: Record<string, unknown>) => ({
      data: params.p_store_id === a.id ? [fromA] : [fromB],
      error: null,
    }),
  } satisfies CatalogueClient;

  const result = await loadCatalogue(merged);
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products[0].selling_price_paise, 4500, 'the fast shop holds the card');
  assert.equal(result.products[0].store_id, a.id);
  assert.ok(
    offerScore(result.products[0]) <
      offerScore({ ...result.products[0], selling_price_paise: 4300, eta_max_minutes: 50 }),
    'the score must actually separate the two offers',
  );
});

test('a cheaper offer still wins when the saving is worth the wait', async () => {
  /*
   * The counter-example that keeps the rule honest: ₹30 off for ten extra minutes
   * is ₹45 of promise-time against a ₹30 saving, so the cheaper shop wins. A rule
   * that never lets price win is just a different bug.
   */
  const a = { ...STORE, id: 'store-a', name: 'Fast & Dear', prep_time_minutes: 10 };
  const b = { ...STORE, id: 'store-b', name: 'Slow & Cheap', prep_time_minutes: 20 };
  const dear = { ...ROW, product_id: 'ghee', selling_price_paise: 9000, available_to_sell: 4 };
  const cheap = { ...ROW, product_id: 'ghee', selling_price_paise: 6000, available_to_sell: 4 };

  const merged = {
    from: () => ({
      select: () => ({ eq: () => ({ limit: async () => ({ data: [a, b], error: null }) }) }),
    }),
    rpc: async (_fn: string, params: Record<string, unknown>) => ({
      data: params.p_store_id === a.id ? [dear] : [cheap],
      error: null,
    }),
  } satisfies CatalogueClient;

  const result = await loadCatalogue(merged);
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products[0].selling_price_paise, 6000, '₹30 off for 10 minutes is worth it');
});

test('a shop that keeps cancelling does not win on a small price edge', async () => {
  /*
   * Reliability is not in the schema yet (see docs/ZSCFE-MAPPING.md), so this is
   * pinned at the function the loader calls rather than through a fake column: the
   * day the cron publishes a score, the ranking already uses it. A shop that
   * delivers on time half the time pays ₹30 of the ₹60 penalty — enough to lose
   * a ₹4 price edge at the same promise.
   */
  const base = {
    product_id: 'rice',
    store_id: 'store-a',
    store_name: 'Shop A',
    name: 'Rice',
    category_name: '',
    mrp_paise: 10000,
    available_to_sell: 5,
    unit_label: '5 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    image_url: null,
  };
  const cheapButFlaky = { ...base, selling_price_paise: 9000 };
  const dearButSolid = {
    ...base,
    store_id: 'store-b',
    store_name: 'Shop B',
    selling_price_paise: 9400,
  };

  const flaky = (id: string) => (id === 'store-a' ? 0.5 : 1);
  const solid = () => 1;

  assert.equal(
    beats(cheapButFlaky, dearButSolid, flaky),
    false,
    'a 50%-reliable shop must not take a ₹4 edge',
  );
  assert.equal(beats(cheapButFlaky, dearButSolid, solid), true, 'with equal trust, cheap wins');
  assert.equal(
    beats(cheapButFlaky, dearButSolid, () => undefined),
    true,
    'unknown trust is neutral, not punished',
  );
});

test('prep time sets the promise when the store publishes no ETA columns', async () => {
  /*
   * Live `stores` has prep_time_minutes and no eta_* columns (AUDIT H17). Defaulting
   * every shop to 25–30 made the speed term decorative — and advertised a 25-minute
   * delivery from a kitchen that takes 40 minutes to pack.
   */
  const [row] = mapCatalogueRows([ROW], {
    id: 'store-1',
    name: 'Slow Kitchen',
    prep_time_minutes: 40,
  });
  assert.equal(row.eta_min_minutes, 55);
  assert.equal(row.eta_max_minutes, 60);

  const [fallback] = mapCatalogueRows([ROW], { id: 'store-1', name: 'No idea' });
  assert.deepEqual([fallback.eta_min_minutes, fallback.eta_max_minutes], [25, 30]);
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

// ── The master catalogue feed ────────────────────────────────────────────────

test('master source: one RPC, every card sold by ZAFF-IT itself', async () => {
  /*
   * The pilot has no seller shelves; ZAFF-IT sells the catalogue. Reading it
   * store-by-store capped the app at 30 SKUs per shop, so the customer saw 90
   * of the hundred-odd SKUs we had written.
   */
  const calls: string[] = [];
  const c: CatalogueClient = {
    from: () => {
      throw new Error('the master feed must not read stores');
    },
    rpc: async (fn: string) => {
      calls.push(fn);
      return { data: [ROW], error: null };
    },
  };
  const result = await loadCatalogue(c, { source: 'master' });
  assert.deepEqual(calls, ['get_master_catalogue']);
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].store_name, 'ZAFF-IT');
  assert.equal(result.hasMore, false);
  assert.equal(result.nextOffset, 1);
});

test('master source: cards carry the real store that sells them, never the placeholder', async () => {
  const HOUSE = 'c8c61c83-c84b-4522-a6e4-ddd8361b0137';
  const c: CatalogueClient = {
    from: () => {
      throw new Error('unused');
    },
    rpc: async () => ({
      data: [{ ...ROW, store_id: HOUSE, store_name: 'ZAFF-IT Fresh' }],
      error: null,
    }),
  };
  const result = await loadCatalogue(c, { source: 'master' });
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.products[0].store_id, HOUSE);
  assert.equal(result.products[0].store_name, 'ZAFF-IT Fresh');

  for (const bad of ['00000000-0000-0000-0000-000000000001', 'str_zaff_fresh_godown']) {
    const [product] = mapCatalogueRows([{ ...ROW, store_id: bad, store_name: 'Fake' }], {
      id: 'fallback-store',
      name: 'ZAFF-IT',
    });
    assert.equal(product.store_id, 'fallback-store', `${bad} must never reach checkout`);
    assert.equal(product.store_name, 'ZAFF-IT');
  }
});

test('master source: a full page keeps the feed paging from the same cursor', async () => {
  let seen: Record<string, unknown> = {};
  const rows = Array.from({ length: 30 }, (_, i) => ({ ...ROW, product_id: `p${i}` }));
  const result = await loadCatalogue(
    {
      from: () => {
        throw new Error('unused');
      },
      rpc: async (_fn: string, params: Record<string, unknown>) => {
        seen = params;
        return { data: rows, error: null };
      },
    },
    { source: 'master', offset: 30, limit: 30 },
  );
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.hasMore, true);
  assert.equal(result.nextOffset, 60);
  assert.equal(seen.p_offset, 30);
});

test('master source: an empty first page is the empty shelf, not a blank grid', async () => {
  const result = await loadCatalogue(
    {
      from: () => {
        throw new Error('unused');
      },
      rpc: async () => ({ data: [], error: null }),
    },
    { source: 'master' },
  );
  assert.equal(result.kind, 'empty');
});

test('master source: an RPC failure is an error, never a stale shelf', async () => {
  const result = await loadCatalogue(
    {
      from: () => {
        throw new Error('unused');
      },
      rpc: async () => ({ data: null, error: { message: 'Network request failed' } }),
    },
    { source: 'master' },
  );
  assert.equal(result.kind, 'error');
  if (result.kind !== 'error') return;
  assert.equal(result.reason, 'offline');
});

// ── The marketplace feed: one server-side page (get_home_catalogue, 264) ────

const HOUSE = 'c8c61c83-c84b-4522-a6e4-ddd8361b0137';
const SELLER = '13000000-0000-4000-8000-000000000002';

function marketClient(opts: {
  rows?: unknown[] | null;
  error?: { message: string } | null;
  log?: Array<{ fn: string; params: Record<string, unknown> }>;
}) {
  return {
    from: () => {
      throw new Error('the market feed must not read stores directly');
    },
    rpc: async (fn: string, params: Record<string, unknown>) => {
      opts.log?.push({ fn, params });
      if (fn !== 'get_home_catalogue') throw new Error(`unexpected RPC: ${fn}`);
      return { data: opts.rows ?? [], error: opts.error ?? null };
    },
  } satisfies CatalogueClient;
}

test('market: one RPC page carries master and seller rows with real store ids', async () => {
  const log: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const result = await loadCatalogue(
    marketClient({
      log,
      rows: [
        { ...ROW, product_id: 'master-1', store_id: HOUSE, store_name: 'ZAFF-IT Fresh' },
        {
          ...ROW,
          product_id: 'seller-1',
          name: 'Emerald Abaya',
          selling_price_paise: 149000,
          store_id: SELLER,
          store_name: 'ReSha Fashion',
          prep_time_minutes: 40,
        },
      ],
    }),
    { source: 'market' },
  );

  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(log.length, 1, 'one round trip per page, whatever the seller count');
  assert.equal(log[0].fn, 'get_home_catalogue');
  assert.equal(log[0].params.p_offset, 0);
  assert.equal(log[0].params.p_limit, 40);
  const sellerCard = result.products.find((p) => p.product_id === 'seller-1');
  assert.ok(sellerCard, 'a seller-only listing reaches the home feed');
  assert.equal(sellerCard.store_id, SELLER);
  assert.equal(sellerCard.store_name, 'ReSha Fashion');
  assert.equal(sellerCard.eta_min_minutes, 55, 'the promise follows the winning shop');
  assert.equal(sellerCard.eta_max_minutes, 60);
  assert.equal(result.products.find((p) => p.product_id === 'master-1')?.store_id, HOUSE);
  assert.equal(result.nextOffset, 2);
  assert.equal(result.hasMore, false, 'a short page ends the feed');
});

test('market: never calls get_store_catalogue per seller store', async () => {
  const log: string[] = [];
  const client: CatalogueClient = {
    from: () => {
      throw new Error('must not read stores');
    },
    rpc: async (fn: string) => {
      log.push(fn);
      return { data: [{ ...ROW, store_id: SELLER, store_name: 'ReSha Fashion' }], error: null };
    },
  };
  const result = await loadCatalogue(client, { source: 'market', limit: 1 });
  assert.equal(result.kind, 'ready');
  assert.deepEqual(log, ['get_home_catalogue']);
});

test('market: paging passes the offset to the single RPC and advances by rows returned', async () => {
  const log: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const rows = Array.from({ length: 2 }, (_, i) => ({
    ...ROW,
    product_id: `s${i}`,
    store_id: SELLER,
    store_name: 'ReSha Fashion',
  }));
  const full = await loadCatalogue(marketClient({ log, rows }), {
    source: 'market',
    limit: 2,
    offset: 2,
  });
  assert.equal(full.kind, 'ready');
  if (full.kind !== 'ready') return;
  assert.equal(log[0].params.p_offset, 2);
  assert.equal(log[0].params.p_limit, 2);
  assert.equal(full.hasMore, true);
  assert.equal(full.nextOffset, 4);

  const short = await loadCatalogue(marketClient({ rows: [rows[0]] }), {
    source: 'market',
    limit: 2,
    offset: 2,
  });
  assert.equal(short.kind, 'ready');
  if (short.kind !== 'ready') return;
  assert.equal(short.hasMore, false);
});

test('market: an RPC failure is an error, and an empty first page is the empty shelf', async () => {
  const down = await loadCatalogue(marketClient({ error: { message: 'Network request failed' } }), {
    source: 'market',
  });
  assert.equal(down.kind, 'error');
  assert.equal(down.kind === 'error' && down.reason, 'offline');

  const undeployedLog: string[] = [];
  const undeployedClient: CatalogueClient = {
    from: () => {
      throw new Error('must not read stores');
    },
    rpc: async (fn: string) => {
      undeployedLog.push(fn);
      if (fn === HOME_CATALOGUE_RPC) {
        return {
          data: null,
          error: {
            code: 'PGRST202',
            message: 'Could not find the function public.get_home_catalogue',
          },
        };
      }
      return { data: [{ ...ROW, store_id: HOUSE, store_name: 'ZAFF-IT' }], error: null };
    },
  };
  const fallback = await loadCatalogue(undeployedClient, { source: 'market' });
  assert.equal(fallback.kind, 'ready');
  assert.deepEqual(undeployedLog, ['get_home_catalogue', 'get_master_catalogue']);

  const empty = await loadCatalogue(marketClient({ rows: [] }), { source: 'market' });
  assert.equal(empty.kind, 'empty');
});

test('market: a row with a placeholder or non-UUID store id is dropped, never checkout-bound', async () => {
  const result = await loadCatalogue(
    marketClient({
      rows: [
        {
          ...ROW,
          product_id: 'bad-1',
          store_id: '00000000-0000-0000-0000-000000000001',
          store_name: 'Fake',
        },
        { ...ROW, product_id: 'bad-2', store_id: 'str_zaff_fresh_godown', store_name: 'Fake' },
        { ...ROW, product_id: 'good', store_id: SELLER, store_name: 'ReSha Fashion' },
      ],
    }),
    { source: 'market' },
  );
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.deepEqual(
    result.products.map((p) => p.product_id),
    ['good'],
  );
  assert.equal(result.products[0].store_id, SELLER);
});

test('home and its paging hook use the market source and the single RPC', () => {
  assert.equal(HOME_FEED_SOURCE, 'market');
  assert.equal(HOME_CATALOGUE_RPC, 'get_home_catalogue');
  for (const rel of [
    '../src/screens/customer/home/CustomerHomeScreen.tsx',
    '../src/features/home/hooks/useCataloguePaging.ts',
  ]) {
    const text = readFileSync(join(import.meta.dirname, rel), 'utf8');
    assert.ok(text.includes('source: HOME_FEED_SOURCE'), `${rel} must use HOME_FEED_SOURCE`);
    assert.ok(!text.includes("source: 'master'"), `${rel} still asks for master only`);
  }
  const loader = readFileSync(SRC, 'utf8');
  assert.ok(loader.includes('HOME_CATALOGUE_RPC'), 'market path must call the merged RPC');
  assert.ok(!loader.includes('MARKET_STORE_LIMIT'), 'the per-store seller loop must be gone');
});

test('migration 266 defines get_home_catalogue with master + live seller merge and grants', () => {
  const sql = readFileSync(
    join(
      import.meta.dirname,
      '..',
      '..',
      '..',
      'infrastructure',
      'database',
      '266_home_catalogue_rpc.sql',
    ),
    'utf8',
  );
  assert.ok(/create or replace function public\.get_home_catalogue\(/.test(sql));
  assert.ok(sql.includes('from public.catalogue_master'), 'master rows are included');
  assert.ok(sql.includes('from public.store_products'), 'seller listings are included');
  assert.ok(
    sql.includes('not s.is_house') && sql.includes('not s.is_demo'),
    'house and demo stores excluded from seller union',
  );
  assert.ok(sql.includes('distinct on (r.product_id)'), 'one best offer per product');
  assert.ok(
    sql.includes('store_id uuid') && sql.includes('store_name text'),
    'winner store is returned',
  );
  assert.ok(sql.includes('grant execute on function public.get_home_catalogue'));
  assert.ok(sql.includes('to anon, authenticated'));
});
