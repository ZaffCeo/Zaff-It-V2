import test from 'node:test';
import assert from 'node:assert/strict';

import {
  countNewMatches,
  describeFilters,
  isEmptyFilters,
  matchesProperty,
  matchesReuse,
  toPropertyFilters,
  type PropertySearchFilters,
  type ReuseSearchFilters,
} from '../src/features/verticals/savedSearch.ts';

const labels = {
  intentRent: 'Rent',
  intentSale: 'Buy',
  intentCommercial: 'Shop',
  dealSell: 'Selling',
  dealRent: 'On rent',
  bhk: 'BHK',
  anywhere: 'Anywhere',
};

const flat = {
  intent: 'rent' as const,
  locality: 'Malviya Nagar',
  title: '2 kamre, Malviya Nagar',
  address_hint: 'Station road se 5 minute',
  price_paise: 450000,
  bhk: 2 as number | null,
  created_at: '2026-12-20T10:00:00Z',
};

const plot = {
  ...flat,
  intent: 'sale' as const,
  title: 'Plot, Gandhi Colony',
  bhk: null,
  price_paise: 2500000000,
};
const shop = {
  ...flat,
  intent: 'commercial' as const,
  title: 'Dukaan, Main Road',
  bhk: null,
  price_paise: 1200000,
};

test('property: an empty saved search matches everything, which is why we refuse to save it', () => {
  const empty: PropertySearchFilters = {
    intent: 'all',
    query: '',
    maxRentPaise: null,
    minBhk: null,
  };
  assert.equal(isEmptyFilters('property', empty), true);
  assert.equal(matchesProperty(empty, flat), true);
  assert.equal(matchesProperty(empty, plot), true);
});

test('property: a monthly budget never hides a sale', () => {
  const filters: PropertySearchFilters = {
    intent: 'all',
    query: '',
    maxRentPaise: 500000,
    minBhk: null,
  };
  assert.equal(matchesProperty(filters, flat), true);
  assert.equal(
    matchesProperty(filters, plot),
    true,
    'a ₹35 lakh sale is not over a ₹5,000 rent cap',
  );
  assert.equal(matchesProperty(filters, shop), false, 'a ₹12,000 shop rent is over the cap');
});

test('property: a bedroom floor drops plots and shops instead of counting them as zero', () => {
  const filters: PropertySearchFilters = {
    intent: 'all',
    query: '',
    maxRentPaise: null,
    minBhk: 2,
  };
  assert.equal(matchesProperty(filters, flat), true);
  assert.equal(matchesProperty(filters, plot), false);
  assert.equal(matchesProperty(filters, shop), false);
});

test('property: text search covers locality and the address hint, case-insensitively', () => {
  assert.equal(matchesProperty({ query: 'malviya' }, flat), true);
  assert.equal(matchesProperty({ query: 'STATION' }, flat), true);
  assert.equal(matchesProperty({ query: 'gandhi' }, flat), false);
});

test('reuse: a "sell" search also hears a listing that offers both', () => {
  const base = {
    category_slug: 'furniture',
    title: 'Study table',
    area: 'Sadar Bazar',
    price_paise: 350000,
    rent_per_day_paise: null,
    created_at: '2026-12-20T10:00:00Z',
  };
  const filters: ReuseSearchFilters = { deal: 'sell', category: 'furniture' };
  assert.equal(matchesReuse(filters, { ...base, deal: 'sell' }), true);
  assert.equal(matchesReuse(filters, { ...base, deal: 'both' }), true);
  assert.equal(matchesReuse(filters, { ...base, deal: 'rent' }), false);
  assert.equal(matchesReuse({ category: 'books' }, { ...base, deal: 'sell' }), false);
});

test('reuse: a max price only counts listings that have a price', () => {
  const rentOnly = {
    deal: 'rent' as const,
    category_slug: 'tools',
    title: 'Drill',
    area: 'Main Road',
    price_paise: null,
    rent_per_day_paise: 5000,
    created_at: '2026-12-20T10:00:00Z',
  };
  assert.equal(matchesReuse({ maxPricePaise: 100000 }, rentOnly), false);
  assert.equal(matchesReuse({ maxPricePaise: 100000 }, { ...rentOnly, price_paise: 90000 }), true);
});

test('the "new since" count only counts rows newer than the mark', () => {
  const rows = [
    flat,
    { ...flat, created_at: '2026-12-21T10:00:00Z' },
    { ...flat, created_at: '2026-12-22T10:00:00Z' },
  ];
  assert.equal(countNewMatches('property', rows, {}, '2026-12-21T12:00:00Z'), 1);
  assert.equal(countNewMatches('property', rows, {}, null), 3);
  assert.equal(countNewMatches('property', rows, { query: 'gandhi' }, null), 0);
});

test('the chip label says what the search does, not "Search 2"', () => {
  assert.equal(
    describeFilters('property', { intent: 'rent', query: 'Malviya Nagar', minBhk: 2 }, labels),
    'Rent · 2+ BHK · Malviya Nagar',
  );
  assert.equal(
    describeFilters('property', { intent: 'all', query: '   ' }, labels),
    'Anywhere',
    'an empty query reads as Anywhere, never as an empty string with a floating dot',
  );
  assert.equal(
    describeFilters('reuse', { deal: 'sell', category: 'furniture', query: 'table' }, labels),
    'Selling · furniture · table',
  );
});

test('a saved row fills the gaps the screen expects', () => {
  assert.deepEqual(toPropertyFilters({ intent: 'rent', query: 'Malviya' }), {
    intent: 'rent',
    query: 'Malviya',
    maxRentPaise: null,
    minBhk: null,
  });
  assert.deepEqual(toPropertyFilters({}), {
    intent: 'all',
    query: '',
    maxRentPaise: null,
    minBhk: null,
  });
});

test('a search with only a query is not empty, a search with only "all" is', () => {
  assert.equal(isEmptyFilters('property', { intent: 'all', query: 'Malviya' }), false);
  assert.equal(isEmptyFilters('property', { intent: 'rent' }), false);
  assert.equal(isEmptyFilters('reuse', { category: 'books' }), false);
  assert.equal(isEmptyFilters('reuse', { deal: undefined, query: ' ' }), true);
});
