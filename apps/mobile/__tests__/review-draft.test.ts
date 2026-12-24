import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  REVIEW_COMMENT_MAX,
  alreadyReviewedKeys,
  draftIsEmpty,
  remainingChars,
  toInsertRows,
} from '../src/features/customer/hooks/reviewDraft.ts';

const lines = [
  { storeProductId: 'sp-1', productName: 'Banana', unitLabel: '12 pcs' },
  { storeProductId: 'sp-2', productName: 'Milk', unitLabel: '500 ml' },
];

test('an untouched form sends nothing', () => {
  assert.equal(draftIsEmpty({ ratings: {}, notes: {} }), true);
  assert.deepEqual(toInsertRows('o1', 'u1', lines, { ratings: {}, notes: {} }), []);
});

test('only rated lines become rows', () => {
  const rows = toInsertRows('o1', 'u1', lines, { ratings: { 'sp-2': 4 }, notes: {} });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].store_product_id, 'sp-2');
  assert.equal(rows[0].rating, 4);
  assert.equal(rows[0].comment, null);
});

test('a rating outside 1..5 is not a rating', () => {
  const rows = toInsertRows('o1', 'u1', lines, { ratings: { 'sp-1': 0, 'sp-2': 6 }, notes: {} });
  assert.deepEqual(rows, []);
});

test('notes are trimmed, capped, and empty notes stay null', () => {
  const long = 'x'.repeat(REVIEW_COMMENT_MAX + 40);
  const [row] = toInsertRows('o1', 'u1', lines, {
    ratings: { 'sp-1': 5 },
    notes: { 'sp-1': `  ${long}  ` },
  });
  assert.equal(row.comment?.length, REVIEW_COMMENT_MAX);
  const [blank] = toInsertRows('o1', 'u1', lines, {
    ratings: { 'sp-1': 5 },
    notes: { 'sp-1': '   ' },
  });
  assert.equal(blank.comment, null);
});

test('the counter never goes negative', () => {
  assert.equal(remainingChars(undefined), REVIEW_COMMENT_MAX);
  assert.equal(remainingChars('abc'), REVIEW_COMMENT_MAX - 3);
  assert.equal(remainingChars('x'.repeat(REVIEW_COMMENT_MAX + 10)), 0);
});

test('already-reviewed lines are known by store_product id', () => {
  const keys = alreadyReviewedKeys(['sp-2']);
  assert.equal(keys.has('sp-2'), true);
  assert.equal(keys.has('sp-1'), false);
});
