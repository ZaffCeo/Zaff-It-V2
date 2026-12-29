/**
 * "Aapke liye" — the home rail fed by get_recommended_products().
 *
 * The RPC returns only ids (plus a snapshot name and score): no price, no stock,
 * no image. These tests pin the resolution rules that keep the rail honest:
 *
 *   - every card is a real, in-stock row of today's live catalogue;
 *   - no id repeats, and nothing already shown in a rail above it comes back;
 *   - a malformed response renders nothing instead of crashing Home;
 *   - the shelf builder counts this rail's ids in `railIds`, so the feed skips them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRecommendedRail,
  primaryStoreId,
  RECOMMENDED_RAIL_LIMIT,
} from '../src/features/home/recommended.ts';
import { buildHomeShelves } from '../src/features/home/homeShelves.ts';

const product = (id: string, over: Record<string, unknown> = {}) =>
  ({
    product_id: id,
    store_id: 's1',
    store_name: 'Store',
    name: `Product ${id}`,
    category_name: 'Groceries',
    mrp_paise: 5000,
    selling_price_paise: 4000,
    available_to_sell: 10,
    unit_label: '500 g',
    eta_min_max_minutes: 30,
    ...over,
  }) as never;

const row = (id: string) => ({ product_id: id, score: 3, repeat_purchase: true });

test('the rail is asked about the store that owns most of the loaded products', () => {
  const products = [
    product('a', { store_id: 's1' }),
    product('b', { store_id: 's2' }),
    product('c', { store_id: 's2' }),
    product('d', { store_id: 's2' }),
  ];
  assert.equal(primaryStoreId(products), 's2');
  assert.equal(primaryStoreId([]), null);
});

test('recommendations resolve against the live catalogue, in server order', () => {
  const products = [product('milk'), product('bread'), product('atta')];
  const rail = buildRecommendedRail([row('atta'), row('milk'), row('ghost')], products, new Set());
  assert.deepEqual(
    rail.map((p) => p.product_id),
    ['atta', 'milk'],
    'unknown ids drop out and the server ranking is kept',
  );
  assert.equal(rail[0], products[2], 'the card is the live catalogue row, not the RPC snapshot');
});

test('sold-out, excluded and duplicate ids never enter the rail', () => {
  const products = [product('milk'), product('bread'), product('atta', { available_to_sell: 0 })];
  const rail = buildRecommendedRail(
    [row('milk'), row('milk'), row('atta'), row('bread')],
    products,
    new Set(['bread']),
  );
  assert.deepEqual(
    rail.map((p) => p.product_id),
    ['milk'],
  );
});

test('the rail is capped at its limit', () => {
  const products = Array.from({ length: 12 }, (_, i) => product(`p${i}`));
  const rail = buildRecommendedRail(
    products.map((p) => row((p as { product_id: string }).product_id)),
    products,
    new Set(),
  );
  assert.equal(rail.length, RECOMMENDED_RAIL_LIMIT);
});

test('a malformed or empty response renders nothing, not a crash', () => {
  const products = [product('milk')];
  for (const bad of [null, undefined, {}, 'nope', 42, [], [null, 5, { product_id: 7 }, {}]]) {
    assert.deepEqual(buildRecommendedRail(bad, products, new Set()), []);
  }
});

test('the feed below skips products already on the Aapke liye rail', () => {
  const products = [
    product('milk', { category_name: 'Dairy' }),
    product('bread', { category_name: 'Dairy' }),
    product('chips', { category_name: 'Snacks' }),
  ];
  const recommended = [products[1]];
  const shelves = buildHomeShelves({
    products,
    breakfastProducts: [],
    buyAgainProducts: [],
    freshRail: { items: [] },
    recommendedProducts: recommended,
    recentlyViewed: [{ productId: 'bread' }],
  });
  assert.ok(shelves.railIds.has('bread'), 'recommended id must be in railIds');
  assert.ok(
    !shelves.recentlyViewedProducts.some((p) => p.product_id === 'bread'),
    'Recently viewed must not repeat the recommended card',
  );
});
