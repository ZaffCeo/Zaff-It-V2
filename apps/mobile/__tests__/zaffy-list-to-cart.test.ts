import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatCartFromListReply,
  planCartFromList,
  type CatalogueOffer,
} from '../../../supabase/functions/_shared/listToCart.ts';

const offer = (over: Partial<CatalogueOffer>): CatalogueOffer => ({
  product_id: 'p1',
  store_id: 's1',
  store_name: 'Sharma Kirana',
  name: 'Milk',
  selling_price_paise: 6000,
  available_to_sell: 10,
  rank: 1,
  ...over,
});

test('one shop that covers everything fills everything', () => {
  const plan = planCartFromList(
    [
      { name: 'doodh', qty: 2 },
      { name: 'bread', qty: 1 },
    ],
    [
      [offer({ product_id: 'milk', name: 'Milk' })],
      [offer({ product_id: 'bread', name: 'Bread', rank: 0.9 })],
    ],
  );
  assert.equal(plan.storeId, 's1');
  assert.deepEqual(
    plan.filled.map((line) => [line.productId, line.qty]),
    [
      ['milk', 2],
      ['bread', 1],
    ],
  );
  assert.deepEqual(plan.missing, []);
});

test('the shop that covers the most lines wins, and the rest say where they are', () => {
  const plan = planCartFromList(
    [
      { name: 'doodh', qty: 1 },
      { name: 'bread', qty: 1 },
      { name: 'chai patti', qty: 1 },
    ],
    [
      [offer({ store_id: 's1' })],
      [offer({ store_id: 's1', product_id: 'bread', name: 'Bread' })],
      [offer({ store_id: 's2', store_name: 'Gupta Store', product_id: 'tea', name: 'Tea' })],
    ],
  );
  assert.equal(plan.storeId, 's1');
  assert.equal(plan.filled.length, 2);
  assert.deepEqual(plan.missing, [{ name: 'chai patti', reason: 'other_store' }]);
});

test('an equal-coverage tie goes to the cheaper shop, not to whichever came first', () => {
  const plan = planCartFromList(
    [{ name: 'doodh', qty: 1 }],
    [
      [
        offer({ store_id: 's2', store_name: 'Gupta Store', selling_price_paise: 6200 }),
        offer({ store_id: 's1', selling_price_paise: 5500 }),
      ],
    ],
  );
  assert.equal(plan.storeId, 's1');
});

test('a weak match is not bought to make the shop look like it had it', () => {
  /* "doodh" against a shop that stocks "Doodh Soap": the best match for the
   * line is at the other store, so the soap must not be added. */
  const plan = planCartFromList(
    [{ name: 'doodh', qty: 1 }],
    [
      [
        offer({ store_id: 's2', product_id: 'soap', name: 'Doodh Soap', rank: 0.2 }),
        offer({ store_id: 's1', product_id: 'milk', name: 'Milk', rank: 1 }),
      ],
    ],
  );
  assert.equal(plan.storeId, 's1');
  assert.deepEqual(
    plan.filled.map((line) => line.productId),
    ['milk'],
  );
});

test('nothing in stock reads as out of stock, not as a catalogue miss', () => {
  const plan = planCartFromList([{ name: 'doodh', qty: 1 }], [[offer({ available_to_sell: 0 })]]);
  assert.equal(plan.storeId, null);
  assert.deepEqual(plan.missing, [{ name: 'doodh', reason: 'out_of_stock' }]);
});

test('no offers at all reads as not found', () => {
  const plan = planCartFromList([{ name: 'unicorn', qty: 1 }], [[]]);
  assert.deepEqual(plan.missing, [{ name: 'unicorn', reason: 'not_found' }]);
});

test('quantity is clamped to what is actually on the shelf', () => {
  const plan = planCartFromList([{ name: 'doodh', qty: 6 }], [[offer({ available_to_sell: 2 })]]);
  assert.equal(plan.filled[0].qty, 2);
});

test('the reply names the shop, the count and each reason in the customer language', () => {
  const plan = planCartFromList(
    [
      { name: 'doodh', qty: 1 },
      { name: 'bread', qty: 1 },
      { name: 'eggs', qty: 1 },
    ],
    [[offer({})], [offer({ available_to_sell: 0, product_id: 'b', name: 'Bread' })], []],
  );
  const en = formatCartFromListReply(plan, 'en');
  assert.match(en, /^Put 1 item in your cart from Sharma Kirana\./);
  assert.match(en, /Not in the catalogue: eggs\./);
  assert.match(en, /Out of stock right now: bread\./);

  const hi = formatCartFromListReply(plan, 'hi');
  assert.match(hi, /कार्ट में डाल दीं/);
  assert.match(hi, /स्टॉक में नहीं/);
});

test('a plan that filled nothing says the cart is untouched', () => {
  const plan = planCartFromList([{ name: 'unicorn', qty: 1 }], [[]]);
  assert.match(formatCartFromListReply(plan, 'en'), /cart is untouched/);
});
