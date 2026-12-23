/**
 * Two lists that must agree — now in the same file, with a test.
 *
 * `OrdersAndSupportScreen` used to carry its own `canCancelOrder`, five statuses
 * long, while `orderTransitions.ts` said seven were cancellable. Nothing failed:
 * the screen simply hid "Cancel" for an order that was `ready_for_pickup` or
 * `rider_assigned` — the exact moment a customer is most likely to want it — and
 * no test could see either list disagree.
 *
 * The fix separates the two questions instead of merging them: staff may cancel
 * more than a customer may, on purpose. These tests hold the relationship, not
 * the numbers alone.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CANCELLABLE_FROM,
  CUSTOMER_CANCELLABLE_FROM,
  ORDER_TRANSITIONS,
  canCancel,
  canCustomerCancel,
  isClosed,
} from '../src/features/orders/logic/orderTransitions.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

test('the customer may cancel a subset of what staff may cancel', () => {
  for (const status of CUSTOMER_CANCELLABLE_FROM) {
    assert.ok(
      CANCELLABLE_FROM.includes(status),
      `${status} is customer-cancellable but not staff-cancellable`,
    );
  }
});

test('the customer list is narrower, not a copy', () => {
  assert.ok(
    CUSTOMER_CANCELLABLE_FROM.length < CANCELLABLE_FROM.length,
    'if a customer may cancel everything staff may, the second list has no reason to exist',
  );
  assert.equal(canCustomerCancel('ready_for_pickup'), false);
  assert.equal(canCancel('ready_for_pickup'), true, 'staff recover a bag that is already picked');
  assert.equal(canCustomerCancel('rider_assigned'), false);
});

test('every customer-cancellable status actually has a cancel transition', () => {
  for (const status of CUSTOMER_CANCELLABLE_FROM) {
    assert.ok(
      ORDER_TRANSITIONS[status].includes('cancelled'),
      `${status} is offered to the customer but the machine cannot leave it for 'cancelled'`,
    );
  }
});

test('nothing closed is offered to the customer', () => {
  for (const status of CUSTOMER_CANCELLABLE_FROM) {
    assert.equal(
      isClosed(status),
      false,
      `${status} is closed, but the customer is offered cancel`,
    );
  }
});

test('no screen keeps its own cancellable list', () => {
  const screen = readFileSync(
    join(SRC, 'screens/customer/orders/OrdersAndSupportScreen.tsx'),
    'utf8',
  );
  assert.ok(
    screen.includes('canCustomerCancel'),
    'the orders screen must ask the machine, not decide for itself',
  );
  assert.ok(
    !/canCancelOrder/.test(screen),
    'a local canCancelOrder is exactly the duplicate this replaces',
  );
});
