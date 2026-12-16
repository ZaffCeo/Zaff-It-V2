/**
 * The PDP's price-change line, pinned.
 *
 * Fixtures, not guesses: production held 192 price changes on 2026-11-26 and only
 * two of them were drops, so the rule has to be "speak only when a drop is real
 * and recent" — a rise must never print as a saving.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describePriceDrop,
  PRICE_DROP_MAX_AGE_DAYS,
} from '../src/features/catalog/pdp/priceDrop.ts';

const NOW = new Date('2026-11-26T10:00:00Z');

test('a real drop says how much and when', () => {
  const drop = describePriceDrop(5000, 4500, '2026-11-14T09:00:00Z', NOW);
  assert.ok(drop);
  assert.equal(drop.dropRupees, 5);
  assert.equal(drop.dayLabel, '14 Nov');
  assert.equal(drop.ageDays, 12);
});

test('a rise is not a drop', () => {
  assert.equal(describePriceDrop(4500, 5000, '2026-11-14T09:00:00Z', NOW), null);
});

test('no change, or no history, says nothing', () => {
  assert.equal(describePriceDrop(4500, 4500, '2026-11-14T09:00:00Z', NOW), null);
  assert.equal(describePriceDrop(null, 4500, null, NOW), null);
  assert.equal(describePriceDrop(4500, undefined, '2026-11-14T09:00:00Z', NOW), null);
});

test('an unreadable timestamp is not a date', () => {
  assert.equal(describePriceDrop(5000, 4500, 'not-a-date', NOW), null);
});

test('a change older than the cutoff is history, not news', () => {
  const old = new Date(NOW.getTime() - (PRICE_DROP_MAX_AGE_DAYS + 1) * 86_400_000).toISOString();
  assert.equal(describePriceDrop(5000, 4500, old, NOW), null);
  const edge = new Date(NOW.getTime() - 10 * 86_400_000).toISOString();
  assert.ok(describePriceDrop(5000, 4500, edge, NOW));
});

test('a future timestamp is not a drop that happened', () => {
  assert.equal(describePriceDrop(5000, 4500, '2027-01-01T00:00:00Z', NOW), null);
});
