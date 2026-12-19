/**
 * Pins the rails around the OTA check.
 *
 * None of these failures is visible: an app that checks too often is a battery footnote,
 * one that checks never is a pilot that runs last week's bundle, and one that reloads
 * under a checkout is a lost cart. All three are a boolean, and all three are here.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  UPDATE_CHECK_INTERVAL_MS,
  shouldCheckForUpdate,
  updateRowVisible,
} from '../src/core/updates/updatePolicy.ts';

const base = {
  supported: true,
  appState: 'active' as const,
  now: 10_000_000,
  lastCheckedAt: null,
  checking: false,
};

test('the first check is allowed, the second inside the window is not', () => {
  assert.equal(shouldCheckForUpdate(base), true);
  assert.equal(shouldCheckForUpdate({ ...base, lastCheckedAt: base.now - 1_000 }), false);
  assert.equal(
    shouldCheckForUpdate({ ...base, lastCheckedAt: base.now - UPDATE_CHECK_INTERVAL_MS + 1 }),
    false,
  );
  assert.equal(
    shouldCheckForUpdate({ ...base, lastCheckedAt: base.now - UPDATE_CHECK_INTERVAL_MS }),
    true,
  );
});

test('a platform that cannot receive an OTA never checks', () => {
  // Web builds and development clients fall in here; `expo-updates` reports
  // `isEnabled === true` on web, so the caller's platform guard is the real one.
  assert.equal(shouldCheckForUpdate({ ...base, supported: false }), false);
});

test('a backgrounded app does not check', () => {
  assert.equal(shouldCheckForUpdate({ ...base, appState: 'background' }), false);
  assert.equal(shouldCheckForUpdate({ ...base, appState: 'inactive' }), false);
  assert.equal(shouldCheckForUpdate({ ...base, appState: 'unknown' }), false);
});

test('two checks cannot overlap', () => {
  assert.equal(shouldCheckForUpdate({ ...base, checking: true }), false);
});

test('a clock that went backwards counts as due, not as a lockout', () => {
  // Manual date changes and timezone travel both produce a negative elapsed.
  assert.equal(shouldCheckForUpdate({ ...base, lastCheckedAt: base.now + 60_000 }), true);
});

test('the interval is six hours and it is the spec, not a magic number', () => {
  assert.equal(UPDATE_CHECK_INTERVAL_MS, 21_600_000);
});

test('only a fully downloaded update offers the restart', () => {
  assert.equal(updateRowVisible('ready'), true);
  assert.equal(updateRowVisible('downloading'), false);
  assert.equal(updateRowVisible('checking'), false);
  assert.equal(updateRowVisible('idle'), false);
  assert.equal(updateRowVisible('unavailable'), false);
});
