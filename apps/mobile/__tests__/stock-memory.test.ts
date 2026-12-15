/**
 * Stock memory rules: age or nothing, bounded, never mutating.
 *
 * The failure this exists for is the one a customer reads as "this shop is out":
 * a refetch that errors while the shop has twelve packets on the shelf. The rule
 * that keeps us honest is the TTL — a remembered reading older than 45 minutes is
 * not offered at all, because a stale "only 3 left" is its own kind of lie.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  pruneStockMemory,
  recallStock,
  rememberStock,
  stockKey,
  STOCK_MEMORY_TTL_MS,
} from '../src/features/catalog/stockMemory.ts';

const NOW = 1_800_000_000_000;

test('key is per store AND product', () => {
  assert.equal(stockKey('p1', 's1'), 's1:p1');
  assert.notEqual(stockKey('p1', 's1'), stockKey('p1', 's2'));
});

test('remember then recall carries the age', () => {
  const memory = rememberStock({}, 's1:p1', 12, true, NOW - 5 * 60_000);
  const hit = recallStock(memory, 's1:p1', NOW);
  assert.ok(hit);
  assert.equal(hit.entry.qty, 12);
  assert.equal(hit.ageMinutes, 5);
});

test('a reading older than the TTL is not offered', () => {
  const memory = rememberStock({}, 's1:p1', 12, true, NOW - STOCK_MEMORY_TTL_MS);
  assert.equal(recallStock(memory, 's1:p1', NOW), null);
});

test('a clock that jumps backwards does not resurrect a reading', () => {
  const memory = rememberStock({}, 's1:p1', 12, true, NOW + 60_000);
  assert.equal(recallStock(memory, 's1:p1', NOW), null);
});

test('quantities floor at zero and stay integers', () => {
  const memory = rememberStock({}, 's1:p1', -4.7, false, NOW);
  assert.equal(memory['s1:p1'].qty, 0);
});

test('remembering does not mutate the input map', () => {
  const before = rememberStock({}, 's1:p1', 1, true, NOW);
  const after = rememberStock(before, 's1:p2', 2, true, NOW);
  assert.deepEqual(Object.keys(before), ['s1:p1']);
  assert.equal(Object.keys(after).length, 2);
});

test('the map is bounded and drops the oldest first', () => {
  let memory = {};
  for (let i = 0; i < 450; i += 1) {
    memory = rememberStock(memory, `s1:p${i}`, 1, true, NOW - i * 1000);
  }
  const pruned = pruneStockMemory(memory, NOW);
  assert.ok(Object.keys(pruned).length <= 400);
  assert.ok(pruned['s1:p0'], 'newest kept');
  assert.equal(pruned['s1:p449'], undefined, 'oldest dropped');
});

test('expired entries are pruned wholesale', () => {
  const memory = rememberStock({}, 's1:p1', 1, true, NOW - STOCK_MEMORY_TTL_MS - 1);
  assert.deepEqual(pruneStockMemory(memory, NOW), {});
});
