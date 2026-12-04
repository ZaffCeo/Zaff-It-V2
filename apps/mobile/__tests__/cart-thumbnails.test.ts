/**
 * Test for the thumbnail recency track (`cartThumbnails.ts`).
 *
 * The track is the one piece of this feature that is *data*, not motion: if it
 * is wrong the pill shows the wrong products, or the same product twice, or a
 * product the user already removed. So it is tested directly rather than through
 * a rendered pill.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  THUMBNAIL_LIMIT,
  pruneToCart,
  resolveThumbnails,
  seedRecency,
  touchProduct,
} from '../src/components/nav/cartThumbnails.ts';
import type { CartItem } from '../src/store/useAppStore.ts';

function item(productId: string, overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId,
    storeId: 'store-1',
    storeName: 'Zaff Fresh',
    name: productId,
    unitLabel: '1 kg',
    unitPricePaise: 1000,
    mrpPaise: 1200,
    quantity: 1,
    imageUrl: null,
    ...overrides,
  };
}

test('a new product goes to the front of the track', () => {
  let track: string[] = [];
  track = touchProduct(track, 'milk');
  assert.deepEqual(track, ['milk']);
  track = touchProduct(track, 'tomato');
  assert.deepEqual(track, ['tomato', 'milk']);
});

test('adding a fourth product drops the oldest', () => {
  let track: string[] = [];
  for (const id of ['milk', 'tomato', 'banana', 'apple']) track = touchProduct(track, id);
  assert.deepEqual(track, ['apple', 'banana', 'tomato']);
  assert.equal(track.length, THUMBNAIL_LIMIT);
});

test('a quantity update moves an existing product to the front without duplicating', () => {
  let track = ['banana', 'tomato', 'milk']; // banana newest
  track = touchProduct(track, 'milk'); // bump milk
  assert.deepEqual(track, ['milk', 'banana', 'tomato']);
  assert.equal(new Set(track).size, track.length, 'no duplicate ids');
});

test('an empty product id is ignored rather than pushed as a blank slot', () => {
  assert.deepEqual(touchProduct(['milk'], ''), ['milk']);
});

test('removed products are pruned and the next one moves up', () => {
  const track = ['apple', 'banana', 'tomato'];
  const cart = [item('banana'), item('tomato'), item('milk')];
  // apple is gone from the basket; milk is in the basket but was never touched.
  assert.deepEqual(pruneToCart(track, cart), ['banana', 'tomato']);
});

test('fewer products means fewer thumbnails', () => {
  const entries = resolveThumbnails(['banana'], [item('banana')]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].productId, 'banana');
});

test('resolved entries carry the data the pill renders', () => {
  const entries = resolveThumbnails(
    ['milk', 'banana'],
    [item('banana', { name: 'Robusta Banana', quantity: 3 }), item('milk', { imageUrl: 'https://x/milk.png' })],
  );
  assert.deepEqual(entries, [
    { productId: 'milk', name: 'milk', imageUrl: 'https://x/milk.png', quantity: 1 },
    { productId: 'banana', name: 'Robusta Banana', imageUrl: null, quantity: 3 },
  ]);
});

test('seeding restores a full basket newest-first from the basket order', () => {
  const cart = [item('a'), item('b'), item('c'), item('d')];
  assert.deepEqual(seedRecency(cart), ['d', 'c', 'b']);
});

test('seeding an empty basket yields an empty track', () => {
  assert.deepEqual(seedRecency([]), []);
});

test('a removed line never leaves a stale thumbnail behind', () => {
  // Simulates: add milk, tomato; remove milk entirely (quantity 0 filtered out).
  let track = touchProduct(touchProduct([], 'milk'), 'tomato'); // ['tomato','milk']
  const cartAfterRemoval = [item('tomato', { quantity: 1 })];
  const entries = resolveThumbnails(track, cartAfterRemoval);
  assert.deepEqual(entries.map((e) => e.productId), ['tomato']);

  // And touching again after the removal keeps the track consistent.
  track = touchProduct(pruneToCart(track, cartAfterRemoval), 'tomato');
  assert.deepEqual(track, ['tomato']);
});

test('touching a product that left the basket re-adds it cleanly', () => {
  const track = touchProduct(['tomato', 'milk'], 'apple');
  assert.deepEqual(track, ['apple', 'tomato', 'milk']);
});
