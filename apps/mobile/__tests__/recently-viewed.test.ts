/**
 * Recently-viewed list rules. The failure this pins is the one a screen hides:
 * viewing a product twice either duplicated it or pushed it down instead of to
 * the front, and the rail kept suggesting the page you were already on.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  RECENTLY_VIEWED_CAP,
  railFromRecentlyViewed,
  recordRecentlyViewed,
  type ViewedProduct,
} from '../src/features/recentlyViewed/recentlyViewed.ts';

const item = (productId: string): Omit<ViewedProduct, 'viewedAt'> => ({
  productId,
  storeId: 's1',
  name: `Product ${productId}`,
  unitLabel: '1 kg',
  sellingPricePaise: 5000,
  mrpPaise: 6000,
  imageUrl: null,
  availableToSell: 10,
});

const withView = (productId: string, viewedAt: number): ViewedProduct => ({
  ...item(productId),
  viewedAt,
});

test('a new view goes to the front', () => {
  const list = recordRecentlyViewed([], item('a'), 1000);
  assert.deepEqual(
    list.map((p) => p.productId),
    ['a'],
  );
  assert.equal(list[0].viewedAt, 1000);
});

test('re-viewing moves the product to the front without duplicating it', () => {
  let list = recordRecentlyViewed([], item('a'), 1);
  list = recordRecentlyViewed(list, item('b'), 2);
  list = recordRecentlyViewed(list, item('a'), 3);
  assert.deepEqual(
    list.map((p) => p.productId),
    ['a', 'b'],
  );
  assert.equal(list[0].viewedAt, 3);
});

test('the cap drops the oldest view, never the newest', () => {
  let list: ViewedProduct[] = [];
  for (let i = 0; i < RECENTLY_VIEWED_CAP + 5; i++) {
    list = recordRecentlyViewed(list, item(`p${i}`), i);
  }
  assert.equal(list.length, RECENTLY_VIEWED_CAP);
  assert.equal(list[0].productId, `p${RECENTLY_VIEWED_CAP + 4}`);
  assert.equal(list.at(-1)?.productId, 'p5');
});

test('the rail skips the product currently on screen and keeps order', () => {
  const list = [withView('a', 30), withView('b', 20), withView('c', 10)];
  assert.deepEqual(
    railFromRecentlyViewed(list, 'b').map((p) => p.productId),
    ['a', 'c'],
  );
});

test('the rail is empty when the only view is the current product', () => {
  assert.deepEqual(railFromRecentlyViewed([withView('a', 1)], 'a'), []);
});
