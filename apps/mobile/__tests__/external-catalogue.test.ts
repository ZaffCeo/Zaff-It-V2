/**
 * The mapper is the only thing standing between OFF's messy rows and a customer's
 * screen. Every rule below is a promise the rail makes: a tile always has a name
 * and a picture, always over https, never twice, never more than six.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  mapOpenFoodFactsResults,
  normaliseQuery,
} from '../../../supabase/functions/_shared/externalCatalogue.ts';

const row = (over: Record<string, unknown> = {}) => ({
  code: '8901058000906',
  product_name: 'Maggi 2-Minute Noodles',
  brands: 'Nestlé',
  quantity: '70 g',
  image_front_url: 'https://images.openfoodfacts.org/a.400.jpg',
  ...over,
});

test('normaliseQuery collapses case, accents, punctuation and length', () => {
  assert.equal(normaliseQuery('  Nestlé’s  MAGGI!! '), 'nestles maggi');
  assert.equal(normaliseQuery('x'.repeat(200)).length, 80);
  assert.equal(normaliseQuery('   '), '');
});

test('a row without a name or an image is not a candidate', () => {
  const out = mapOpenFoodFactsResults(
    [row({ product_name: '' }), row({ image_front_url: undefined }), row()],
    6,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'Maggi 2-Minute Noodles');
});

test('an http image is refused: the app is https-only', () => {
  const out = mapOpenFoodFactsResults([row({ image_front_url: 'http://x/y.jpg' })], 6);
  assert.deepEqual(out, []);
});

test('duplicate names collapse to the first row', () => {
  const out = mapOpenFoodFactsResults(
    [row(), row({ code: '2', product_name: 'maggi 2-minute noodles' })],
    6,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].unit, '70 g');
});

test('the limit holds even when OFF sends more', () => {
  const rows = Array.from({ length: 20 }, (_, i) => row({ product_name: `Item ${i}` }));
  assert.equal(mapOpenFoodFactsResults(rows, 6).length, 6);
});

test('branches, missing quantity and non-array payloads are tolerated', () => {
  const out = mapOpenFoodFactsResults([row({ quantity: undefined, brands: undefined })], 6);
  assert.equal(out[0].unit, null);
  assert.equal(out[0].brand, null);
  assert.deepEqual(mapOpenFoodFactsResults(null, 6), []);
});

test('a name that only repeats the query is not a candidate', () => {
  /* Measured: OFF returns a product literally named "maggi" first for this query. */
  const out = mapOpenFoodFactsResults(
    [row({ product_name: 'maggi' }), row({ product_name: 'Maggi 2-Minute Noodles' })],
    6,
    'maggi noodles',
  );
  assert.deepEqual(
    out.map((i) => i.name),
    ['Maggi 2-Minute Noodles'],
  );
});
