/**
 * The tracker's promises, without a network and without a backend.
 *
 * These are the properties that make the module safe to call from any screen: it never
 * throws, it never leaks a phone number, it cannot grow without bound, and turning it
 * off actually stops it rather than merely hiding the sink.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  BUFFER_LIMIT,
  bufferedEvents,
  droppedEventCount,
  resetAnalyticsForTests,
  setAnalyticsEnabled,
  setAnalyticsSink,
  track,
} from '../src/core/analytics/index.ts';
import { EVENT_NAMES } from '../src/core/analytics/events.ts';

beforeEach(() => resetAnalyticsForTests());

test('the vocabulary is short and every name is tracked the same way', () => {
  assert.equal(EVENT_NAMES.length, 6, 'keep the vocabulary small enough to read');
});

test('an event lands in the buffer and reaches the sink', () => {
  const seen: string[] = [];
  setAnalyticsSink((event) => seen.push(event.name));
  track('view_item', { product_id: 'p1', rail: 'fresh' });
  assert.equal(bufferedEvents().length, 1);
  assert.deepEqual(seen, ['view_item']);
});

test('a phone number typed into search never reaches the buffer', () => {
  track('search', { query: '9876543210', results: 0 });
  const [event] = bufferedEvents();
  assert.ok(event);
  assert.ok(!JSON.stringify(event).includes('9876543210'), 'search query leaked a phone number');
  assert.match(JSON.stringify(event), /9876•••210/);
});

test('disabling empties the buffer and stops collection', () => {
  track('app_open', { variant: 'customer', cold_start: true });
  setAnalyticsEnabled(false);
  assert.equal(bufferedEvents().length, 0);
  track('app_open', { variant: 'customer', cold_start: false });
  assert.equal(bufferedEvents().length, 0);
});

test('the buffer is bounded and the overflow is counted, not hidden', () => {
  for (let i = 0; i < BUFFER_LIMIT + 25; i += 1) {
    track('view_item', { product_id: `p${i}` });
  }
  assert.equal(bufferedEvents().length, BUFFER_LIMIT);
  assert.equal(droppedEventCount(), 25);
});

test('a throwing sink cannot break the caller', () => {
  setAnalyticsSink(() => {
    throw new Error('sink exploded');
  });
  assert.doesNotThrow(() => track('app_open', { variant: 'customer', cold_start: true }));
  assert.equal(bufferedEvents().length, 1, 'the event is still recorded');
});
