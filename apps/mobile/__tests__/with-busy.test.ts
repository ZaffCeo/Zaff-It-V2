/**
 * The busy flag must come back, whatever the promise does.
 *
 * These pin the two properties that matter: the flag is always cleared, and a
 * rejection is reported as data rather than escaping as an unhandled rejection.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { withBusy } from '../src/shared/utils/withBusy.ts';

test('a resolved action clears the flag and returns its value', async () => {
  const seen: boolean[] = [];
  const result = await withBusy(
    (busy) => seen.push(busy),
    async () => 'ok',
  );
  assert.deepEqual(result, { ok: true, value: 'ok' });
  assert.deepEqual(seen, [true, false]);
});

test('a rejected action still clears the flag and does not throw', async () => {
  const seen: boolean[] = [];
  const result = await withBusy(
    (busy) => seen.push(busy),
    () => Promise.reject(new Error('offline')),
  );
  assert.deepEqual(result, { ok: false });
  assert.deepEqual(seen, [true, false], 'the stuck-button bug is exactly this array ending [true]');
});
