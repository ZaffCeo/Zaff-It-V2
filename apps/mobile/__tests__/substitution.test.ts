/**
 * Substitution rules. The dangerous failure here is not a missing offer — it is a swap
 * that happens without the customer, or a delta that gets rounded away.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateSubstitutions,
  recordConsent,
  refundInsteadOfSubstitution,
  type SubstitutionCandidate,
} from '../src/features/orders/logic/substitution.ts';

const original = {
  product_id: 'amul-500',
  name: 'Amul Butter 500g',
  category_name: 'Dairy & Breakfast',
  unit_label: '500 g',
  selling_price_paise: 28_000,
  available_to_sell: 0,
};

const candidate = (
  over: Partial<SubstitutionCandidate> & { product_id: string },
): SubstitutionCandidate => ({
  name: `Item ${over.product_id}`,
  category_name: 'Dairy & Breakfast',
  unit_label: '500 g',
  selling_price_paise: 28_000,
  available_to_sell: 4,
  ...over,
});

test('a sold-out alternative is not an offer', () => {
  const offers = evaluateSubstitutions({
    original,
    candidates: [candidate({ product_id: 'a', available_to_sell: 0 })],
  });
  assert.equal(offers.length, 0);
});

test('a different category with a different unit is not a substitute', () => {
  const offers = evaluateSubstitutions({
    original,
    candidates: [
      candidate({ product_id: 'battery', category_name: 'Electronics', unit_label: '1 pc' }),
    ],
  });
  assert.equal(offers.length, 0);
});

test('the price difference is exact and never rounded away', () => {
  const [offer] = evaluateSubstitutions({
    original,
    candidates: [candidate({ product_id: 'cheaper', selling_price_paise: 26_500 })],
  });
  assert.equal(offer?.price_delta_paise, -1_500);
  assert.equal(offer?.needs_explicit_approval, false, 'cheaper swaps are a suggestion');
});

test('a more expensive swap needs explicit approval', () => {
  const [offer] = evaluateSubstitutions({
    original,
    candidates: [
      candidate({ product_id: 'bigger', unit_label: '1 kg', selling_price_paise: 55_000 }),
    ],
  });
  assert.equal(offer?.needs_explicit_approval, true);
  assert.equal(offer?.price_delta_paise, 27_000);
});

test('closest offers come first: same category and unit, then smallest delta', () => {
  const offers = evaluateSubstitutions({
    original,
    candidates: [
      candidate({
        product_id: 'far',
        category_name: 'Bakery',
        unit_label: '500 g',
        selling_price_paise: 28_000,
      }),
      candidate({ product_id: 'close-cheap', selling_price_paise: 27_000 }),
      candidate({ product_id: 'close-exact', selling_price_paise: 28_000 }),
    ],
  });
  assert.deepEqual(
    offers.map((offer) => offer.product_id),
    ['close-exact', 'close-cheap', 'far'],
  );
});

test('the original product is never offered as its own substitute', () => {
  const offers = evaluateSubstitutions({
    original,
    candidates: [candidate({ product_id: 'amul-500' })],
  });
  assert.equal(offers.length, 0);
});

test('consent is a customer act, with a channel and a timestamp', () => {
  const at = new Date('2026-11-26T10:00:00.000Z');
  const consent = recordConsent({
    orderId: 'o1',
    originalProductId: 'amul-500',
    replacementProductId: 'amul-250',
    priceDeltaPaise: -14_000,
    channel: 'in_app',
    now: at,
  });
  assert.equal(consent.approved_by, 'customer');
  assert.equal(consent.approved_at, at.toISOString());
  assert.equal(consent.channel, 'in_app');
});

test('refund is an answer that needs no product', () => {
  const consent = refundInsteadOfSubstitution('o1', 'amul-500');
  assert.equal(consent.price_delta_paise, 0);
  assert.equal(consent.replacement_product_id, consent.original_product_id);
});
