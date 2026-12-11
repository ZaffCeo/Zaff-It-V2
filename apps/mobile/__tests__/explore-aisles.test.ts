/**
 * Pins the Explore street's arrangement rules.
 *
 * These are the rules a screenshot cannot check: what order the bands are in,
 * which product leads a band, whether a sold-out item hides the shop or is
 * honestly shown at the end, and whether the index counts things that can
 * actually be bought. Each one has a visible failure mode on a real shop with
 * real stock.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_AISLES,
  buildAisleIndex,
  buildAisles,
  filterAisleRows,
  orderAisleItems,
  type AisleRow,
} from '../src/screens/customer/discovery/exploreAisles.ts';

function row(over: Partial<AisleRow> & { product_id: string }): AisleRow {
  return {
    store_id: 'store-1',
    name: 'Item',
    brand: null,
    category_name: 'Zaff Fresh',
    unit_label: '1 kg',
    mrp_paise: 10_000,
    selling_price_paise: 9_000,
    available_to_sell: 10,
    ...over,
  };
}

const noQuery = { category: 'all', search: '' };

test('one aisle per category, and every row lands somewhere', () => {
  const rows = [
    row({ product_id: 'a', category_name: 'Zaff Fresh' }),
    row({ product_id: 'b', category_name: 'Zaff Fresh' }),
    row({ product_id: 'c', category_name: 'Kirana & Atta' }),
  ];
  const aisles = buildAisles(rows, noQuery);
  assert.equal(aisles.length, 2);
  assert.equal(
    aisles.reduce((n, a) => n + a.items.length, 0),
    rows.length,
  );
});

test('a row with no category is still reachable, never dropped', () => {
  // A merchant can leave the category blank. Dropping that row would make the
  // product invisible everywhere except search.
  const aisles = buildAisles([row({ product_id: 'x', category_name: '   ' })], noQuery);
  assert.equal(aisles.length, 1);
  assert.equal(aisles[0].title, 'Other');
  assert.equal(aisles[0].items.length, 1);
});

test('the street opens with the fullest shop window', () => {
  const rows = [
    row({ product_id: 'a1', category_name: 'Snacks' }),
    row({ product_id: 'b1', category_name: 'Zaff Fresh' }),
    row({ product_id: 'b2', category_name: 'Zaff Fresh' }),
    row({ product_id: 'b3', category_name: 'Zaff Fresh' }),
  ];
  const aisles = buildAisles(rows, noQuery);
  assert.equal(aisles[0].title, 'Zaff Fresh', 'biggest band must lead the street');
  assert.equal(aisles.at(-1)?.title, 'Snacks');
});

test('in stock leads, sold out closes the band, discount breaks the tie', () => {
  const items = [
    row({ product_id: 'out', available_to_sell: 0, mrp_paise: 10_000, selling_price_paise: 1_000 }),
    row({ product_id: 'small', mrp_paise: 10_000, selling_price_paise: 9_500 }),
    row({ product_id: 'big', mrp_paise: 10_000, selling_price_paise: 5_000 }),
    row({ product_id: 'mid', mrp_paise: 10_000, selling_price_paise: 8_000 }),
  ];
  const ordered = orderAisleItems(items).map((r) => r.product_id);
  assert.deepEqual(ordered, ['big', 'mid', 'small', 'out']);
});

test('a sold-out item is shown, not hidden', () => {
  // Hiding it makes the shop look like it never stocked the thing the customer
  // came for; showing it lets them wait for the restock.
  const aisles = buildAisles(
    [row({ product_id: 'a', available_to_sell: 0 }), row({ product_id: 'b' })],
    noQuery,
  );
  assert.equal(aisles[0].items.length, 2);
  assert.equal(aisles[0].inStock, 1);
  assert.equal(aisles[0].soldOut, false);
});

test('a fully sold-out band is marked as closed, not hidden', () => {
  const aisles = buildAisles([row({ product_id: 'a', available_to_sell: 0 })], noQuery);
  assert.equal(aisles[0].soldOut, true);
  assert.equal(aisles[0].inStock, 0);
});

test('an out-of-stock band sorts below every buyable one', () => {
  const rows = [
    row({ product_id: 'a', category_name: 'Ghost', available_to_sell: 0 }),
    row({ product_id: 'b', category_name: 'Ghost', available_to_sell: 0 }),
    row({ product_id: 'c', category_name: 'Ghost', available_to_sell: 0 }),
    row({ product_id: 'd', category_name: 'Live' }),
  ];
  const aisles = buildAisles(rows, noQuery);
  assert.equal(aisles[0].title, 'Live', 'a closed shop must not open the street');
  assert.equal(aisles.at(-1)?.title, 'Ghost');
});

test('the index counts what can be bought, not what is listed', () => {
  const rows = [
    row({ product_id: 'a', category_name: 'Zaff Fresh' }),
    row({ product_id: 'b', category_name: 'Zaff Fresh', available_to_sell: 0 }),
    row({ product_id: 'c', category_name: 'Snacks' }),
  ];
  const index = buildAisleIndex(buildAisles(rows, noQuery));
  assert.equal(index[0].id, ALL_AISLES);
  assert.equal(index[0].count, 2, 'two of the three are buyable');
  const fresh = index.find((entry) => entry.id === 'zaff fresh');
  assert.equal(fresh?.count, 1, 'the sold-out row must not be counted');
});

test('the index always opens with All, even on an empty street', () => {
  const index = buildAisleIndex([]);
  assert.equal(index.length, 1);
  assert.equal(index[0].id, ALL_AISLES);
  assert.equal(index[0].count, 0);
});

test('category matching is loose in both directions', () => {
  const rows = [
    row({ product_id: 'a', category_name: 'Fresh Produce' }),
    row({ product_id: 'b', category_name: 'Zaff Fresh — Fruit' }),
    row({ product_id: 'c', category_name: 'Kirana & Atta' }),
  ];
  assert.equal(filterAisleRows(rows, { category: 'zaff fresh', search: '' }).length, 1);
  assert.equal(filterAisleRows(rows, { category: 'fresh', search: '' }).length, 2);
  assert.equal(filterAisleRows(rows, { category: 'all', search: '' }).length, 3);
  assert.equal(filterAisleRows(rows, { category: '', search: '' }).length, 3);
});

test('search looks at the brand and the category too, not just the name', () => {
  const rows = [
    row({ product_id: 'a', name: 'Atta', brand: 'Aashirvaad', category_name: 'Kirana' }),
    row({ product_id: 'b', name: 'Banana', brand: null, category_name: 'Zaff Fresh' }),
  ];
  assert.equal(filterAisleRows(rows, { category: 'all', search: 'aashirvaad' }).length, 1);
  assert.equal(filterAisleRows(rows, { category: 'all', search: 'kirana' }).length, 1);
  assert.equal(filterAisleRows(rows, { category: 'all', search: 'nothing' }).length, 0);
});

test('the same input always produces the same street', () => {
  const rows = Array.from({ length: 25 }, (_, i) =>
    row({
      product_id: `p${i}`,
      name: `Item ${i % 7}`,
      category_name: ['Zaff Fresh', 'Snacks', 'Kirana'][i % 3],
      available_to_sell: i % 4,
    }),
  );
  const first = buildAisles(rows, noQuery).map(
    (a) => `${a.id}:${a.items.map((r) => r.product_id).join(',')}`,
  );
  const second = buildAisles([...rows].reverse(), noQuery).map(
    (a) => `${a.id}:${a.items.map((r) => r.product_id).join(',')}`,
  );
  assert.deepEqual(first, second, 'arrival order must not change the street');
});
