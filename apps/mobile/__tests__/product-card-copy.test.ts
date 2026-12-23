/**
 * The card's two judgement calls: when a brand line earns its space, and when a
 * stock count is a warning. Both are pure, both are cheap to pin, and both were
 * previously decided by whoever last looked at a screenshot.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOW_STOCK_MAX,
  brandEyebrow,
  lowStockCount,
} from '../src/features/home/productCardCopy.ts';

test('a brand that repeats the start of the name is not drawn twice', () => {
  /* The live catalogue is full of this shape, and it is what made the first
   * enhanced card read "ZAFF Fresh / Zaff Fresh Guava (Amrud)". */
  assert.equal(brandEyebrow('Zaff Fresh Guava (Amrud)', 'ZAFF Fresh'), null);
  assert.equal(brandEyebrow('Amul Taaza Toned Milk', 'Amul'), null);
  assert.equal(brandEyebrow('Britannia Good Day Cashew', 'Britannia'), null);
});

test('a brand that adds information is kept as written', () => {
  assert.equal(brandEyebrow('Good Day Cashew', 'Britannia'), 'Britannia');
  assert.equal(brandEyebrow('India Gate Basmati Rice', 'Tata'), 'Tata');
  assert.equal(brandEyebrow('Buttermilk 310ml', '  Amul  '), 'Amul');
});

test('a brand is only hidden on a word boundary', () => {
  assert.equal(brandEyebrow('Amulparlour Special', 'Amul'), 'Amul');
});

test('an absent or blank brand draws nothing', () => {
  assert.equal(brandEyebrow('Loose Coriander', null), null);
  assert.equal(brandEyebrow('Loose Coriander', undefined), null);
  assert.equal(brandEyebrow('Loose Coriander', '   '), null);
  assert.equal(brandEyebrow('Loose Coriander', 42 as unknown as string), null);
});

test('low stock warns from one to five and stays quiet outside it', () => {
  assert.equal(lowStockCount(1), 1);
  assert.equal(lowStockCount(LOW_STOCK_MAX), LOW_STOCK_MAX);
  assert.equal(lowStockCount(LOW_STOCK_MAX + 1), null);
  assert.equal(lowStockCount(24), null, 'the master shelf stocks 24 — that is not low');
});

test('zero stock is "out", not "low"', () => {
  assert.equal(lowStockCount(0), null);
  assert.equal(lowStockCount(-3), null);
});

test('a fractional or corrupt count never renders a fraction', () => {
  assert.equal(lowStockCount(2.7), 2);
  assert.equal(lowStockCount(Number.NaN), null);
  assert.equal(lowStockCount(Number.POSITIVE_INFINITY), null);
});
