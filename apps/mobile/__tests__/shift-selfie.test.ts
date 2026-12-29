import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getShiftDateKey,
  parseShiftSelfieRecord,
  type StoredShiftSelfie,
} from '../src/features/rider/shiftSelfieStore.ts';

test('getShiftDateKey computes IST date boundary accurately', () => {
  // 2026-12-25 18:29:59 UTC == 2026-12-25 23:59:59 IST
  const beforeMidnightIst = Date.UTC(2026, 11, 25, 18, 29, 59);
  assert.equal(getShiftDateKey(beforeMidnightIst), '2026-12-25');
  // 2026-12-25 18:30:01 UTC == 2026-12-26 00:00:01 IST
  const afterMidnightIst = Date.UTC(2026, 11, 25, 18, 30, 1);
  assert.equal(getShiftDateKey(afterMidnightIst), '2026-12-26');
});

test('parseShiftSelfieRecord restores today selfie for same rider and rejects stale/other riders', () => {
  const valid: StoredShiftSelfie = {
    riderId: 'rider-1',
    dateKey: '2026-12-26',
    timestamp: '09:15 am',
  };
  const raw = JSON.stringify(valid);
  assert.equal(parseShiftSelfieRecord(raw, 'rider-1', '2026-12-26'), '09:15 am');
  assert.equal(parseShiftSelfieRecord(raw, 'rider-1', '2026-12-27'), null);
  assert.equal(parseShiftSelfieRecord(raw, 'rider-2', '2026-12-26'), null);
  assert.equal(parseShiftSelfieRecord('bad-json', 'rider-1', '2026-12-26'), null);
});
