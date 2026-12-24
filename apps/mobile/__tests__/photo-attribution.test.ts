/**
 * A photograph and its credit are one thing.
 *
 * The bug this pins: the credit was printed in the scan's status line, and the
 * photo went into its own map. The first scan after that replaced the status line,
 * the photo stayed, and the shelf showed an Open Food Facts picture with no
 * attribution on it — CC-BY-SA requires the credit wherever the image appears.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EMPTY_PHOTOS,
  photosAfterScan,
  photosAfterUpload,
} from '../src/features/catalogue/services/photoAttribution.ts';

const CREDIT = 'Open Food Facts contributors (ODbL-1.0 / CC-BY-SA-3.0)';

test('an imported photo keeps its credit', () => {
  const state = photosAfterScan(EMPTY_PHOTOS, 'sp_off_8901719101007', {
    imageUrl: 'https://images.openfoodfacts.org/x.jpg',
    credit: CREDIT,
  });
  assert.equal(state.urls['sp_off_8901719101007'], 'https://images.openfoodfacts.org/x.jpg');
  assert.equal(state.credits['sp_off_8901719101007'], CREDIT);
});

test('a later scan elsewhere does not disturb the credit', () => {
  const first = photosAfterScan(EMPTY_PHOTOS, 'sp_off_a', {
    imageUrl: 'https://x/a.jpg',
    credit: CREDIT,
  });
  const second = photosAfterScan(first, 'sp_off_b', {
    imageUrl: 'https://x/b.jpg',
    credit: CREDIT,
  });
  assert.equal(second.credits['sp_off_a'], CREDIT, 'the first row lost its credit');
  assert.equal(second.credits['sp_off_b'], CREDIT);

  /* And the status line the credit used to live in is a separate string that this
   * module never sees — which is the whole point. */
  assert.equal(first.credits['sp_off_a'], CREDIT);
});

test('our own master row needs no credit, and clears a stale one', () => {
  const imported = photosAfterScan(EMPTY_PHOTOS, 'p1', {
    imageUrl: 'https://x/off.jpg',
    credit: CREDIT,
  });
  const curated = photosAfterScan(imported, 'p1', { imageUrl: 'https://x/ours.jpg', credit: null });
  assert.equal(curated.urls.p1, 'https://x/ours.jpg');
  assert.equal(curated.credits.p1, undefined, 'a curated photo must not be credited to OFF');
});

test("the merchant's own upload clears the credit it replaced", () => {
  const imported = photosAfterScan(EMPTY_PHOTOS, 'p1', {
    imageUrl: 'https://x/off.jpg',
    credit: CREDIT,
  });
  const own = photosAfterUpload(imported, 'p1', 'https://zise/p1.jpg');
  assert.equal(own.urls.p1, 'https://zise/p1.jpg');
  assert.equal(own.credits.p1, undefined);
});

test('a hit with no photo changes nothing', () => {
  const state = photosAfterScan(EMPTY_PHOTOS, 'p1', { imageUrl: null, credit: CREDIT });
  assert.deepEqual(state, EMPTY_PHOTOS);
  assert.equal(state, EMPTY_PHOTOS, 'no-op must not allocate a new map');
});

test('the previous state is never mutated', () => {
  const before = photosAfterScan(EMPTY_PHOTOS, 'p1', {
    imageUrl: 'https://x/a.jpg',
    credit: CREDIT,
  });
  const snapshot = JSON.stringify(before);
  photosAfterScan(before, 'p2', { imageUrl: 'https://x/b.jpg', credit: CREDIT });
  photosAfterUpload(before, 'p1', 'https://zise/p1.jpg');
  assert.equal(JSON.stringify(before), snapshot);
});
