/**
 * "Order again" — the free path, pinned.
 *
 * Two properties matter and both are cheap to test:
 *
 *   1. The intent is narrow. A repeat costs money, so only an explicit marker
 *      may reach it; "order track kaise kare" and "order kahan hai" must stay
 *      where they are.
 *   2. The reply is a transcription. Item count, quantity and price come from
 *      the row; a row that cannot be read returns null so the caller degrades to
 *      the model instead of inventing a list.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  directPlan,
  formatRepeatAnswer,
  REPEAT_ITEM_LIMIT,
  repeatOrderQuestion,
} from '../../../supabase/functions/_shared/directAnswers.ts';

const order = {
  order_number: 'ZAF-1001',
  status: 'delivered',
  total_paise: 24550,
  items: [
    { name: 'Amul Taaza Milk 1L', qty: 2, unit_price_paise: 7200 },
    { name: 'Britannia Bread', qty: 1, unit_price_paise: 4500 },
  ],
};

test('an explicit repeat marker reaches the free path', () => {
  for (const q of [
    'wohi order phir se',
    'repeat my last order',
    'same order again',
    'pichhla order dobara',
    'fir se order karna hai',
    'मेरा पिछला ऑर्डर फिर से',
    'वही ऑर्डर दोबारा',
  ]) {
    assert.equal(repeatOrderQuestion(q), true, q);
    assert.equal(directPlan(q, 'customer', 'user'), 'get_last_order_items', q);
  }
});

test('a status question is not a repeat', () => {
  for (const q of ['mera order kahan hai', 'mere order ka status']) {
    assert.equal(repeatOrderQuestion(q), false, q);
    assert.equal(directPlan(q, 'customer', 'user'), 'get_my_orders', q);
  }
  /* "kaise" is a how-to and "kab aayega" has no possessive: both stay on the
     model path rather than being answered from the wrong row. */
  assert.equal(directPlan('order track kaise kare', 'customer', 'user'), null);
  assert.equal(directPlan('order kab aayega', 'customer', 'user'), null);
});

test('a bare order word never reaches the repeat path', () => {
  for (const q of ['order', 'naya order', 'order karna hai', 'biryani order kar do']) {
    assert.equal(repeatOrderQuestion(q), false, q);
  }
});

test('staff and anonymous sessions get no personal repeat', () => {
  assert.equal(directPlan('repeat my last order', 'merchant', 'user'), null);
  assert.equal(directPlan('repeat my last order', 'customer', 'anon'), null);
});

test('the reply lists the items with quantity and price', () => {
  const text = formatRepeatAnswer(order, 'en');
  assert.ok(text);
  assert.match(text, /ZAF-1001/);
  assert.match(text, /₹245\.50|₹245\.5/);
  assert.match(text, /2 × Amul Taaza Milk 1L/);
  assert.match(text, /1 × Britannia Bread/);
  assert.match(text, /haan/i);
});

test('the reply is localised, not transliterated English', () => {
  const hi = formatRepeatAnswer(order, 'hi');
  const latn = formatRepeatAnswer(order, 'hi-Latn');
  const mwr = formatRepeatAnswer(order, 'mwr');
  assert.match(String(hi), /आपका पिछला ऑर्डर/);
  assert.match(String(latn), /Aapka pichhla order/);
  assert.match(String(mwr), /थारो पिछलो ऑर्डर/);
  for (const text of [hi, latn, mwr]) assert.doesNotMatch(String(text), /Your last order/);
});

test('a long order is trimmed to the limit, and says how much it hid', () => {
  const big = {
    ...order,
    items: Array.from({ length: REPEAT_ITEM_LIMIT + 3 }, (_, i) => ({
      name: `Item ${i + 1}`,
      qty: 1,
      unit_price_paise: 1000,
    })),
  };
  const text = String(formatRepeatAnswer(big, 'en'));
  assert.equal((text.match(/• /g) ?? []).length, REPEAT_ITEM_LIMIT);
  assert.match(text, /and 3 more items/);
});

test('no order yet is said plainly', () => {
  const text = String(formatRepeatAnswer({ items: [] }, 'en'));
  assert.match(text, /not ordered anything yet/);
});

test('a row we cannot read returns null, so the model answers instead', () => {
  assert.equal(formatRepeatAnswer(null, 'en'), null);
  assert.equal(formatRepeatAnswer({ order_number: 'ZAF-1' }, 'en'), null);
  assert.equal(formatRepeatAnswer({ order_number: 'ZAF-1', items: [] }, 'en'), null);
  assert.equal(
    formatRepeatAnswer({ order_number: 'ZAF-1', items: [{ name: '', qty: 2 }] }, 'en'),
    null,
  );
});

test('a missing price is omitted rather than printed as zero', () => {
  const text = String(
    formatRepeatAnswer(
      { order_number: 'ZAF-2', items: [{ name: 'Curd 400g', qty: 1 }] },
      'en',
    ),
  );
  assert.match(text, /1 × Curd 400g/);
  assert.doesNotMatch(text, /₹0/);
});
