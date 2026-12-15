/**
 * The mapper is the only thing standing between OFF's messy rows and a customer's
 * screen. Every rule below is a promise the rail makes: a tile always has a name
 * and a picture, always over https, never twice, never more than six.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  mapOpenFoodFactsResults,
  mapSearchALiciousResults,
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

test('search-a-licious hits map: array brands, xx: prefix stripped, hits not products', () => {
  /* Shape copied from a live 200 response to /search?q=maggi noodles. */
  const out = mapSearchALiciousResults(
    {
      hits: [
        {
          code: '8901058022193',
          brands: ['xx:maggi'],
          quantity: '70g',
          product_name: 'Maggi Noodles',
          image_front_url:
            'https://images.openfoodfacts.org/images/products/890/106/302/0837/front_en.12.400.jpg',
          image_front_small_url:
            'https://images.openfoodfacts.org/images/products/890/105/802/2193/front_en.9.200.jpg',
        },
        { code: '1', brands: ['xx:maggi'], product_name: 'Maggi Noodles' },
      ],
    },
    6,
    'maggi noodles',
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].brand, 'maggi');
  assert.equal(out[0].unit, '70g');
  /* The 400 px photo is chosen over the 200 px one: same picture, but the small
   * one goes soft on a 3x card. */
  assert.ok(out[0].imageUrl.endsWith('.400.jpg'), out[0].imageUrl);
});

test('a malformed search-a-licious body is empty, not a throw', () => {
  assert.deepEqual(mapSearchALiciousResults(null, 6), []);
  assert.deepEqual(mapSearchALiciousResults({ products: [] }, 6), []);
});
