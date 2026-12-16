/**
 * Zaff ReUse's three quiet failure modes.
 *
 *   1. an item offered for "both" disappearing from one of the two tabs — the person
 *      looking for a rented cycle never sees the cycle that is also for sale;
 *   2. a card printing the day rate and hiding the deposit — money that turns up as a
 *      surprise on a doorstep;
 *   3. a neighbour typing a price and getting a database error instead of a sentence.
 *
 * The validator mirrors `178_reuse_listings.sql` on purpose: the database stays the
 * authority, this is the courtesy.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EMPTY_DRAFT,
  draftToRow,
  filterListings,
  priceLine,
  rupeesToPaise,
  validateDraft,
  type ReuseDraft,
  type ReuseListing,
} from '../src/screens/customer/reuse/reuseModel.ts';

const money = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

const listing = (over: Partial<ReuseListing>): ReuseListing => ({
  id: 'l1',
  seller_id: 'u1',
  title: 'Steel almirah',
  description: null,
  category_slug: 'furniture',
  deal: 'sell',
  area: 'Station Road',
  condition: 'good',
  price_paise: 320000,
  rent_per_day_paise: null,
  deposit_paise: null,
  image_url: null,
  created_at: '2026-11-26T10:00:00Z',
  ...over,
});

const MESSAGES = {
  title: 'title',
  price: 'price',
  rent: 'rent',
  deposit: 'deposit',
  description: 'description',
};

test('an item offered for both shows under buying and under renting', () => {
  const both = listing({ deal: 'both', price_paise: 320000, rent_per_day_paise: 5000 });
  const sale = listing({ id: 'l2', deal: 'sell' });
  const rent = listing({ id: 'l3', deal: 'rent', price_paise: null, rent_per_day_paise: 4000 });

  const all = [both, sale, rent];
  assert.deepEqual(
    filterListings(all, 'buy').map((l) => l.id),
    ['l1', 'l2'],
  );
  assert.deepEqual(
    filterListings(all, 'rent').map((l) => l.id),
    ['l1', 'l3'],
  );
  assert.equal(filterListings(all, 'all').length, 3);
  /* The source array is never mutated: the screen re-renders from it. */
  assert.equal(all.length, 3);
});

test('a for-sale card prints the price and nothing else', () => {
  assert.deepEqual(priceLine(listing({}), money, '{price} a day', '{price} deposit'), {
    primary: '₹3,200',
    secondary: null,
  });
});

test('a rental prints the day rate and the deposit together', () => {
  const line = priceLine(
    listing({ deal: 'rent', price_paise: null, rent_per_day_paise: 5000, deposit_paise: 50000 }),
    money,
    '{price} a day',
    '{price} deposit',
  );
  assert.deepEqual(line, { primary: '₹50 a day', secondary: '₹500 deposit' });
  /* No deposit asked for → no deposit line, not "₹0 deposit". */
  assert.deepEqual(
    priceLine(
      listing({ deal: 'rent', price_paise: null, rent_per_day_paise: 5000 }),
      money,
      '{price} a day',
      '{price} deposit',
    ),
    { primary: '₹50 a day', secondary: null },
  );
});

test('"both" leads with the sale price and offers the day rate as the alternative', () => {
  const line = priceLine(
    listing({ deal: 'both', price_paise: 320000, rent_per_day_paise: 5000, deposit_paise: 50000 }),
    money,
    '{price} a day',
    '{price} deposit',
  );
  assert.deepEqual(line, { primary: '₹3,200', secondary: '₹50 a day' });
});

test('a listing with no actionable price prints nothing', () => {
  assert.equal(
    priceLine(
      listing({ deal: 'sell', price_paise: null }),
      money,
      '{price} a day',
      '{price} deposit',
    ),
    null,
  );
});

test('rupees typed by a person become paise, or null', () => {
  assert.equal(rupeesToPaise('1200'), 120000);
  assert.equal(rupeesToPaise('₹ 1,200'), 120000);
  assert.equal(rupeesToPaise('0'), null);
  assert.equal(rupeesToPaise('-5'), null);
  assert.equal(rupeesToPaise('free'), null);
  assert.equal(rupeesToPaise(''), null);
});

test('a draft is checked before it is posted, in words a seller can act on', () => {
  const nothing = validateDraft(EMPTY_DRAFT, MESSAGES);
  assert.ok(nothing.title);
  assert.ok(nothing.priceRupees, 'a for-sale draft with no price must say so');

  const sellOk: ReuseDraft = {
    ...EMPTY_DRAFT,
    title: 'Steel almirah',
    deal: 'sell',
    priceRupees: '3200',
  };
  assert.deepEqual(validateDraft(sellOk, MESSAGES), {});

  const rentNeedsRate: ReuseDraft = { ...sellOk, deal: 'rent', priceRupees: '' };
  assert.ok(validateDraft(rentNeedsRate, MESSAGES).rentRupees);
  assert.equal(validateDraft(rentNeedsRate, MESSAGES).priceRupees, undefined);

  const bothNeedsBoth: ReuseDraft = { ...sellOk, deal: 'both', rentRupees: '' };
  const bothErrors = validateDraft(bothNeedsBoth, MESSAGES);
  assert.ok(bothErrors.rentRupees);
  assert.equal(bothErrors.priceRupees, undefined);

  assert.ok(
    validateDraft({ ...sellOk, priceRupees: '2' }, MESSAGES).priceRupees,
    'a ₹2 price is below the ₹10 floor the table enforces',
  );
  assert.ok(validateDraft({ ...sellOk, depositRupees: 'abc' }, MESSAGES).depositRupees);
  assert.ok(validateDraft({ ...sellOk, description: 'x'.repeat(601) }, MESSAGES).description);
  assert.ok(validateDraft({ ...sellOk, title: 'ab' }, MESSAGES).title);
});

test('the row sent to the database carries one price, in the right column', () => {
  const sell = draftToRow(
    {
      ...EMPTY_DRAFT,
      title: ' Steel almirah ',
      deal: 'sell',
      priceRupees: '3200',
      rentRupees: '50',
    },
    'user-1',
    'zone-1',
  );
  assert.equal(sell.title, 'Steel almirah');
  assert.equal(sell.price_paise, 320000);
  /* A sale-only listing must not smuggle a day rate in: the table's CHECK would
   * reject a 'sell' row that also had a rent price only if it lacked a price, but an
   * extra column here would confuse the card's price line. */
  assert.equal(sell.rent_per_day_paise, null);
  assert.equal(sell.deposit_paise, null);
  assert.equal(sell.seller_id, 'user-1');
  assert.equal(sell.zone_id, 'zone-1');

  const rent = draftToRow(
    { ...EMPTY_DRAFT, title: 'Cycle', deal: 'rent', rentRupees: '50', depositRupees: '500' },
    'user-2',
    null,
  );
  assert.equal(rent.price_paise, null);
  assert.equal(rent.rent_per_day_paise, 5000);
  assert.equal(rent.deposit_paise, 50000);

  const both = draftToRow(
    { ...EMPTY_DRAFT, title: 'Mixer', deal: 'both', priceRupees: '1200', rentRupees: '20' },
    'user-3',
    null,
  );
  assert.equal(both.price_paise, 120000);
  assert.equal(both.rent_per_day_paise, 2000);
  /* `status` is never sent: the table's default is the only one, so a new listing can
   * never be posted in a state a customer cannot see. */
  assert.equal('status' in both, false);
});
