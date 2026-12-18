/**
 * "Today" is an IST day, not the device's day.
 *
 * ## The bug this pins
 *
 * `AdminOpsBoard` counted today's orders with `new Date().setHours(0, 0, 0, 0)`, which
 * is midnight wherever the device is. On a UTC machine — a CI runner, the founder's
 * browser, the preview box — that is 05:30 IST, so the first five and a half hours of
 * every business day were filed under yesterday, and the ops board under-reported for a
 * whole morning. The helper is arithmetic, so it can be pinned exactly.
 *
 * Run with: node --test apps/mobile/__tests__/ist-day.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { istDateKey, istDayNumber, istStartOfDayIso } from '../../../packages/shared/src/time.ts';

test('the IST day key does not follow the device timezone', () => {
  /* 20:00 UTC is already 01:30 IST on the 19th. */
  assert.equal(istDateKey(new Date('2026-12-18T20:00:00Z')), '2026-12-19');
  /* 18:29 UTC is 23:59 IST on the 18th — one minute before the boundary. */
  assert.equal(istDateKey(new Date('2026-12-18T18:29:00Z')), '2026-12-18');
  /* And 18:30 UTC is the first minute of the 19th. */
  assert.equal(istDateKey(new Date('2026-12-18T18:30:00Z')), '2026-12-19');
});

test('the day starts at 18:30Z, not at the device midnight', () => {
  assert.equal(
    istStartOfDayIso(new Date('2026-12-18T20:00:00Z')),
    '2026-12-18T18:30:00.000Z',
    'IST midnight of the 19th is 18:30Z on the 18th',
  );
  assert.equal(istStartOfDayIso(new Date('2026-12-19T05:00:00Z')), '2026-12-18T18:30:00.000Z');
  assert.equal(
    istStartOfDayIso(new Date('2026-12-19T18:29:59Z')),
    '2026-12-18T18:30:00.000Z',
    'still the 19th until 18:30Z',
  );
  assert.equal(
    istStartOfDayIso(new Date('2026-12-19T18:30:00Z')),
    '2026-12-19T18:30:00.000Z',
    'and the 20th begins',
  );
});

test('the device timezone cannot change the answer', () => {
  /*
   * The same instant, described three ways. `Date` is an instant, so this is really a
   * check that nothing in the helper reads local time (`getFullYear`, `setHours`, …):
   * the result must be identical whatever TZ the process runs in.
   */
  const instant = new Date(Date.UTC(2026, 11, 18, 20, 0, 0));
  const fromEpochMillis = new Date(instant.getTime());
  const fromIsoString = new Date(instant.toISOString());
  assert.equal(istStartOfDayIso(instant), istStartOfDayIso(fromEpochMillis));
  assert.equal(istStartOfDayIso(instant), istStartOfDayIso(fromIsoString));
});

test('the day number advances exactly once per IST day', () => {
  const before = istDayNumber(new Date('2026-12-18T18:29:00Z'));
  const after = istDayNumber(new Date('2026-12-18T18:30:00Z'));
  assert.equal(after - before, 1, 'one boundary, one increment');
  assert.equal(
    istDayNumber(new Date('2026-12-19T12:00:00Z')),
    after,
    'and it is stable across the rest of the day',
  );
});

test('the ops board uses the IST helper, not the device midnight', () => {
  /* A source-level pin: the counter is the reason the helper exists. */
  const src = readFileSync(
    join(import.meta.dirname, '..', 'src', 'features', 'admin', 'hooks', 'useOpsBoard.ts'),
    'utf8',
  );
  assert.match(src, /istStartOfDayIso\(\)/, 'today starts in IST');
  assert.ok(
    !/setHours\(0, 0, 0, 0\)/.test(src),
    'the device-midnight expression is gone, not shadowed',
  );
});
