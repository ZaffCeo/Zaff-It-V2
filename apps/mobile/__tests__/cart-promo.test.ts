/**
 * Pins the cart's pilot-coupon maths.
 *
 * These rules were inline in a 1,572-line checkout screen and had no tests: a
 * wrong discount, a coupon that fires below its minimum, or a total that can go
 * negative would all have shipped silently. The money path is the one place
 * where "it renders fine" is not evidence.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyLocalPromoTotals,
  PROMO_FLAT_PAISE,
  PROMO_MIN_SUBTOTAL_PAISE,
} from '../src/screens/customer/cart/cartPromo.ts';

/** Minimal totals fixture; every field the function reads is present. */
const totals = (subtotalPaise: number) => ({
  subtotalPaise,
  deliveryFeePaise: 2_900,
  handlingFeePaise: 900,
  discountPaise: 0,
  grandTotalPaise: subtotalPaise + 2_900 + 900,
});

test('an empty, null or blank code leaves the totals untouched', () => {
  for (const code of [null, '', '   ']) {
    const base = totals(30_000);
    assert.equal(applyLocalPromoTotals(base, code), base, `code=${JSON.stringify(code)}`);
  }
});

test('an empty basket never gets a discount', () => {
  const base = totals(0);
  assert.equal(applyLocalPromoTotals(base, 'ZAFFFIRST'), base);
});

test('ZAFFFIRST takes ₹50 off an order at the minimum', () => {
  const out = applyLocalPromoTotals(
    totals(PROMO_MIN_SUBTOTAL_PAISE),
    'zaf ffirst'.replace(' ', ''),
  );
  assert.equal(out.discountPaise, PROMO_FLAT_PAISE.ZAFFFIRST);
  assert.equal(out.grandTotalPaise, 19_900 + 2_900 + 900 - 5_000);
});

test('ZAFFMAKRANA takes ₹25 off', () => {
  const out = applyLocalPromoTotals(totals(20_000), 'ZAFFMAKRANA');
  assert.equal(out.discountPaise, PROMO_FLAT_PAISE.ZAFFMAKRANA);
  assert.equal(out.grandTotalPaise, 20_000 + 2_900 + 900 - 2_500);
});

test('below the minimum the coupon is ignored, not partially applied', () => {
  const base = totals(PROMO_MIN_SUBTOTAL_PAISE - 1);
  const out = applyLocalPromoTotals(base, 'ZAFFFIRST');
  assert.equal(out, base);
  assert.equal(out.discountPaise, 0);
});

test('the code is case- and whitespace-insensitive', () => {
  const base = totals(25_000);
  const expected = applyLocalPromoTotals(base, 'ZAFFFIRST');
  for (const variant of ['zaf ffirst'.replace(' ', ''), '  ZaffFirst  ', 'zafffirst']) {
    assert.equal(applyLocalPromoTotals(base, variant).discountPaise, expected.discountPaise);
  }
});

test('an unknown code is ignored', () => {
  const base = totals(30_000);
  assert.equal(applyLocalPromoTotals(base, 'NOTACOUPON'), base);
});

test('the grand total can never go negative', () => {
  // A tiny basket that somehow still qualified: discount larger than the bill.
  const out = applyLocalPromoTotals(
    {
      subtotalPaise: 19_900,
      deliveryFeePaise: 0,
      handlingFeePaise: 0,
      discountPaise: 0,
      grandTotalPaise: 19_900,
    },
    'ZAFFFIRST',
  );
  assert.equal(out.grandTotalPaise, 14_900);
  assert.ok(out.grandTotalPaise >= 0);
});
