/**
 * Batching rules: send when full, drop and count a failure, never grow.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createEventBatcher } from '../src/core/analytics/batcher.ts';
import type { AnalyticsEvent } from '../src/core/analytics/events.ts';

const event = (name: AnalyticsEvent['name'] = 'view_item'): AnalyticsEvent =>
  ({
    name,
    payload: { product_id: 'p1' },
    at: 1,
  }) as AnalyticsEvent;

test('a flush sends everything queued in one call and empties the queue', async () => {
  const batches: AnalyticsEvent[][] = [];
  const batcher = createEventBatcher(async (events) => {
    batches.push([...events]);
  });

  batcher.add(event());
  batcher.add(event('add_to_cart'));
  assert.equal(batcher.pending(), 2);

  await batcher.flush();

  assert.equal(batches.length, 1);
  assert.equal(batches[0]?.length, 2);
  assert.equal(batcher.pending(), 0);
});

test('a full batch sends without waiting for the timer', async () => {
  const batches: AnalyticsEvent[][] = [];
  const batcher = createEventBatcher(async (events) => {
    batches.push([...events]);
  }, 2);

  batcher.add(event());
  batcher.add(event());
  await batcher.flush();

  assert.equal(batches.length, 1);
  assert.equal(batches[0]?.length, 2);
});

test('a failed send drops its batch, counts it, and does not throw', async () => {
  const batcher = createEventBatcher(() => Promise.reject(new Error('offline')));

  batcher.add(event());
  batcher.add(event());
  await batcher.flush();

  assert.equal(batcher.pending(), 0, 'a failed batch must not be retried forever');
  assert.equal(batcher.dropped(), 2);
});

test('an empty flush sends nothing', async () => {
  let calls = 0;
  const batcher = createEventBatcher(async () => {
    calls += 1;
  });

  await batcher.flush();

  assert.equal(calls, 0);
});
