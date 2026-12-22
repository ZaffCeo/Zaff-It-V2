/**
 * The vertical queue: laundry and medicine orders that only a human can move.
 *
 * `set_laundry_status` (036) and `set_medicine_status` (069) shipped with tests of
 * their own and no caller anywhere in the app, which the wiring audit measured as
 * "BACKEND READY, FRONTEND MISSING". A laundry order therefore sat at
 * `pending_pickup` for ever: the customer could place it, watch it, and cancel it
 * before pickup, and nothing in the product could ever pick it up.
 *
 * Two things can go wrong quietly, and these tests exist for those:
 *
 *   1. the client offers a transition the server refuses (`invalid_transition` in
 *      the operator's face, on an order that has already moved), or
 *   2. the client offers *fewer* moves than the server allows, so a rejectable
 *      prescription order can never be rejected and the queue grows a permanent
 *      resident.
 *
 * So the transition tables are checked against the migrations themselves, not
 * against a copy of my own reading of them.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  OPEN_LAUNDRY_STATUSES,
  OPEN_MEDICINE_STATUSES,
  countByVertical,
  mergeVerticalOrders,
  nextSteps,
  statusLabel,
  waitingHours,
} from '../src/features/admin/verticalOrders.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, '..', '..', '..', p), 'utf8');
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

/* ---------------------------- transitions ---------------------------- */

const LAUNDRY_SQL = code(read('infrastructure/database/036_laundry_piece_pricing.sql'));
const MEDICINE_SQL = code(read('infrastructure/database/069_medicine_delivery.sql'));

/** The four statuses `set_laundry_status` will accept from an admin. */
function laundrySettable(): Set<string> {
  const m = LAUNDRY_SQL.match(/p_status NOT IN \(([^)]*)\)/);
  assert.ok(m, 'set_laundry_status no longer has its allow-list');
  return new Set([...m![1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]!));
}

/** `when 'placed' then p_status in ('confirmed', 'rejected', 'cancelled')` … */
function medicineTree(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of MEDICINE_SQL.matchAll(/when '([a-z_]+)'\s+then p_status in \(([^)]*)\)/g)) {
    out.set(m[1]!, new Set([...m[2]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]!)));
  }
  assert.ok(out.size >= 5, `expected the medicine CASE, found ${out.size} branches`);
  return out;
}

test('every laundry step offered is one the RPC accepts', () => {
  const settable = laundrySettable();
  for (const from of OPEN_LAUNDRY_STATUSES) {
    for (const step of nextSteps('laundry', from)) {
      assert.ok(settable.has(step.status), `${from} → ${step.status} is not in the allow-list`);
    }
  }
});

test('laundry advances one honest step and cannot cancel itself out', () => {
  assert.deepEqual(
    nextSteps('laundry', 'pending_pickup').map((s) => s.status),
    ['picked_up'],
  );
  assert.deepEqual(
    nextSteps('laundry', 'in_wash').map((s) => s.status),
    ['out_for_delivery'],
  );
  /* The server has no admin cancel path, so offering one would be a button that
   * can only fail. */
  for (const from of OPEN_LAUNDRY_STATUSES) {
    assert.equal(
      nextSteps('laundry', from).some((s) => s.kind !== 'advance'),
      false,
      from,
    );
  }
  assert.deepEqual(nextSteps('laundry', 'delivered'), []);
  assert.deepEqual(nextSteps('laundry', 'cancelled'), []);
});

test('the medicine tree matches set_medicine_status branch for branch', () => {
  const tree = medicineTree();
  for (const [from, allowed] of tree) {
    const offered = new Set(nextSteps('medicine', from).map((s) => s.status));
    assert.deepEqual(
      [...offered].sort(),
      [...allowed].sort(),
      `statuses offered from ${from} differ from the migration`,
    );
  }
  /* And the client does not invent a branch the migration does not have. */
  for (const from of OPEN_MEDICINE_STATUSES) {
    assert.ok(tree.has(from), `${from} is open but not in the CASE`);
  }
});

test('reject is only offered where a pharmacist can actually reject', () => {
  assert.deepEqual(
    nextSteps('medicine', 'placed').find((s) => s.status === 'rejected'),
    { status: 'rejected', kind: 'reject' },
  );
  assert.equal(
    nextSteps('medicine', 'picked_up').some((s) => s.kind === 'reject'),
    false,
    'a picked-up order can no longer be rejected',
  );
});

test('terminal statuses are terminal', () => {
  for (const terminal of ['delivered', 'cancelled', 'rejected']) {
    assert.deepEqual(nextSteps('medicine', terminal), [], terminal);
  }
});

test('an unknown status offers nothing rather than a guess', () => {
  assert.deepEqual(nextSteps('medicine', 'teleported'), []);
  assert.equal(statusLabel('medicine', 'teleported'), 'teleported');
});

