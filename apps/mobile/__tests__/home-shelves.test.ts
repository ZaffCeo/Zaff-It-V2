/**
 * The home shelves' dedupe rule.
 *
 * Under ₹99, Daily Essentials and Recently viewed sit above the feed. Three
 * failures are invisible in a screenshot and expensive to the customer:
 *
 *   - the same product shown in two shelves;
 *   - a shelf card repeated in the feed below it;
 *   - a Recently viewed row that points at a delisted or sold-out product.
 *
 * `buildHomeShelves` owns those rules, and this file pins them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHomeShelves } from '../src/features/home/homeShelves.ts';

const product = (id: string, over: Record<string, unknown> = {}) =>
  ({
    product_id: id,
    store_id: 's1',
    store_name: 'Store',
    name: `Product ${id}`,
    category_name: 'Groceries',
    mrp_paise: 5000,
    selling_price_paise: 4000,
    available_to_sell: 10,
    unit_label: '500 g',
    eta_min_max_minutes: 30,
    ...over,
  }) as never;

const base = (over: Record<string, unknown> = {}) => ({
  products: [] as never[],
  breakfastProducts: [] as never[],
  buyAgainProducts: [] as never[],
  freshRail: { items: [] as never[] },
  recentlyViewed: [] as { productId: string }[],
  ...over,
});

test('Under ₹99 and Daily Essentials never repeat a product from another shelf', () => {
  const products = [
    product('milk', { category_name: 'Dairy & Breakfast', selling_price_paise: 3000 }),
    product('bread', { category_name: 'Bakery', selling_price_paise: 2500 }),
    product('chips', { category_name: 'Snacks & Munchies', selling_price_paise: 2000 }),
    product('atta', { category_name: 'Groceries', selling_price_paise: 4500 }),
    product('rice', { category_name: 'Groceries', selling_price_paise: 9000 }),
  ];
  const shelves = buildHomeShelves(
    base({
      products,
      breakfastProducts: [products[0]],
      buyAgainProducts: [products[3]],
      freshRail: { items: [products[2]] },
      recentlyViewed: [{ productId: 'rice' }],
    }),
  );

  const under = shelves.under99Products.map((p) => p.product_id);
  const essentials = shelves.essentialsProducts.map((p) => p.product_id);
  const recent = shelves.recentlyViewedProducts.map((p) => p.product_id);

  /* Breakfast, Buy Again and Zaff Fresh ids are excluded from both catalogue rails. */
  for (const id of ['milk', 'atta', 'chips']) {
    assert.ok(!under.includes(id), `${id} repeated in Under ₹99`);
    assert.ok(!essentials.includes(id), `${id} repeated in Daily Essentials`);
  }

  /* Every shelf id is in railIds, and no two shelves share an id. */
  for (const id of [...under, ...essentials, ...recent]) {
    assert.ok(shelves.railIds.has(id), `${id} missing from railIds`);
  }
  const all = [...under, ...essentials, ...recent];
  assert.equal(new Set(all).size, all.length, `shelves share a product: ${all.join(', ')}`);
});

test('Recently viewed resolves against the live catalogue and drops dead rows', () => {
  const products = [
    product('live', { category_name: 'Personal Care', selling_price_paise: 12000 }),
    product('soldout', { available_to_sell: 0 }),
  ];
  const shelves = buildHomeShelves(
    base({
      products,
      recentlyViewed: [{ productId: 'gone' }, { productId: 'soldout' }, { productId: 'live' }],
    }),
  );

  assert.deepEqual(
    shelves.recentlyViewedProducts.map((p) => p.product_id),
    ['live'],
    'only in-stock, listed products reach the rail',
  );
  assert.equal(shelves.recentlyViewedProducts[0].selling_price_paise, 12000);
  assert.ok(shelves.railIds.has('live'));
});

test('the feed excludes every header rail product, and an empty shelf invents nothing', () => {
  const products = [
    product('a', { selling_price_paise: 1500 }),
    product('b', { category_name: 'Dairy & Breakfast', selling_price_paise: 3500 }),
    product('c', { selling_price_paise: 12000 }),
  ];
  const shelves = buildHomeShelves(
    base({ products, breakfastProducts: [products[1]], recentlyViewed: [{ productId: 'b' }] }),
  );

  assert.deepEqual(
    shelves.under99Products.map((p) => p.product_id),
    ['a'],
    'cheapest in-stock under ₹99 only',
  );
  for (const id of ['a', 'b']) assert.ok(shelves.railIds.has(id));
  assert.equal(shelves.railIds.has('c'), false, 'a full-price product stays in the feed');

  const empty = buildHomeShelves(
    base({ products: [product('x', { selling_price_paise: 12000 })] }),
  );
  assert.equal(empty.under99Products.length, 0);
  assert.equal(empty.essentialsProducts.length, 0);
});
