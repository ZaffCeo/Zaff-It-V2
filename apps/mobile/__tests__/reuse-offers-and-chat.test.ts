/**
 * Two promises that are easy to get subtly wrong.
 *
 *   1. A Tap-to-Offer chip must never be below the seller's floor. The database policy
 *      already refuses such an offer; this test exists so the customer never *sees* the
 *      chip in the first place, which is the difference between a rejection and an insult.
 *
 *   2. A chat message must lose its phone number, link and UPI handle *before* the row
 *      is written. The masked text is the only text that exists.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EMPTY_DRAFT,
  draftToRow,
  offerPresets,
  validateDraft,
} from '../src/core/reuse/reuseModel.ts';
import { MASK, isClean, maskMessage } from '../src/core/reuse/maskedChat.ts';

/* ── Tap-to-Offer ───────────────────────────────────────────────────────── */

test('three chips, all below the asking price, none of them a bid for the asking price', () => {
  const chips = offerPresets({ price_paise: 3200000, rent_per_day_paise: null });
  assert.deepEqual(chips, [2880000, 2560000, 2240000]);
  assert.ok(chips.every((paise) => paise < 3200000));
});

test('the seller’s floor removes chips instead of letting the app invite a no', () => {
  /* ₹32,000 asking, floor ₹27,000: the 80% chip (₹25,600) and 70% chip are gone, and
   * what is left is still a real offer. */
  const chips = offerPresets({
    price_paise: 3200000,
    rent_per_day_paise: null,
    min_offer_paise: 2700000,
  });
  assert.deepEqual(chips, [2880000]);
});

test('a floor above every preset leaves no chips at all — Buy Now is the only door', () => {
  const chips = offerPresets({
    price_paise: 1000000,
    rent_per_day_paise: null,
    min_offer_paise: 990000,
  });
  assert.deepEqual(chips, []);
});

test('a rental offers against the day rate, and a priceless listing offers nothing', () => {
  assert.deepEqual(
    offerPresets({ price_paise: null, rent_per_day_paise: 6000 }),
    [5400, 4800, 4200],
  );
  assert.deepEqual(offerPresets({ price_paise: null, rent_per_day_paise: null }), []);
});

test('chips are rupees-with-paise-of-zero, so a chip never reads ₹7,649', () => {
  const chips = offerPresets({ price_paise: 84999, rent_per_day_paise: null });
  assert.ok(chips.every((paise) => paise % 100 === 0));
});

/* ── masked chat ───────────────────────────────────────────────────────── */

test('a phone number never reaches the row', () => {
  const result = maskMessage('call me on 9876543210, I am home after 6');
  assert.equal(result.masked, 1);
  assert.ok(!result.body.includes('9876543210'));
  assert.equal(result.body, `call me on ${MASK}, I am home after 6`);
});

test('a number with a country code and a space is one mask, not two', () => {
  const result = maskMessage('+91 98765 43210');
  assert.equal(result.body, MASK);
  assert.equal(result.masked, 1, 'one number is one mask, however it was typed');
});

test('links, UPI handles and e-mail addresses go too', () => {
  for (const input of [
    'see https://imgur.com/a/xyz',
    'my upi is ramesh@okhdfcbank',
    'mail me at ramesh.k@gmail.com',
    'check zaffdeals.shop for the same thing',
  ]) {
    assert.equal(isClean(input), false, input);
    assert.ok(!maskMessage(input).body.includes('@'), input);
  }
});

test('the words people use when they are about to leave the app are hidden', () => {
  assert.equal(maskMessage('scan this code').body, MASK);
  assert.equal(maskMessage('what is your QR').body, `what is your ${MASK}`);
});

test('a normal message survives untouched, digits and all', () => {
  for (const input of [
    'Is the sofa still available?',
    'Can I pick it up at 5?',
    'I have 2 chairs, both wooden',
    'The table is 4 feet by 2 feet',
  ]) {
    assert.equal(maskMessage(input).body, input, input);
    assert.equal(maskMessage(input).masked, 0, input);
  }
});

/* ── the seller's floor, and how the thing travels ──────────────────────── */

const messages = {
  title: 'title',
  price: 'price',
  rent: 'rent',
  deposit: 'deposit',
  description: 'description',
  floor: 'floor',
};

test('a floor above the asking price is refused before it is posted', () => {
  const errors = validateDraft(
    { ...EMPTY_DRAFT, title: 'Sofa', priceRupees: '5000', minOfferRupees: '5000' },
    messages,
  );
  /* Equal is refused too: a floor at the asking price means no chip can exist, so the
   * seller would have a listing nobody can bid on and would never know why. */
  assert.equal(errors.minOfferRupees, 'floor');
});

test('a floor of nine rupees is refused, and a blank floor is simply no floor', () => {
  assert.equal(
    validateDraft(
      { ...EMPTY_DRAFT, title: 'Sofa', priceRupees: '5000', minOfferRupees: '9' },
      messages,
    ).minOfferRupees,
    'floor',
  );
  assert.equal(
    validateDraft({ ...EMPTY_DRAFT, title: 'Sofa', priceRupees: '5000' }, messages).minOfferRupees,
    undefined,
  );
});

test('the floor and the delivery mode travel to the row, and the floor stays private', () => {
  const row = draftToRow(
    {
      ...EMPTY_DRAFT,
      title: 'Sofa',
      priceRupees: '8500',
      minOfferRupees: '6000',
      deliveryMode: 'doorstep_check',
    },
    'seller-9',
    null,
  );
  assert.equal(row.min_offer_paise, 600000);
  assert.equal(row.delivery_mode, 'doorstep_check');
  /* Nothing in the row a public read could use to advertise the floor downward. */
  assert.equal(JSON.stringify(row).includes('lowest'), false);
});

test('a self-pickup listing with no floor is the plain, cheap case', () => {
  const row = draftToRow(
    { ...EMPTY_DRAFT, title: 'Chair', priceRupees: '900' },
    'seller-9',
    'zone-1',
  );
  assert.equal(row.min_offer_paise, null);
  assert.equal(row.delivery_mode, 'self_pickup');
});
