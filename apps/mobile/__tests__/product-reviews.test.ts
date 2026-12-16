import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  emptyRatingSummary,
  formatReviewDate,
  summarizeRatings,
  toReviewLines,
} from '../src/features/catalog/pdp/productReviews.ts';

const row = (over: Partial<Record<string, unknown>> = {}) => ({
  review_count: 4,
  average_rating: 4.25,
  five_star: 2,
  four_star: 1,
  three_star: 1,
  two_star: 0,
  one_star: 0,
  ...over,
});

test('no summary means no block, not a zero rating', () => {
  assert.equal(summarizeRatings(null), null);
  assert.equal(summarizeRatings(undefined), null);
});

test('a summary of zeros is the honest empty state', () => {
  const summary = summarizeRatings(
    row({ review_count: 0, average_rating: null, five_star: 0, four_star: 0, three_star: 0 }),
  );
  assert.deepEqual(summary, emptyRatingSummary);
});

test('the bars add up to the count and carry their own shares', () => {
  const summary = summarizeRatings(row())!;
  assert.equal(summary.reviewCount, 4);
  assert.equal(summary.average, 4.3);
  assert.deepEqual(
    summary.bars.map((b) => b.stars),
    [5, 4, 3, 2, 1],
  );
  assert.deepEqual(
    summary.bars.map((b) => b.count),
    [2, 1, 1, 0, 0],
  );
  assert.deepEqual(
    summary.bars.map((b) => b.share),
    [0.5, 0.25, 0.25, 0, 0],
  );
});

test('postgres bigint arrives as a string and still counts', () => {
  const summary = summarizeRatings(
    row({ five_star: '3', four_star: '1', three_star: '0', review_count: '4' }),
  )!;
  assert.equal(summary.reviewCount, 4);
  assert.equal(summary.bars[0].count, 3);
});

test('an impossible average is recomputed from the stars instead of printed', () => {
  // 2x5 + 1x4 + 1x3 over four reviews = 4.25, so the bars round to 4.3.
  const summary = summarizeRatings(row({ average_rating: 9.5 }))!;
  assert.equal(summary.average, 4.3);
});

test('a review without a usable rating or comment is not drawn', () => {
  const lines = toReviewLines(
    [
      {
        rating: 5,
        comment: 'Very fresh',
        author_label: 'Asha',
        created_at: '2026-11-14T10:00:00Z',
      },
      { rating: null, comment: 'no stars', author_label: 'B', created_at: null },
      { rating: 4, comment: '   ', author_label: 'C', created_at: null },
      { rating: 9, comment: 'out of range', author_label: 'D', created_at: null },
    ],
    'en-IN',
    'Customer',
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0].author, 'Asha');
  assert.equal(lines[0].stars, 5);
  assert.ok(lines[0].date && lines[0].date.includes('2026'));
});

test('a missing author falls back, an unreadable date is dropped', () => {
  const [line] = toReviewLines(
    [{ rating: 4, comment: 'Good', author_label: null, created_at: 'not-a-date' }],
    'en-IN',
    'Customer',
  );
  assert.equal(line.author, 'Customer');
  assert.equal(line.date, null);
});

test('a broken timestamp never throws', () => {
  assert.equal(formatReviewDate('', 'en-IN'), null);
  assert.equal(formatReviewDate('0000-00-00', 'en-IN'), null);
});
