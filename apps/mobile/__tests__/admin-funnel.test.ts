/**
 * The funnel card's numbers, without a database.
 *
 * These pin the decisions the card is allowed to make: which events are on the path,
 * that a rate with an empty denominator is `null` rather than Infinity, that days are
 * counted from the data rather than assumed, and that a renamed column degrades to
 * "no data" instead of `NaN%`.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildFunnel,
  FUNNEL_STAGES,
  parseFunnelRows,
  type FunnelRow,
} from '../src/features/admin/funnel.ts';

const row = (day: string, event: string, events: number): FunnelRow => ({ day, event, events });

test('an empty window is empty, not a funnel of zeros', () => {
  const model = buildFunnel([]);
  assert.equal(model.empty, true);
  assert.equal(model.days, 0);
  assert.deepEqual(
    model.stages.map((stage) => stage.event),
    [...FUNNEL_STAGES],
  );
  assert.ok(model.stages.every((stage) => stage.count === 0 && stage.rate === null));
});

test('counts sum across days and keep the path order', () => {
  const model = buildFunnel([
    row('2026-12-24', 'order_placed', 3),
    row('2026-12-24', 'view_item', 40),
    row('2026-12-25', 'view_item', 60),
    row('2026-12-25', 'add_to_cart', 30),
    row('2026-12-25', 'checkout_started', 12),
    row('2026-12-25', 'order_placed', 6),
  ]);
  assert.deepEqual(
    model.stages.map((stage) => stage.count),
    [100, 30, 12, 9],
  );
  assert.equal(model.days, 2);
  assert.equal(model.empty, false);
});

test('each rate is against the step before it, and null when that step is 0', () => {
  const model = buildFunnel([
    row('2026-12-25', 'view_item', 100),
    row('2026-12-25', 'add_to_cart', 30),
    row('2026-12-25', 'checkout_started', 0),
  ]);
  assert.equal(model.stages[0].rate, null);
  assert.equal(model.stages[1].rate, 0.3);
  /* checkout_started is 0, so order_placed has no denominator. */
  assert.equal(model.stages[2].rate, 0);
  assert.equal(model.stages[3].rate, null);
});

test('side events are counted but never become a step', () => {
  const model = buildFunnel([
    row('2026-12-25', 'view_item', 5),
    row('2026-12-25', 'search', 9),
    row('2026-12-25', 'search_no_results', 4),
    row('2026-12-25', 'payment_failed', 2),
  ]);
  assert.equal(model.searchMisses, 4);
  assert.equal(model.paymentsFailed, 2);
  assert.ok(!model.stages.some((stage) => stage.event === ('search' as never)));
});

test('a renamed column is dropped, so the card says "no data" instead of NaN%', () => {
  assert.deepEqual(parseFunnelRows([{ day: '2026-12-25', name: 'view_item', count: 4 }]), []);
  assert.deepEqual(parseFunnelRows([{ day: '', event_name: 'view_item', events: 4 }]), []);
  assert.deepEqual(
    parseFunnelRows([{ day: '2026-12-25', event_name: 'view_item', events: -1 }]),
    [],
  );
  assert.deepEqual(parseFunnelRows(null), []);
  assert.deepEqual(parseFunnelRows({ rows: [] }), []);
});

test('numeric strings and an unknown ninth event are tolerated', () => {
  const parsed = parseFunnelRows([
    { day: '2026-12-25', event_name: 'view_item', events: '7' },
    { day: '2026-12-25', event_name: 'wishlist_added', events: 3 },
  ]);
  assert.deepEqual(parsed, [row('2026-12-25', 'view_item', 7)]);
  assert.equal(buildFunnel(parsed).stages[0].count, 7);
});
