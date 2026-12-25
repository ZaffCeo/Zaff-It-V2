import test from 'node:test';
import assert from 'node:assert/strict';

import {
  dishesForKitchen,
  kitchenSummaries,
  listingForStore,
} from '../src/features/food/kitchens.ts';
import type { FoodDish, FoodListing } from '../src/features/food/types.ts';

const STORE_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const STORE_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

function listing(storeId: string, name: string, paise: number, stock = 5): FoodListing {
  return {
    product_id: `${storeId.slice(0, 4)}-product`,
    store_id: storeId,
    store_name: name,
    unit_label: '1 plate',
    mrp_paise: paise + 500,
    selling_price_paise: paise,
    available_to_sell: stock,
    image_url: null,
  };
}

function dish(slug: string, listings: FoodListing[]): FoodDish {
  return {
    id: slug,
    slug,
    name: slug,
    dietary: 'veg',
    meal: 'lunch',
    unit_label: '1 plate',
    image_url: `https://example.test/${slug}.jpg`,
    image_license: 'CC BY-SA 4.0',
    image_attribution: 'Test',
    listings,
  };
}

test('one card per kitchen, counting only dishes it can serve now', () => {
  const dishes = [
    dish('poha', [listing(STORE_A, 'Sharma', 3000), listing(STORE_B, 'Canteen', 3500)]),
    dish('thali', [listing(STORE_A, 'Sharma', 9000)]),
    dish('biryani', [listing(STORE_B, 'Canteen', 12000, 0)]),
  ];
  const kitchens = kitchenSummaries(dishes);
  assert.equal(kitchens.length, 2);
  const sharma = kitchens.find((k) => k.store_id === STORE_A);
  const canteen = kitchens.find((k) => k.store_id === STORE_B);
  assert.equal(sharma?.dish_count, 2);
  assert.equal(sharma?.from_paise, 3000);
  assert.equal(canteen?.dish_count, 1, 'the out-of-stock biryani does not count');
  assert.equal(canteen?.from_paise, 3500);
});

test('the fullest kitchen leads; ties go to the cheaper one', () => {
  const dishes = [
    dish('a', [listing(STORE_A, 'Zed Kitchen', 9000)]),
    dish('b', [listing(STORE_B, 'Aaa Kitchen', 4000)]),
  ];
  assert.equal(kitchenSummaries(dishes)[0].store_id, STORE_B);
});

test('a kitchen with nothing in stock is not a card', () => {
  const dishes = [dish('a', [listing(STORE_A, 'Sharma', 3000, 0)])];
  assert.deepEqual(kitchenSummaries(dishes), []);
});

test('limit caps the rail without reordering it', () => {
  const dishes = [
    dish('a', [listing(STORE_A, 'Sharma', 3000)]),
    dish('b', [listing(STORE_A, 'Sharma', 3000)]),
    dish('c', [listing(STORE_B, 'Canteen', 4000)]),
  ];
  const all = kitchenSummaries(dishes);
  const capped = kitchenSummaries(dishes, { limit: 1 });
  assert.deepEqual(capped, [all[0]]);
});

test('filtering to a kitchen keeps only dishes that kitchen serves', () => {
  const dishes = [
    dish('poha', [listing(STORE_A, 'Sharma', 3000)]),
    dish('thali', [listing(STORE_B, 'Canteen', 9000)]),
  ];
  assert.deepEqual(
    dishesForKitchen(dishes, STORE_A).map((d) => d.slug),
    ['poha'],
  );
  assert.equal(dishesForKitchen(dishes, null).length, 2);
});

test('listingForStore never adds another shop’s dish when a kitchen is chosen', () => {
  const mixed = dish('poha', [listing(STORE_A, 'Sharma', 5000), listing(STORE_B, 'Canteen', 3000)]);
  assert.equal(listingForStore(mixed, STORE_B)?.store_id, STORE_B);
  assert.equal(listingForStore(mixed, STORE_A)?.store_id, STORE_A);
  assert.equal(listingForStore(mixed, null)?.store_id, STORE_B, 'cheapest when unfiltered');
  assert.equal(listingForStore(dish('none', []), STORE_A), null);
});
