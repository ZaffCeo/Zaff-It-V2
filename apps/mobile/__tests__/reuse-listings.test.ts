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
  applyFilters,
  distanceLabel,
  draftToRow,
  filterListings,
  listingBadge,
  priceLine,
  rupeesToPaise,
  sortByDistance,
  validateDraft,
  type ReuseDraft,
  type ReuseListing,
} from '../src/core/reuse/reuseModel.ts';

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

/* ---------------------------------------------------------------------------
 * The hub, from the design: one trust pill per card, distance-first, four chips.
 *
 * What these tests protect is the promise the rail and the grid make — the nearest
 * thing the customer can actually buy is at the top, and the pill never says two
 * things at once.
 * ------------------------------------------------------------------------- */

test('the badge says one thing, and it says the strongest true thing', () => {
  const base = { deal: 'sell' as const, condition: 'good' as const };
  /* A verified neighbour outranks everything: it is the only pill that is about the
   * person rather than the item, and it is the one that answers "is this a scam". */
  assert.equal(
    listingBadge({ ...base, verified_neighbor: true, doorstep_check: true }),
    'verified',
  );
  assert.equal(listingBadge({ ...base, doorstep_check: true }), 'doorstep');
  assert.equal(listingBadge({ deal: 'rent', condition: 'new' }), 'rent');
  assert.equal(listingBadge({ deal: 'sell', condition: 'like_new' }), 'like_new');
  assert.equal(listingBadge({ deal: 'sell', condition: 'good' }), 'good');
  assert.equal(listingBadge({ deal: 'sell', condition: 'fair' }), 'fair');
});

test('nearest first, and the ones with no pin last — never silently dropped', () => {
  const origin = { lat: 26.9124, lng: 75.7873 }; // Jaipur, MI Road
  const rows = [
    { id: 'far', latitude: 26.95, longitude: 75.82, created_at: '2026-11-01T00:00:00Z' },
    { id: 'nowhere', latitude: null, longitude: null, created_at: '2026-11-02T00:00:00Z' },
    { id: 'near', latitude: 26.915, longitude: 75.79, created_at: '2026-11-03T00:00:00Z' },
  ];
  const sorted = sortByDistance(rows, origin);
  assert.deepEqual(
    sorted.map((r) => r.id),
    ['near', 'far', 'nowhere'],
  );
  assert.ok(sorted[0].km !== null && sorted[0].km < 1);
  /* No pin means no distance: the card shows the condition instead, and the item still
   * appears. Hiding an un-located listing would punish the neighbour for not sharing
   * a location we never asked for. */
  assert.equal(sorted[2].km, null);
});

test('without a customer pin there is no distance to sort by, so the list falls back to newest', () => {
  const rows = [
    { id: 'a', latitude: 26.9, longitude: 75.7, created_at: '2026-11-01T00:00:00Z' },
    { id: 'b', latitude: 26.8, longitude: 75.6, created_at: '2026-11-02T00:00:00Z' },
  ];
  const sorted = sortByDistance(rows, null);
  /* No origin means every km is null, so the tie-break does the work: newest first.
   * Recency is the only honest ranking left, and it is the one the rail was already
   * using before any address carried a pin. */
  assert.deepEqual(
    sorted.map((r) => r.id),
    ['b', 'a'],
  );
  assert.equal(sorted[0].km, null);
});

test('a distance reads the way a person says it: 800 m, then 1.4 km', () => {
  assert.equal(distanceLabel(0.8, '{n} m away', '{n} km away'), '800 m away');
  assert.equal(distanceLabel(1.44, '{n} m away', '{n} km away'), '1.4 km away');
  /* Under a kilometre we round to metres; a "0.0 km" label is a bug, not a distance. */
  assert.equal(distanceLabel(0.04, '{n} m away', '{n} km away'), '40 m away');
  assert.equal(distanceLabel(null, '{n} m away', '{n} km away'), null);
});

test('the four chips stack, and each one is a real restriction', () => {
  const rows: ReuseListing[] = [
    { ...listing({}), id: 'cheap-verified', verified_neighbor: true, price_paise: 400000 },
    { ...listing({}), id: 'dear-verified', verified_neighbor: true, price_paise: 900000 },
    { ...listing({}), id: 'cheap-plain', verified_neighbor: false, price_paise: 300000 },
    /* A rental has no sale price, so "Under ₹5,000" must not catch it by accident. */
    {
      ...listing({}),
      id: 'daily',
      deal: 'rent',
      price_paise: null,
      rent_per_day_paise: 5000,
    },
  ];
  const ids = (list: ReuseListing[]) => list.map((l) => l.id);

  assert.deepEqual(
    ids(applyFilters(rows, [])),
    rows.map((r) => r.id),
  );
  assert.deepEqual(ids(applyFilters(rows, ['verified'])), ['cheap-verified', 'dear-verified']);
  assert.deepEqual(ids(applyFilters(rows, ['under5000'])), ['cheap-verified', 'cheap-plain']);
  assert.deepEqual(ids(applyFilters(rows, ['daily_rent'])), ['daily']);
  /* Two chips are an AND, not an OR: "verified" and "under ₹5,000" together means the
   * customer wants a cheap verified thing, not everything that is either. */
  assert.deepEqual(ids(applyFilters(rows, ['verified', 'under5000'])), ['cheap-verified']);
  assert.deepEqual(ids(applyFilters(rows, ['verified', 'daily_rent'])), []);
});
