/**
 * Pins *which* images get prefetched, not that fetching works.
 *
 * The runner is three lines of `Image.prefetch` and cannot be interesting. What can
 * be wrong is the plan: a screen that fetches forty thumbnails because it mounted,
 * a re-render that re-requests the same eight pictures, a `null` that counts against
 * the cap, or an eviction bug that silently turns prefetching off after 400 images.
 * Each of those is invisible in a screenshot and cheap to test.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PREFETCH_MEMORY,
  planPrefetch,
  rememberPrefetched,
} from '../src/core/media/prefetchPlan.ts';

const none = new Set<string>();

test('keeps the order given, because callers pass "next" first', () => {
  const plan = planPrefetch(['a.jpg', 'b.jpg', 'c.jpg'], { seen: none, max: 2 });
  assert.deepEqual(plan, ['a.jpg', 'b.jpg']);
});

test('drops the photo the user is already looking at', () => {
  const plan = planPrefetch(['hero.jpg', 'two.jpg', 'three.jpg'], { seen: none, skip: [0] });
  assert.deepEqual(plan, ['two.jpg', 'three.jpg']);
});

test('never asks for the same URL twice in one plan', () => {
  const plan = planPrefetch(['a.jpg', 'a.jpg', 'b.jpg'], { seen: none });
  assert.deepEqual(plan, ['a.jpg', 'b.jpg']);
});

test('remembers across calls, so a re-render is free', () => {
  const plan = planPrefetch(['a.jpg', 'b.jpg'], { seen: new Set(['a.jpg']) });
  assert.deepEqual(plan, ['b.jpg']);
});

test('empty, blank and already-local URIs are not pictures to fetch', () => {
  const plan = planPrefetch(
    ['', '   ', null, undefined, 'data:image/png;base64,xx', 'file:///a.png', 'real.jpg'],
    {
      seen: none,
    },
  );
  assert.deepEqual(plan, ['real.jpg']);
});

test('a missing cap must not mean "all of them"', () => {
  const uris = Array.from({ length: 40 }, (_, i) => `p${i}.jpg`);
  assert.equal(planPrefetch(uris, { seen: none }).length, 6);
  assert.equal(planPrefetch(uris, { seen: none, max: 0 }).length, 0);
});

test('whitespace is trimmed, so " a.jpg" and "a.jpg " are one request', () => {
  const plan = planPrefetch([' a.jpg ', 'a.jpg'], { seen: none });
  assert.deepEqual(plan, ['a.jpg']);
});

test('the memory evicts oldest-first and stops growing', () => {
  const uris = Array.from({ length: PREFETCH_MEMORY + 50 }, (_, i) => `m${i}.jpg`);
  const memory = rememberPrefetched(new Set(), uris);
  assert.equal(memory.size, PREFETCH_MEMORY);
  // The first 50 were pushed out; the last URL is still remembered.
  assert.equal(memory.has('m0.jpg'), false);
  assert.equal(memory.has(`m${PREFETCH_MEMORY + 49}.jpg`), true);
});

test('remembering does not mutate the set it was given', () => {
  const before = new Set(['kept.jpg']);
  const after = rememberPrefetched(before, ['new.jpg']);
  assert.equal(before.has('new.jpg'), false);
  assert.equal(after.has('new.jpg'), true);
});
