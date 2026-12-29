/**
 * Admin Radar exceptions — row 35 regression (docs/BUG_SCAN_2026-12-22.md).
 *
 * The alarm derivation checked statuses orders never carry ('pending',
 * 'confirmed', 'packing' — the real vocabulary is migration 138's: 'placed',
 * 'accepted', 'preparing', ...), so SLA_BREACH could never fire. And the
 * rider lookup read delivery_tasks[0], reporting "no rider" whenever the
 * first task row was an old unassigned one even though a later task carried
 * the rider. Both defects are pinned here against the pure builder.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildExceptions,
  extractOrderIdFromException,
  type OpsOrderRow,
} from '../src/features/admin/opsBoardExceptions.ts';

function placedAgoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function row(patch: Partial<OpsOrderRow>): OpsOrderRow {
  return {
    id: 'ord-1',
    order_number: 'MKR-1',
    status: 'placed',
    payment_method: 'cod',
    total_paise: 25_000,
    placed_at: placedAgoMinutesAgo(1),
    delivery_address: { line1: 'Station Road', city: 'Makrana' },
    delivery_tasks: [],
    ...patch,
  };
}

test('row 35: a placed order past the 12m prep promise raises SLA_BREACH', () => {
  const out = buildExceptions([row({ status: 'placed', placed_at: placedAgoMinutesAgo(13) })]);
  assert.deepEqual(
    out.map((e) => e.type),
    ['SLA_BREACH'],
  );
});

test('row 35: a fresh placed order raises nothing', () => {
  const out = buildExceptions([row({ status: 'placed', placed_at: placedAgoMinutesAgo(2) })]);
  assert.equal(out.length, 0);
});

test('row 35: rider on a later task row counts (no false RIDER_UNASSIGNED)', () => {
  const out = buildExceptions([
    row({
      status: 'preparing',
      placed_at: placedAgoMinutesAgo(9),
      delivery_tasks: [
        { id: 't-old', rider_id: null },
        { id: 't-new', rider_id: 'rider-1' },
      ],
    }),
  ]);
  assert.equal(out.length, 0);
});

test('row 35: preparing order with rider-less tasks past the grace raises RIDER_UNASSIGNED', () => {
  const out = buildExceptions([
    row({
      status: 'preparing',
      placed_at: placedAgoMinutesAgo(9),
      delivery_tasks: [{ id: 't-1', rider_id: null }],
    }),
  ]);
  assert.deepEqual(
    out.map((e) => e.type),
    ['RIDER_UNASSIGNED'],
  );
});

test('row 35: ready_for_pickup with no tasks at all raises RIDER_UNASSIGNED', () => {
  const out = buildExceptions([
    row({ status: 'ready_for_pickup', placed_at: placedAgoMinutesAgo(20), delivery_tasks: [] }),
  ]);
  assert.deepEqual(
    out.map((e) => e.type),
    ['RIDER_UNASSIGNED'],
  );
});

test('extractOrderIdFromException parses sla_, rider_, and cod_ UUIDs and rejects invalid IDs', () => {
  const uuid1 = '11111111-2222-3333-4444-555555555555';
  const uuid2 = 'abcdefab-1234-5678-90ab-cdefabcdef12';
  assert.equal(extractOrderIdFromException(`sla_${uuid1}`), uuid1);
  assert.equal(extractOrderIdFromException(`rider_${uuid2}`), uuid2);
  assert.equal(extractOrderIdFromException(`cod_${uuid1}`), uuid1);
  assert.equal(extractOrderIdFromException('sla_ord-123'), null);
  assert.equal(extractOrderIdFromException(`unknown_${uuid1}`), null);
  assert.equal(extractOrderIdFromException('sla_'), null);
  assert.equal(extractOrderIdFromException(''), null);
});
