/**
 * The product-event wrappers, without a backend.
 *
 * Each wrapper exists so a screen does not assemble a payload by hand; these tests
 * pin the mapping and the "nothing to say, say nothing" guards.
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { bufferedEvents, resetAnalyticsForTests } from '../src/core/analytics/index.ts';
import {
  trackCheckoutStarted,
  trackOrderPlaced,
  trackPaymentFailed,
} from '../src/core/analytics/productEvents.ts';

beforeEach(() => resetAnalyticsForTests());

test('checkout_started carries the count and subtotal', () => {
  trackCheckoutStarted(3, 12345);
  const [event] = bufferedEvents();
  assert.equal(event?.name, 'checkout_started');
  assert.deepEqual(event?.payload, { item_count: 3, subtotal_paise: 12345 });
});

test('an empty basket records no checkout_started', () => {
  trackCheckoutStarted(0, 0);
  assert.equal(bufferedEvents().length, 0);
});

test('order_placed carries only the item count', () => {
  trackOrderPlaced(4);
  const [event] = bufferedEvents();
  assert.equal(event?.name, 'order_placed');
  assert.deepEqual(event?.payload, { item_count: 4 });
});

test('an empty order records no order_placed', () => {
  trackOrderPlaced(0);
  assert.equal(bufferedEvents().length, 0);
});

test('payment_failed carries the reason code, not a message', () => {
  trackPaymentFailed('upi_limit');
  const [event] = bufferedEvents();
  assert.equal(event?.name, 'payment_failed');
  assert.deepEqual(event?.payload, { reason: 'upi_limit' });
});