/* ------------------------------- parsing ------------------------------- */

const NOW = Date.parse('2026-11-26T18:00:00Z');

const LAUNDRY_ROWS = [
  {
    id: 'l1111111-1111-4111-8111-111111111111',
    status: 'in_wash',
    pickup_slot: 'today_evening',
    item_count: 6,
    price_paise: 24_000,
    created_at: '2026-11-25T09:00:00Z',
  },
];

const MEDICINE_ROWS = [
  {
    id: 'm2222222-2222-4222-8222-222222222222',
    status: 'placed',
    total_paise: 13_800,
    created_at: '2026-11-26T17:00:00Z',
  },
];

test('both verticals merge into one queue, oldest first', () => {
  const queue = mergeVerticalOrders(LAUNDRY_ROWS, MEDICINE_ROWS);
  assert.equal(queue.length, 2);
  assert.equal(queue[0]!.vertical, 'laundry', 'the older order has waited longer');
  assert.equal(queue[1]!.vertical, 'medicine');
});

test('each vertical reads its own money column', () => {
  const queue = mergeVerticalOrders(LAUNDRY_ROWS, MEDICINE_ROWS);
  const laundry = queue.find((o) => o.vertical === 'laundry')!;
  const medicine = queue.find((o) => o.vertical === 'medicine')!;
  assert.equal(laundry.amountPaise, 24_000, 'laundry prices from price_paise');
  assert.equal(medicine.amountPaise, 13_800, 'medicine prices from total_paise');
  assert.equal(laundry.itemCount, 6);
  assert.equal(laundry.slot, 'today_evening');
});

test('a row without an id is dropped, not rendered as a dead button', () => {
  const queue = mergeVerticalOrders([{ status: 'in_wash' }, ...LAUNDRY_ROWS], null);
  assert.equal(queue.length, 1);
  assert.equal(queue[0]!.id, LAUNDRY_ROWS[0]!.id);
});

test('missing or malformed fields degrade instead of throwing', () => {
  const [order] = mergeVerticalOrders(
    [{ id: 'x', status: 5, price_paise: 'nonsense', created_at: null, item_count: -2 }],
    undefined,
  );
  assert.equal(order!.status, 'unknown');
  assert.equal(order!.amountPaise, 0);
  assert.equal(order!.itemCount, 0);
  assert.equal(order!.slot, null);
  assert.equal(waitingHours(order!.createdAt, NOW), 0);
});

test('waiting hours are whole, non-negative, and 0 for garbage', () => {
  assert.equal(waitingHours('2026-11-26T15:00:00Z', NOW), 3);
  assert.equal(waitingHours('2026-11-26T22:00:00Z', NOW), 0, 'a future stamp is not negative');
  assert.equal(waitingHours('not a date', NOW), 0);
});

test('the header counts one vertical each', () => {
  const counts = countByVertical(mergeVerticalOrders(LAUNDRY_ROWS, MEDICINE_ROWS));
  assert.deepEqual(counts, { laundry: 1, medicine: 1 });
});

/* ------------------------------- wiring -------------------------------- */

test('the hook reads both tables and calls both RPCs', () => {
  const hook = code(read('apps/mobile/src/features/admin/hooks/useVerticalOrders.ts'));
  assert.match(hook, /from\('laundry_orders'\)/);
  assert.match(hook, /from\('medicine_orders'\)/);
  assert.match(hook, /rpc\('set_laundry_status'/);
  assert.match(hook, /rpc\('set_medicine_status'/);
  /* The queue is an emptiness claim, so a failed read must not read as "clear". */
  assert.match(hook, /if \(failure\) throw new Error/);
});

test('the ops board mounts the queue and feeds it from the hook', () => {
  const screen = code(read('apps/mobile/src/screens/admin/AdminOpsBoardScreen.tsx'));
  assert.match(screen, /<VerticalOrderQueue/);
  /* The heading comes from the dictionary the screen already reads once for its chrome
   * (`const t = getTranslation(language)`), not from a second lookup at the call site. */
  assert.match(screen, /const t = getTranslation\(language\);/);
  assert.match(screen, /title=\{t\.adminVerticalOrders\}/);
  assert.match(screen, /orders=\{verticalOrders\}/);
  assert.match(screen, /onAdvance=\{onAdvanceVertical\}/);
  assert.match(screen, /const verticals = useVerticalOrders\(\)/);
  assert.match(screen, /verticals\.advance\(order, nextStatus\)/);
  /* Pull-to-refresh has to reload the queue too, or the section goes stale while
   * the rest of the board updates. */
  assert.match(screen, /Promise\.all\(\[board\.reload\(\), verticals\.reload\(\)\]\)/);
});
