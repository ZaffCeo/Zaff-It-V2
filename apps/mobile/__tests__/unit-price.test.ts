/**
 * Price per standard unit. The parsing is the risky part — "1 kg" must divide by
 * 1000 g while "500 g" must not, and a count like "12 pcs" must produce nothing
 * at all — so it is pinned here with the numbers, not left to the card.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { unitPriceOf, unitPriceText } from '../src/features/catalogue/unitPrice.ts';

test('mass normalises to paise per 100 g', () => {
  assert.deepEqual(unitPriceOf('1 kg', 5000), { paise: 500, suffix: '100g' });
  assert.deepEqual(unitPriceOf('500 g', 5000), { paise: 1000, suffix: '100g' });
  assert.deepEqual(unitPriceOf('400 g', 4000), { paise: 1000, suffix: '100g' });
  assert.deepEqual(unitPriceOf('1000 g', 9000), { paise: 900, suffix: '100g' });
});

test('volume normalises to paise per litre', () => {
  assert.deepEqual(unitPriceOf('1 L', 7000), { paise: 7000, suffix: 'L' });
  assert.deepEqual(unitPriceOf('500 ml', 3500), { paise: 7000, suffix: 'L' });
  assert.deepEqual(unitPriceOf('2 L', 12000), { paise: 6000, suffix: 'L' });
  // 750 ml at ₹40 -> ₹53.33/L, rounded to the paise
  assert.deepEqual(unitPriceOf('750 ml', 4000), { paise: 5333, suffix: 'L' });
});

test('case, spacing and decimals do not change the answer', () => {
  assert.deepEqual(unitPriceOf('1KG', 5000), unitPriceOf('1 kg', 5000));
  assert.deepEqual(unitPriceOf('  500ml ', 3500), unitPriceOf('500 ml', 3500));
  assert.deepEqual(unitPriceOf('1.5 L', 9000), { paise: 6000, suffix: 'L' });
  assert.deepEqual(unitPriceOf('1 kg', 5000), unitPriceOf('1000 g', 5000));
});

test('counts, sets, lengths and junk produce nothing', () => {
  for (const label of ['12 pcs', '6 pc', '100 pc', '1 set', '1 combo', '1 m', '24 cm', '', '   ']) {
    assert.equal(unitPriceOf(label, 5000), null, label);
  }
  assert.equal(unitPriceOf(null, 5000), null);
  assert.equal(unitPriceOf(undefined, 5000), null);
});

test('a non-positive price has no unit price', () => {
  assert.equal(unitPriceOf('1 kg', 0), null);
  assert.equal(unitPriceOf('1 kg', -5), null);
  assert.equal(unitPriceOf('1 kg', Number.NaN), null);
});

test('the text form uses the caller formatter', () => {
  const format = (paise: number) => `₹${paise / 100}`;
  assert.equal(unitPriceText('500 ml', 3500, format), '₹70/L');
  assert.equal(unitPriceText('1 kg', 5000, format), '₹5/100g');
  assert.equal(unitPriceText('12 pcs', 5000, format), null);
});
