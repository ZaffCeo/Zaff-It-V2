/**
 * The category grid's column count, pinned.
 *
 * The tiles are the first thing a customer sees and the only place the app shows
 * sixteen names in one viewport. Four across a 360dp phone left a 74pt card and a
 * ~64pt label box, which broke "Pharmacy" into "Pharmac / y" and "Hardware" into
 * "Hardwar / e" — a rendering bug that reads as a typo in the catalogue.
 *
 * These assertions are the rule: a narrow row gets three columns, a wide row gets
 * four, and the widths plus the gaps always add back up to the row.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRID_GAP,
  cardWidthFor,
  columnsFor,
  rowCardWidthFor,
} from '../src/features/catalogue/gridMath.ts';

/** 360dp phone minus the 12pt screen padding on each side. */
const NARROW_ROW = 360 - 24;
/** iPhone 14 / Pixel 7 class. */
const WIDE_ROW = 412 - 24;

test('a 360dp phone gets three columns, wide enough to hold the longest label', () => {
  assert.equal(columnsFor(NARROW_ROW), 3);
  const width = cardWidthFor(NARROW_ROW);
  assert.ok(width >= 96, `card is ${width}pt, needs >= 96 for an 8-character word`);
});

test('a 412dp phone keeps the designed four columns', () => {
  assert.equal(columnsFor(WIDE_ROW), 4);
});

test('widths and gaps add back up to the row, at both densities', () => {
  for (const row of [NARROW_ROW, WIDE_ROW, 768]) {
    const columns = columnsFor(row);
    const total = cardWidthFor(row) * columns + GRID_GAP * (columns - 1);
    assert.ok(Math.abs(total - row) < 0.001, `${row}pt row sums to ${total}pt`);
  }
});

test('an unmeasured row falls back to a positive width instead of NaN', () => {
  assert.ok(Number.isFinite(cardWidthFor(0)) && cardWidthFor(0) > 0);
  assert.ok(Number.isFinite(rowCardWidthFor(0)) && rowCardWidthFor(0) > 0);
});

test('single-line category rows show 4 cards plus a peek of the 5th on phones', () => {
  const w390 = rowCardWidthFor(390, 16);
  assert.ok(w390 >= 80 && w390 <= 90, `390dp row card is ${w390}pt`);
  const fifthStartsAt = 16 + w390 * 4 + GRID_GAP * 4;
  assert.ok(fifthStartsAt < 380 && fifthStartsAt > 340, `5th card peek starts at ${fifthStartsAt}`);

  const w360 = rowCardWidthFor(360, 16);
  assert.ok(w360 >= 82, `360dp horizontal card stays wide enough for whole words (${w360}pt)`);

  const wTablet = rowCardWidthFor(768, 16);
  assert.ok(wTablet * 8 + GRID_GAP * 7 <= 768 - 32 + 0.01, 'all 8 tiles fit in one tablet row');
});

