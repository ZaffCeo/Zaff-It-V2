import test from 'node:test';
import assert from 'node:assert/strict';

import { groupByMeal, MEAL_ORDER, MEAL_TITLE_KEYS } from '../src/features/food/mealSections.ts';
import type { FoodDish, FoodMeal } from '../src/features/food/types.ts';

const listing = {
  product_id: '11111111-1111-1111-1111-111111111111',
  store_id: '22222222-2222-2222-2222-222222222222',
  store_name: 'Sharma Bhojanalaya',
  unit_label: '1 plate',
  mrp_paise: 4000,
  selling_price_paise: 3500,
  available_to_sell: 5,
  image_url: null,
};

function dish(slug: string, meal: FoodMeal, inStock = true): FoodDish {
  return {
    id: slug,
    slug,
    name: slug,
    dietary: 'veg',
    meal,
    unit_label: '1 plate',
    image_url: 'https://example.test/dish.jpg',
    image_license: 'CC BY-SA 4.0',
    image_attribution: 'Test',
    listings: inStock ? [listing] : [],
  };
}

test('every dish appears exactly once, in its own meal section', () => {
  const dishes = [
    dish('poha', 'breakfast'),
    dish('dal-bati', 'lunch'),
    dish('chai', 'drink'),
    dish('kheer', 'sweet'),
  ];
  const sections = groupByMeal(dishes, { hour: 8 });
  const seen = sections.flatMap((section) => section.dishes.map((d) => d.slug));
  assert.equal(seen.length, dishes.length);
  assert.deepEqual([...seen].sort(), dishes.map((d) => d.slug).sort());
  for (const section of sections) {
    for (const item of section.dishes) assert.equal(item.meal, section.meal);
  }
});

test('at 8am breakfast leads; at 8pm dinner leads', () => {
  const dishes = [dish('poha', 'breakfast'), dish('thali', 'lunch'), dish('dal', 'dinner')];
  assert.equal(groupByMeal(dishes, { hour: 8 })[0].meal, 'breakfast');
  assert.equal(groupByMeal(dishes, { hour: 20 })[0].meal, 'dinner');
});

test('the rest keep the canonical order after the leading section', () => {
  const dishes = [
    dish('chai', 'drink'),
    dish('kheer', 'sweet'),
    dish('samosa', 'snack'),
    dish('poha', 'breakfast'),
  ];
  const sections = groupByMeal(dishes, { hour: 8 });
  assert.equal(sections[0].meal, 'breakfast');
  const rest = sections.slice(1).map((s) => s.meal);
  const canonical = MEAL_ORDER.filter((meal) => rest.includes(meal));
  assert.deepEqual(rest, canonical);
});

test('an empty meal window is not rendered', () => {
  const sections = groupByMeal([dish('poha', 'breakfast')], { hour: 8 });
  assert.equal(sections.length, 1);
  assert.equal(sections[0].meal, 'breakfast');
});

test('inStockOnly drops a dish no shop holds, and its section if it empties', () => {
  const dishes = [dish('poha', 'breakfast'), dish('mutton', 'dinner', false)];
  const all = groupByMeal(dishes, { hour: 8 });
  assert.equal(all.length, 2);
  const stocked = groupByMeal(dishes, { hour: 8, inStockOnly: true });
  assert.deepEqual(
    stocked.map((s) => s.meal),
    ['breakfast'],
  );
});

test('every meal has a title key, and the keys are distinct', () => {
  const keys = MEAL_ORDER.map((meal) => MEAL_TITLE_KEYS[meal]);
  assert.equal(new Set(keys).size, MEAL_ORDER.length);
  for (const key of keys) assert.match(key, /^foodMeal/);
});
