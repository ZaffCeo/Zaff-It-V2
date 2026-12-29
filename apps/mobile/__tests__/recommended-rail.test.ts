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
  isRecommendationStoreId,
  MASTER_CATALOGUE_STORE_ID,
  recommendationStoreId,
  shouldRequestRecommendations,
  RECOMMENDED_RAIL_LIMIT,
} from '../src/features/home/recommended.ts';
import { buildHomeShelves } from '../src/features/home/homeShelves.ts';

const STORE_A = '13000000-0000-4000-8000-000000000002';
const STORE_B = 'c8c61c83-c84b-4522-a6e4-ddd8361b0137';
const MASTER = MASTER_CATALOGUE_STORE_ID;

const product = (id: string, over: Record<string, unknown> = {}) =>
  ({
    product_id: id,
    store_id: STORE_A,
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

test('the rail is asked about the real store that owns most of the loaded products', () => {
  const products = [
    product('a', { store_id: STORE_A }),
    product('b', { store_id: STORE_B }),
    product('c', { store_id: STORE_B }),
    product('d', { store_id: STORE_B }),
  ];
  assert.equal(recommendationStoreId(products, []), STORE_B);
  assert.equal(recommendationStoreId([], []), null);
});

test('the master-catalogue placeholder id and non-UUID fallback ids are never sent', () => {
  assert.equal(isRecommendationStoreId(MASTER), false);
  assert.equal(isRecommendationStoreId('str_zaff_fresh_godown'), false);
  assert.equal(isRecommendationStoreId(''), false);
  assert.equal(isRecommendationStoreId(STORE_A), true);

  const masterFeed = [product('a', { store_id: MASTER }), product('b', { store_id: MASTER })];
  assert.equal(recommendationStoreId(masterFeed, []), null, 'no live store yet: no call');
  assert.equal(
    recommendationStoreId(masterFeed, [{ id: 'str_zaff_fresh_godown' }, { id: STORE_A }]),
    STORE_A,
    'the first real store from the live list is used for the master feed',
  );
  assert.equal(
    recommendationStoreId(masterFeed, [{ id: 'str_zaff_fresh_godown' }]),
    null,
    'fallback stores are non-UUID and never reach the RPC',
  );
  assert.equal(
    recommendationStoreId(
      [product('a', { store_id: MASTER }), product('b', { store_id: STORE_B })],
      [{ id: STORE_A }],
    ),
    STORE_B,
    'a real product store beats the store list',
  );
});

test('the RPC is requested only for a signed-in customer and a real store', () => {
  assert.equal(shouldRequestRecommendations(STORE_A, 'user-1'), true);
  assert.equal(shouldRequestRecommendations(STORE_A, null), false, 'guest');
  assert.equal(shouldRequestRecommendations(null, 'user-1'), false, 'no real store');
  assert.equal(shouldRequestRecommendations('str_zaff_fresh_godown', 'user-1'), false);
  assert.equal(shouldRequestRecommendations(MASTER, 'user-1'), false);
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
