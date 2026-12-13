/**
 * The delivery rule, pinned at every boundary.
 *
 * The interesting rupees are 198/199 and 298/299 — one paisa either side of a
 * step. A single `>` where a `>=` belongs would pass a happy-path test and fail at
 * a Makrana doorstep.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  deliveryFeePaise,
  orderTotal,
  qualifiesForFreeDelivery,
  spendToNextDeliveryStepPaise,
} from '../src/pricing/deliveryFee.ts';

test('below ₹199 the charge is ₹30', () => {
  assert.equal(deliveryFeePaise(0), 3_000);
  assert.equal(deliveryFeePaise(10_000), 3_000); // ₹100
  assert.equal(deliveryFeePaise(19_899), 3_000); // ₹198.99
});

test('₹199 starts the ₹15 step', () => {
  assert.equal(deliveryFeePaise(19_900), 1_500);
  assert.equal(deliveryFeePaise(25_000), 1_500);
  assert.equal(deliveryFeePaise(29_899), 1_500); // ₹298.99
});

test('₹299 is free, and stays free above it', () => {
  assert.equal(deliveryFeePaise(29_900), 0);
  assert.equal(deliveryFeePaise(5_00_000), 0);
});

test('a broken cart never becomes a credit', () => {
  assert.equal(deliveryFeePaise(-500), 3_000);
  assert.equal(deliveryFeePaise(Number.NaN), 3_000);
});

test('the next step tells the shopper what is left, and stops saying zero', () => {
  assert.equal(spendToNextDeliveryStepPaise(15_000), 4_900); // ₹150 → ₹199
  assert.equal(spendToNextDeliveryStepPaise(19_900), 10_000); // ₹199 → ₹299
  assert.equal(spendToNextDeliveryStepPaise(29_900), null); // already free
});

test('free delivery is never claimed on an empty cart', () => {
  assert.equal(qualifiesForFreeDelivery(29_900), true);
  assert.equal(qualifiesForFreeDelivery(0), false);
});

test('the total is cart plus delivery, with tax explicitly zero', () => {
  const total = orderTotal(25_000);
  assert.deepEqual(total, {
    cartPaise: 25_000,
    deliveryPaise: 1_500,
    taxPaise: 0,
    totalPaise: 26_500,
  });
});
