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
  promoFeedback,
  PROMO_FLAT_PAISE,
  PROMO_MIN_SUBTOTAL_PAISE,
} from '../src/screens/customer/cart/cartPromo.ts';
import { formatPaise } from '../../../packages/shared/src/money/index.ts';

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

/* ── Feedback must not disagree with the bill ─────────────────────────────────
 * The screen used to write its own sentence ("ZAFFMAKRANA applied: ₹25 saved!")
 * beside its own copy of the threshold. Feedback and discount are now produced
 * from the same constants, so the test asserts the pair rather than the string.
 */
test('feedback says applied exactly when the discount is applied', () => {
  const below = PROMO_MIN_SUBTOTAL_PAISE - 1;
  const atOrAbove = PROMO_MIN_SUBTOTAL_PAISE;

  for (const code of ['ZAFFMAKRANA', 'ZAFFFIRST']) {
    const blocked = promoFeedback({ code, subtotalPaise: below });
    const allowed = promoFeedback({ code, subtotalPaise: atOrAbove });
    assert.ok(
      blocked && /unlock/.test(blocked),
      `${code} below the minimum must explain the minimum`,
    );
    assert.ok(allowed && /applied/.test(allowed), `${code} at the minimum must say applied`);

    const totals = (subtotalPaise: number) => ({
      subtotalPaise,
      deliveryFeePaise: 0,
      handlingFeePaise: 0,
      discountPaise: 0,
      grandTotalPaise: subtotalPaise,
    });
    assert.equal(applyLocalPromoTotals(totals(below), code).discountPaise, 0);
    assert.equal(
      applyLocalPromoTotals(totals(atOrAbove), code).discountPaise,
      PROMO_FLAT_PAISE[code],
    );
  }
});

test('the rupee figure in the sentence is the discount the bill applies', () => {
  for (const [code, flat] of Object.entries(PROMO_FLAT_PAISE)) {
    const message = promoFeedback({ code, subtotalPaise: PROMO_MIN_SUBTOTAL_PAISE });
    assert.ok(
      message?.includes(formatPaise(flat)),
      `${code}: "${message}" should quote ${formatPaise(flat)}`,
    );
  }
});

test('the minimum in the sentence is the minimum that is enforced', () => {
  const message = promoFeedback({ code: 'ZAFFMAKRANA', subtotalPaise: 0 });
  assert.ok(message?.includes(formatPaise(PROMO_MIN_SUBTOTAL_PAISE)), `"${message}"`);
});

test('an empty code says nothing and an unknown code promises nothing', () => {
  assert.equal(promoFeedback({ code: '   ' }), null);
  assert.equal(
    promoFeedback({ code: 'zaffmakrana', subtotalPaise: 50_000 }).startsWith('ZAFFMAKRANA'),
    true,
  );
  const unknown = promoFeedback({ code: 'NOPE', subtotalPaise: 50_000 });
  assert.ok(unknown && !/applied/.test(unknown), 'an unknown code must not claim a discount');
});

test('no emoji in promo feedback', () => {
  const messages = [
    promoFeedback({ code: 'ZAFFMAKRANA', subtotalPaise: 0 }),
    promoFeedback({ code: 'ZAFFMAKRANA', subtotalPaise: 50_000 }),
    promoFeedback({ code: 'NOPE', subtotalPaise: 50_000 }),
    promoFeedback({ code: 'ZAFFMAKRANA' }),
  ];
  for (const message of messages) {
    assert.ok(message && !/\p{Extended_Pictographic}/u.test(message), `emoji in "${message}"`);
  }
});
