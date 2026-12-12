/**
 * The two rails that can be built honestly from loaded data.
 *
 * The assertions are the promises the row makes to the customer: in stock, never
 * the same product twice, never the order the array happened to arrive in.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  UNDER_99_PAISE,
  dailyEssentials,
  under99,
  type RailProduct,
} from '../src/features/home/railBuilders.ts';

const p = (over: Partial<RailProduct> & { product_id: string }): RailProduct => ({
  name: `Item ${over.product_id}`,
  selling_price_paise: 5000,
  available_to_sell: 5,
  category_name: 'Dairy & Breakfast',
  ...over,
});

test('under99 keeps only in-stock products below the line, cheapest first', () => {
  const rows = [
    p({ product_id: 'a', selling_price_paise: 8000 }),
    p({ product_id: 'b', selling_price_paise: 2000 }),
    p({ product_id: 'c', selling_price_paise: UNDER_99_PAISE }),
    p({ product_id: 'd', selling_price_paise: 3000, available_to_sell: 0 }),
  ];
  assert.deepEqual(
    under99(rows).map((row) => row.product_id),
    ['b', 'a'],
  );
});

test('under99 never repeats what the feed above already shows', () => {
  const rows = [p({ product_id: 'a', selling_price_paise: 1000 }), p({ product_id: 'b' })];
  assert.deepEqual(
    under99(rows, { exclude: new Set(['a']) }).map((row) => row.product_id),
    ['b'],
  );
});

test('under99 ignores a zero price (a data error, not a freebie)', () => {
  assert.equal(under99([p({ product_id: 'a', selling_price_paise: 0 })]).length, 0);
});

test('dailyEssentials matches the category whatever words the intake used', () => {
  const rows = [
    p({ product_id: 'milk', category_name: 'Dairy & Breakfast' }),
    p({ product_id: 'atta', category_name: 'Grocery & Atta' }),
    p({ product_id: 'chips', category_name: 'Snacks' }),
    p({ product_id: 'out', category_name: 'dairy', available_to_sell: 0 }),
  ];
  assert.deepEqual(
    dailyEssentials(rows).map((row) => row.product_id),
    ['milk', 'atta'],
  );
});

test('dailyEssentials keeps catalogue order and honours the limit', () => {
  const rows = [
    p({ product_id: 'z', selling_price_paise: 100 }),
    p({ product_id: 'y', selling_price_paise: 900 }),
    p({ product_id: 'x', selling_price_paise: 500 }),
  ];
  assert.deepEqual(
    dailyEssentials(rows, { limit: 2 }).map((row) => row.product_id),
    ['z', 'y'],
  );
});

test('an empty catalogue yields empty rails, never a crash', () => {
  assert.deepEqual(under99([]), []);
  assert.deepEqual(dailyEssentials([]), []);
});
