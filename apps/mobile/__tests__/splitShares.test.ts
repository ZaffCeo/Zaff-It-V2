/**
 * The arithmetic behind "₹1,000 between 4 friends".
 *
 * These tests exist because the failure is invisible until somebody is a rupee short, and
 * because a split screen that shows shares which do not sum to the bill is worse than no
 * split screen at all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { splitEvenly, splitShares } from '../src/features/payment/splitShares.ts';

const sum = (shares: { paise: number }[]) => shares.reduce((t, s) => t + s.paise, 0);

test('₹1000 between 4 friends is ₹250 each, exactly', () => {
  const shares = splitShares(100_000, 4);
  assert.deepEqual(
    shares.map((s) => s.paise),
    [25_000, 25_000, 25_000, 25_000],
  );
  assert.equal(sum(shares), 100_000);
});

test('₹1000 between 3 friends never loses a paisa', () => {
  const shares = splitShares(100_000, 3);
  assert.equal(sum(shares), 100_000);
  assert.deepEqual(
    shares.map((s) => s.paise),
    [33_334, 33_333, 33_333],
  );
  const spread = Math.max(...shares.map((s) => s.paise)) - Math.min(...shares.map((s) => s.paise));
  assert.ok(spread <= 1, 'no two friends differ by more than a paisa');
});

test('the total is preserved for every count from 1 to 20', () => {
  for (let people = 1; people <= 20; people += 1) {
    assert.equal(sum(splitShares(100_000, people)), 100_000, `people=${people}`);
  }
});

test('nonsense inputs return no shares instead of negative money', () => {
  assert.deepEqual(splitShares(1000, 0), []);
  assert.deepEqual(splitShares(1000, -2), []);
  assert.deepEqual(splitShares(0, 3), [
    { index: 0, paise: 0 },
    { index: 1, paise: 0 },
    { index: 2, paise: 0 },
  ]);
});

test('an even per-head amount reports what is left over', () => {
  assert.deepEqual(splitEvenly(100_000, 25_000), {
    heads: 4,
    coveredPaise: 100_000,
    uncoveredPaise: 0,
  });
  assert.deepEqual(splitEvenly(100_050, 25_000), {
    heads: 4,
    coveredPaise: 100_000,
    uncoveredPaise: 50,
  });
});
