import test from 'node:test';
import assert from 'node:assert/strict';

import {
  availableLabel,
  countByIntent,
  EMPTY_FILTERS,
  filterProperties,
  moneyLines,
  reraState,
  sortProperties,
  specLine,
  type PropertyListing,
} from '../src/features/property/propertyModel.ts';

const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
const PER_MONTH = '/mahina';

function listing(over: Partial<PropertyListing> = {}): PropertyListing {
  return {
    id: over.id ?? 'p1',
    owner_id: 'owner',
    intent: 'rent',
    property_type: 'flat',
    bhk: 2,
    area_sqft: 650,
    floor: 1,
    total_floors: 3,
    facing: 'east',
    age_years: 6,
    furnishing: 'semi',
    available_from: '2027-01-05',
    price_paise: 450000,
    deposit_paise: 900000,
    brokerage_paise: 0,
    locality: 'Malviya Nagar',
    address_hint: 'Station road se 5 minute',
    amenities: [],
    rera_number: null,
    rera_status: 'not_applicable',
    title: '2 kamre, Malviya Nagar',
    description: null,
    photo_urls: [],
    is_demo: false,
    created_at: '2026-12-01T00:00:00Z',
    ...over,
  } as PropertyListing;
}

test('the intent chip is the first filter, and "all" is not a filter', () => {
  const rows = [
    listing({ id: 'r', intent: 'rent' }),
    listing({ id: 's', intent: 'sale', bhk: 3, price_paise: 3500000000, deposit_paise: null }),
    listing({ id: 'c', intent: 'commercial', property_type: 'shop', bhk: null }),
  ];
  assert.deepEqual(
    filterProperties(rows, { ...EMPTY_FILTERS, intent: 'rent' }).map((r) => r.id),
    ['r'],
  );
  assert.equal(filterProperties(rows, EMPTY_FILTERS).length, 3);
  assert.deepEqual(countByIntent(rows), { all: 3, rent: 1, sale: 1, commercial: 1 });
});

test('search matches locality and title regardless of case and padding', () => {
  const rows = [
    listing({ id: 'a', locality: 'Malviya Nagar' }),
    listing({ id: 'b', locality: 'Sadar Bazar', title: 'Dukaan, Main Road' }),
  ];
  assert.deepEqual(
    filterProperties(rows, { ...EMPTY_FILTERS, query: '  malviya ' }).map((r) => r.id),
    ['a'],
  );
  assert.deepEqual(
    filterProperties(rows, { ...EMPTY_FILTERS, query: 'main road' }).map((r) => r.id),
    ['b'],
  );
  assert.equal(filterProperties(rows, { ...EMPTY_FILTERS, query: '' }).length, 2);
});

test('a monthly budget never hides a sale listing', () => {
  const rows = [
    listing({ id: 'rent-cheap', price_paise: 450000 }),
    listing({ id: 'rent-dear', price_paise: 1200000 }),
    listing({ id: 'sale', intent: 'sale', price_paise: 3500000000, deposit_paise: null }),
  ];
  assert.deepEqual(
    filterProperties(rows, { ...EMPTY_FILTERS, maxRentPaise: 500000 }).map((r) => r.id),
    ['rent-cheap', 'sale'],
  );
});

test('a bedroom floor drops listings that have no bedrooms (plot, shop)', () => {
  const rows = [
    listing({ id: 'flat2', bhk: 2 }),
    listing({ id: 'flat3', bhk: 3 }),
    listing({ id: 'plot', property_type: 'plot', bhk: null }),
  ];
  assert.deepEqual(
    filterProperties(rows, { ...EMPTY_FILTERS, minBhk: 3 }).map((r) => r.id),
    ['flat3'],
  );
});

test('newest first, and the sort does not mutate the caller’s array', () => {
  const rows = [
    listing({ id: 'old', created_at: '2026-11-01T00:00:00Z' }),
    listing({ id: 'new', created_at: '2026-12-20T00:00:00Z' }),
  ];
  assert.deepEqual(
    sortProperties(rows).map((r) => r.id),
    ['new', 'old'],
  );
  assert.equal(rows[0].id, 'old');
});

test('deposit and brokerage print as separate labelled numbers, and 0 brokerage survives', () => {
  const rent = moneyLines(listing({}), rupees, PER_MONTH);
  assert.equal(rent.primary, '₹4,500/mahina');
  assert.equal(rent.deposit, '₹9,000');
  assert.equal(rent.brokerage, '₹0', 'zero brokerage is the best line on the card, not a blank');

  const sale = moneyLines(listing({ intent: 'sale', price_paise: 3500000000 }), rupees, PER_MONTH);
  assert.equal(sale.primary, '₹3,50,00,000');
  assert.equal(sale.deposit, null, 'a sale has no deposit to ask for');
});

test('a rental with no deposit asks for none', () => {
  assert.equal(moneyLines(listing({ deposit_paise: 0 }), rupees, PER_MONTH).deposit, null);
  assert.equal(moneyLines(listing({ deposit_paise: null }), rupees, PER_MONTH).deposit, null);
});

test('RERA: only a number the owner typed is ever shown, and only as claimed', () => {
  assert.equal(reraState(listing({})), 'none');
  assert.equal(
    reraState(listing({ rera_status: 'claimed', rera_number: 'RAJ/P/2025/1234' })),
    'claimed',
  );
  assert.equal(
    reraState(listing({ rera_status: 'verified', rera_number: 'RAJ/P/2025/1234' })),
    'verified',
  );
  assert.equal(reraState(listing({ rera_status: 'claimed', rera_number: null })), 'none');
});

test('a date-only string keeps its day in IST', () => {
  assert.equal(availableLabel('2027-01-05'), '5 Jan 2027');
  assert.equal(availableLabel('2026-12-31'), '31 Dec 2026');
  assert.equal(availableLabel('not-a-date'), 'not-a-date');
});

test('the spec line names only what the row actually has', () => {
  const labels = {
    bhk: 'BHK',
    sqft: 'sqft',
    flat: 'flat',
    plot: 'plot',
    shop: 'shop',
    semi: 'semi-furnished',
    unfurnished: 'unfurnished',
    furnished: 'furnished',
    floor: 'floor',
  };
  assert.equal(
    specLine(listing({}), labels),
    '2 BHK · flat · 650 sqft · semi-furnished · 1/3 floor',
  );
  assert.equal(
    specLine(listing({ property_type: 'plot', bhk: null, area_sqft: 2000, floor: null }), labels),
    'plot · 2000 sqft · semi-furnished',
  );
});
