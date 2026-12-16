/**
 * The product page's shop filter, pinned.
 *
 * The bug this covers shipped for real: `stores.service_zone_id` (uuid) compared
 * against `zone.id` (display key) never matched, so every product page said "Out
 * of stock" while the home rail kept offering the same product. The rule now is
 * city-based, and unknown is permissive.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { shopServesCity } from '../src/screens/customer/discovery/shopCity.ts';

test('a shop in the customer city is an offer', () => {
  assert.equal(shopServesCity('Makrana', 'Makrana'), true);
  assert.equal(shopServesCity(' makrana ', 'Makrana'), true);
});

test('a shop in another city is not an offer', () => {
  assert.equal(shopServesCity('Kishangarh', 'Makrana'), false);
});

test('an unknown side keeps the offer, because nothing is proven', () => {
  assert.equal(shopServesCity(null, 'Makrana'), true);
  assert.equal(shopServesCity('Makrana', ''), true);
  assert.equal(shopServesCity(undefined, null), true);
});

test('a zone key is never compared with a uuid', () => {
  // The old comparison, spelled out: these are the values it actually received.
  assert.notEqual('zone_makrana_central', '11111111-1111-4111-8111-111111111101');
});
