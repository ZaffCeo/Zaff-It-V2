/**
 * "Price drops" — the home rail fed by get_price_drops() (migration 181).
 *
 * The rail may only show a real, recent drop on a live in-stock product, once,
 * and it must not repeat a card already shown above it. A malformed response
 * renders nothing instead of crashing Home.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPriceDropRail, PRICE_DROP_RAIL_LIMIT } from '../src/features/home/priceDrops.ts';
import { buildHomeShelves } from '../src/features/home/homeShelves.ts';

const NOW = new Date('2026-11-26T10:00:00Z');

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

const row = (id: string, over: Record<string, unknown> = {}) => ({
  product_id: id,
  name: `Product ${id}`,
  unit_label: '500 g',
  image_url: null,
  store_id: 's1',
  store_name: 'Store',
  previous_paise: 4500,
  current_paise: 4000,
  drop_paise: 500,
  changed_at: '2026-11-22T09:00:00Z',
  ...over,
});

const none = new Set<string>();

test('a real recent drop becomes a card with whole rupees off', () => {
  const products = [product('atta')];
  const rail = buildPriceDropRail([row('atta')], products, none, 7, NOW);
  assert.equal(rail.length, 1);
  assert.equal(rail[0].product.product_id, 'atta');
  assert.equal(rail[0].lessRupees, 5);
});

test('a rise, a missing row, a stale change and a sub-rupee drop are not shown', () => {
  const products = [
    product('up', { selling_price_paise: 5000 }),
    product('old'),
    product('tiny', { selling_price_paise: 4500 }),
    product('nodate'),
  ];
  const old = new Date(NOW.getTime() - 200 * 86_400_000).toISOString();
  const rows = [
    row('up', { previous_paise: 4500, current_paise: 5000, drop_paise: -500 }),
    row('old', { changed_at: old }),
    row('tiny', { previous_paise: 4520, current_paise: 4500, drop_paise: 20 }),
    row('nodate', { changed_at: null }),
  ];
  assert.deepEqual(buildPriceDropRail(rows, products, none, 7, NOW), []);
});

test('a drop priced for another store is not shown on this card', () => {
  const products = [
    product('other', { selling_price_paise: 4200 }),
    product('same', { selling_price_paise: 4000 }),
  ];
  const rows = [
    row('other', { previous_paise: 4500, current_paise: 4000, drop_paise: 500 }),
    row('same'),
  ];
  const rail = buildPriceDropRail(rows, products, none, 7, NOW);
  assert.deepEqual(
    rail.map((c) => c.product.product_id),
    ['same'],
  );
  assert.equal(rail[0].lessRupees, 5);
});

test('a sold-out or missing product is dropped, and an excluded id never returns', () => {
  const products = [
    product('soldout', { available_to_sell: 0 }),
    product('shown'),
    product('good'),
  ];
  const rows = [row('soldout'), row('missing'), row('shown'), row('good')];
  const rail = buildPriceDropRail(rows, products, new Set(['shown']), 7, NOW);
  assert.deepEqual(
    rail.map((c) => c.product.product_id),
    ['good'],
  );
});

test('duplicate rows keep the first, and the limit caps the rail', () => {
  const ids = Array.from({ length: PRICE_DROP_RAIL_LIMIT + 3 }, (_, i) => `p${i}`);
  const products = ids.map((id) => product(id));
  const rows = [...ids.map((id) => row(id)), row('p0')];
  const rail = buildPriceDropRail(rows, products, none, PRICE_DROP_RAIL_LIMIT, NOW);
  assert.equal(rail.length, PRICE_DROP_RAIL_LIMIT);
  assert.equal(new Set(rail.map((c) => c.product.product_id)).size, PRICE_DROP_RAIL_LIMIT);
});

test('malformed responses render nothing instead of throwing', () => {
  const products = [product('a')];
  assert.deepEqual(buildPriceDropRail(null, products, none, 7, NOW), []);
  assert.deepEqual(buildPriceDropRail({}, products, none, 7, NOW), []);
  assert.deepEqual(
    buildPriceDropRail([null, 'x', 4, { product_id: 42 }], products, none, 7, NOW),
    [],
  );
});

test('the shelf builder counts the price-drop rail in railIds so lower shelves never repeat it', () => {
  const under99 = product('chips', { selling_price_paise: 2000, category_name: 'Snacks' });
  const products = [product('atta'), under99];
  const shelves = buildHomeShelves({
    products,
    breakfastProducts: [],
    buyAgainProducts: [],
    freshRail: { items: [] },
    recentlyViewed: [],
    priceDropCards: [{ product: products[0], lessRupees: 5 }],
  });
  assert.equal(shelves.priceDropCards.length, 1);
  assert.ok(shelves.railIds.has('atta'));
  assert.ok(!shelves.under99Products.some((p) => p.product_id === 'atta'));
  assert.ok(!shelves.essentialsProducts.some((p) => p.product_id === 'atta'));
});

test('the rail is wired: RPC call, header slot, chip key in all four locales', () => {
  const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');
  const hook = src('src/features/home/hooks/usePriceDrops.ts');
  assert.match(hook, /rpc\('get_price_drops'/);
  assert.match(hook, /p_limit/);

  const header = src('src/features/home/components/HomeHeader.tsx');
  assert.match(header, /<PriceDropRail/);
  assert.match(header, /homePriceDropsTitle/);

  const card = src('src/features/home/components/CompactProductCard.tsx');
  assert.match(card, /priceDropRupees/);
  assert.match(card, /homePriceDropLess/);

  for (const file of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const locale = src(`src/i18n/locales/${file}.ts`);
    assert.match(locale, /homePriceDropsTitle:/, `${file} is missing homePriceDropsTitle`);
    assert.match(locale, /homePriceDropsSubtitle:/, `${file} is missing homePriceDropsSubtitle`);
    assert.match(locale, /homePriceDropLess:/, `${file} is missing homePriceDropLess`);
  }
});
