/**
 * The state machine's two obligations: it must match the database, and it must not
 * invent moves that would put money and fulfilment out of step.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ORDER_STATUSES,
  ORDER_TRANSITIONS,
  canCancel,
  canTransition,
  isClosed,
  isTerminal,
  type OrderStatus,
} from '../src/features/orders/logic/orderTransitions.ts';

const DB_DIR = new URL('../../../infrastructure/database', import.meta.url).pathname;

/** Read the `orders.status` CHECK constraint straight out of the migrations. */
function statusesFromDatabase(): string[] {
  for (const file of readdirSync(DB_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync(join(DB_DIR, file), 'utf8');
    const match = sql.match(
      /status TEXT NOT NULL DEFAULT 'created' CHECK \(\s*status IN \(([\s\S]*?)\)\s*\)/,
    );
    if (match) {
      return [...match[1]!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
    }
  }
  return [];
}

test('the machine and the database agree on every legal status', () => {
  const db = statusesFromDatabase();
  assert.ok(db.length > 0, 'could not find the orders status constraint — the regex drifted');
  assert.deepEqual([...ORDER_STATUSES].sort(), [...db].sort());
});

test('the happy path only moves forward, one step at a time', () => {
  assert.ok(canTransition('placed', 'accepted'));
  assert.ok(canTransition('accepted', 'preparing'));
  assert.ok(canTransition('out_for_delivery', 'delivered'));
  assert.ok(!canTransition('delivered', 'placed'), 'a delivered order cannot go back to placed');
  assert.ok(!canTransition('created', 'delivered'), 'no skipping the shop');
});

test('only refunded is truly terminal; delivered and cancelled are merely closed', () => {
  assert.ok(isTerminal('refunded'));
  assert.ok(!isTerminal('delivered'), 'a delivered order can still be refunded');
  assert.ok(!isTerminal('cancelled'));
  assert.ok(!isTerminal('placed'));

  // Closed means "stop offering cancel", which is the distinction the UI needs.
  for (const status of ['delivered', 'cancelled', 'refunded'] as OrderStatus[]) {
    assert.ok(isClosed(status), `${status} must be closed`);
  }
  assert.ok(!isClosed('out_for_delivery'));
});

test('once the rider is carrying it, it is a return, not a cancellation', () => {
  assert.ok(canCancel('preparing'));
  assert.ok(!canCancel('picked_up'));
  assert.ok(!canCancel('out_for_delivery'));
});

test('a refund cannot start before the money question is settled', () => {
  assert.ok(!canTransition('preparing', 'refund_pending'));
  assert.ok(!canTransition('out_for_delivery', 'refunded'));
  assert.ok(canTransition('cancelled', 'refund_pending'));
  assert.ok(canTransition('delivered', 'refund_pending'));
});

test('every transition points at a status that exists', () => {
  for (const [from, targets] of Object.entries(ORDER_TRANSITIONS)) {
    for (const to of targets) {
      assert.ok(ORDER_STATUSES.includes(to as OrderStatus), `${from} -> ${to} is not a status`);
    }
  }
});
