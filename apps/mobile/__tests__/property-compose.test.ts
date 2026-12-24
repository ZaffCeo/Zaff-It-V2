import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EMPTY_PROPERTY_DRAFT,
  draftToRow,
  isHomeType,
  parseRupees,
  validateDraft,
  type PropertyDraft,
} from '../src/features/property/propertyCompose.ts';

const good: PropertyDraft = {
  ...EMPTY_PROPERTY_DRAFT,
  title: '2 kamre, Malviya Nagar',
  locality: 'Malviya Nagar',
  priceRupees: '4500',
  depositRupees: '9000',
  brokerageRupees: '0',
};

test('rupees are parsed once, and only real amounts pass', () => {
  assert.equal(parseRupees('4500'), 450000);
  assert.equal(parseRupees('₹4,500'), 450000);
  assert.equal(parseRupees('4500.50'), 450050);
  assert.equal(parseRupees(''), null);
  assert.equal(parseRupees('4 500'), 450000, 'a typed space is not a digit');
  assert.equal(parseRupees('4500.505'), null, 'paise beyond two decimals is a typo');
  assert.equal(parseRupees('free'), null);
});

test('a complete draft posts with nothing to fix', () => {
  assert.deepEqual(validateDraft(good), {});
});

test('the title and the locality have to be saying something', () => {
  assert.equal(validateDraft({ ...good, title: 'ab' }).title, 'title_length');
  assert.equal(validateDraft({ ...good, locality: ' ' }).locality, 'locality_length');
});

test('the price has to be plausible for the intent', () => {
  assert.equal(validateDraft({ ...good, priceRupees: '' }).priceRupees, 'price');
  assert.equal(validateDraft({ ...good, priceRupees: '0' }).priceRupees, 'price');
  assert.equal(
    validateDraft({ ...good, intent: 'sale', priceRupees: '4500' }).priceRupees,
    'price_sale',
    'a ₹4,500 sale is a typo; the deposit box is not the place to fix it',
  );
  assert.equal(
    validateDraft({ ...good, intent: 'sale', priceRupees: '3500000' }).priceRupees,
    undefined,
  );
});

test('bedrooms are required for homes and impossible for everything else', () => {
  assert.equal(isHomeType('flat'), true);
  assert.equal(isHomeType('plot'), false);
  assert.equal(validateDraft({ ...good, bhk: null }).bhk, 'bhk');
  assert.equal(validateDraft({ ...good, propertyType: 'plot', bhk: null }).bhk, undefined);
  assert.equal(draftToRow({ ...good, propertyType: 'plot', bhk: 2 }, 'u1').bhk, null);
  assert.equal(draftToRow({ ...good, propertyType: 'farm' as never }, 'u1').bhk, null);
});

test('a sale never carries a deposit, whatever is typed in the box', () => {
  const sale = { ...good, intent: 'sale' as const, priceRupees: '3500000', depositRupees: '50000' };
  assert.equal(validateDraft(sale).depositRupees, undefined, 'the field is hidden, not an error');
  assert.equal(
    draftToRow(sale, 'u1').deposit_paise,
    null,
    'token money is the fraud this app refuses',
  );
  assert.equal(draftToRow(good, 'u1').deposit_paise, 900000);
});

test('brokerage zero is a real answer and stays zero', () => {
  assert.equal(draftToRow(good, 'u1').brokerage_paise, 0);
  assert.equal(draftToRow({ ...good, brokerageRupees: '2500' }, 'u1').brokerage_paise, 250000);
  assert.equal(
    draftToRow({ ...good, brokerageRupees: 'abc' }, 'u1').brokerage_paise,
    0,
    'garbage in a hidden default falls back to zero rather than NaN in the database',
  );
});

test('photos are capped at four and the owner id is the caller', () => {
  const row = draftToRow(good, 'owner-1', ['a', 'b', 'c', 'd', 'e']);
  assert.equal(row.owner_id, 'owner-1');
  assert.deepEqual(row.photo_urls, ['a', 'b', 'c', 'd']);
  assert.equal(draftToRow(good, 'owner-1').photo_urls.length, 0, 'no photo is allowed');
});

test('the payload carries exactly the columns property_listings expects', () => {
  assert.deepEqual(Object.keys(draftToRow(good, 'u1')).sort(), [
    'bhk',
    'brokerage_paise',
    'deposit_paise',
    'intent',
    'locality',
    'owner_id',
    'photo_urls',
    'price_paise',
    'property_type',
    'title',
  ]);
});
