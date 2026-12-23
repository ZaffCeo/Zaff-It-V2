/**
 * The numbers a customer reads one second before paying cash.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildCheckoutSummary, type SummaryLine } from '../src/features/checkout/summary.ts';

function line(overrides: Partial<SummaryLine> = {}): SummaryLine {
  return {
    storeProductId: 'sp-1',
    name: 'Aloo',
    qty: 1,
    unitPricePaise: 2_000,
    available: true,
    ...overrides,
  };
}

test('the total is cart plus delivery, and nothing else', () => {
  const summary = buildCheckoutSummary([line({ qty: 10 })]); // ₹200
  assert.equal(summary.totals.cartPaise, 20_000);
  assert.equal(summary.totals.deliveryPaise, 1_500);
  assert.equal(summary.totals.totalPaise, 21_500);
});

test('an unavailable line blocks the order instead of being quietly dropped', () => {
  const summary = buildCheckoutSummary([
    line({ storeProductId: 'sp-1' }),
    line({ storeProductId: 'sp-2', available: false }),
  ]);
  assert.equal(summary.blocked, true);
  assert.deepEqual(summary.blockedLineIds, ['sp-2']);
  // And it is not charged for.
  assert.equal(summary.totals.cartPaise, 2_000);
});

test('a zero-quantity line is not a line', () => {
  const summary = buildCheckoutSummary([
    line({ qty: 0 }),
    line({ storeProductId: 'sp-2', qty: 2 }),
  ]);
  assert.equal(summary.lines.length, 1);
  assert.equal(summary.itemCount, 2);
});

test('the cheaper-delivery hint appears only one step away from free', () => {
  const summary = buildCheckoutSummary([line({ unitPricePaise: 1_000, qty: 15 })]); // ₹150
  assert.equal(summary.freeDelivery, false);
  assert.equal(summary.spendForCheaperDeliveryPaise, 4_900); // to ₹199
});

test('at free delivery the hint stops instead of saying "add ₹0"', () => {
  const summary = buildCheckoutSummary([line({ qty: 30 })]); // ₹300
  assert.equal(summary.freeDelivery, true);
  assert.equal(summary.totals.deliveryPaise, 0);
  assert.equal(summary.spendForCheaperDeliveryPaise, null);
});

test('an empty cart never claims free delivery', () => {
  const summary = buildCheckoutSummary([]);
  assert.equal(summary.freeDelivery, false);
  assert.equal(summary.totals.totalPaise, 0);
  assert.equal(summary.blocked, false);
});
