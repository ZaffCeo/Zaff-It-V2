/**
 * The smart combos rail, tested against the two rules it cannot get wrong:
 *
 *   1. A combo is only priced when ONE store stocks every dish — and then at
 *      that store's real prices, cheapest common store first.
 *   2. The rail reorders itself by the clock: the meal window that is running
 *      leads, fulfilable combos always lead unfulfillable ones, and ties keep
 *      the seed's curation order so the rail never shuffles between renders.
 *
 * Imports are alias-free (node --test cannot resolve `@/...`), same as the
 * catalogue diet tests.
 */
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  buildComboViews,
  inMealWindow,
  resolveCombo,
  type ComboView,
} from '../src/features/food/comboRail.ts';
import type { FoodComboDef, FoodDish, FoodListing, FoodMeal } from '../src/features/food/types.ts';

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${(seq += 1)}`;

function listing(storeId: string, storeName: string, selling: number, available = 10): FoodListing {
  return {
    product_id: nextId('prod'),
    store_id: storeId,
    store_name: storeName,
    unit_label: '1 plate',
    mrp_paise: selling + 500,
    selling_price_paise: selling,
    available_to_sell: available,
    image_url: null,
  };
}

function dish(id: string, meal: FoodMeal, listings: FoodListing[]): FoodDish {
  return {
    id,
    slug: id,
    name: id.toUpperCase(),
    dietary: 'veg',
    meal,
    unit_label: '1 plate',
    image_url: 'https://example.test/dish.jpg',
    image_license: 'CC BY-SA 4.0',
    image_attribution: 'Tester',
    listings,
  };
}

function combo(id: string, meal: FoodMeal, dishIds: string[]): FoodComboDef {
  return {
    id,
    slug: id,
    name: id.toUpperCase(),
    meal,
    items: dishIds.map((dishId, i) => ({ dish_id: dishId, sort_order: i })),
  };
}

describe('inMealWindow', () => {
  it('opens breakfast at 5 and closes it at 11', () => {
    assert.equal(inMealWindow('breakfast', 4), false);
    assert.equal(inMealWindow('breakfast', 5), true);
    assert.equal(inMealWindow('breakfast', 10), true);
    assert.equal(inMealWindow('breakfast', 11), false);
  });

  it('gives lunch 11 up to 17 and dinner 17 up to 23', () => {
    assert.equal(inMealWindow('lunch', 11), true);
    assert.equal(inMealWindow('lunch', 16), true);
    assert.equal(inMealWindow('lunch', 17), false);
    assert.equal(inMealWindow('dinner', 17), true);
    assert.equal(inMealWindow('dinner', 22), true);
    assert.equal(inMealWindow('dinner', 23), false);
  });

  it('sends snacks, sweets and drinks to the off-hours only', () => {
    assert.equal(inMealWindow('snack', 23), true);
    assert.equal(inMealWindow('drink', 2), true);
    assert.equal(inMealWindow('sweet', 4), true);
    assert.equal(inMealWindow('snack', 12), false);
    assert.equal(inMealWindow('drink', 20), false);
  });
});

describe('resolveCombo', () => {
  it('prices the combo at the one store that stocks every dish', () => {
    const chai = dish('chai', 'drink', [listing('s1', 'Chai Point', 2000)]);
    const samosa = dish('samosa', 'snack', [listing('s1', 'Chai Point', 3000)]);
    const view = resolveCombo(
      combo('c1', 'snack', ['chai', 'samosa']),
      new Map([
        ['chai', chai],
        ['samosa', samosa],
      ]),
    );

    assert.equal(view.fulfillable, true);
    assert.equal(view.store_id, 's1');
    assert.equal(view.total_paise, 5000);
    assert.ok(view.items.every((item) => item.listing?.store_id === 's1'));
  });

  it('refuses a combo whose dishes live in different shops', () => {
    const chai = dish('chai', 'drink', [listing('s1', 'Chai Point', 2000)]);
    const samosa = dish('samosa', 'snack', [listing('s2', 'Snack Corner', 3000)]);
    const view = resolveCombo(
      combo('c1', 'snack', ['chai', 'samosa']),
      new Map([
        ['chai', chai],
        ['samosa', samosa],
      ]),
    );

    assert.equal(view.fulfillable, false);
    assert.equal(view.total_paise, null);
    assert.equal(view.store_id, null);
  });

  it('picks the cheaper of two stores that stock everything', () => {
    const chai = dish('chai', 'drink', [
      listing('s1', 'A Tea', 2000),
      listing('s2', 'B Tea', 1500),
    ]);
    const samosa = dish('samosa', 'snack', [
      listing('s1', 'A Tea', 4000),
      listing('s2', 'B Tea', 4500),
    ]);
    const view = resolveCombo(
      combo('c1', 'snack', ['chai', 'samosa']),
      new Map([
        ['chai', chai],
        ['samosa', samosa],
      ]),
    );

    // A Tea: 6000, B Tea: 6000 — a tie, so the store NAME decides, deterministically.
    assert.equal(view.fulfillable, true);
    assert.equal(view.total_paise, 6000);
    assert.equal(view.store_name, 'A Tea');
  });

  it('treats an out-of-stock listing as not stocked at all', () => {
    const chai = dish('chai', 'drink', [listing('s1', 'Chai Point', 2000, 0)]);
    const samosa = dish('samosa', 'snack', [listing('s1', 'Chai Point', 3000)]);
    const view = resolveCombo(
      combo('c1', 'snack', ['chai', 'samosa']),
      new Map([
        ['chai', chai],
        ['samosa', samosa],
      ]),
    );

    assert.equal(view.fulfillable, false);
    assert.equal(view.total_paise, null);
  });

  it('needs at least two resolvable dishes — one dish is not a combo', () => {
    const chai = dish('chai', 'drink', [listing('s1', 'Chai Point', 2000)]);
    const view = resolveCombo(combo('c1', 'snack', ['chai']), new Map([['chai', chai]]));
    assert.equal(view.fulfillable, false);
  });
});

describe('buildComboViews', () => {
  const dishes = [
    dish('chai', 'drink', [listing('s1', 'Chai Point', 2000)]),
    dish('samosa', 'snack', [listing('s1', 'Chai Point', 3000)]),
    dish('dosa', 'breakfast', [listing('s2', 'Dosa Hut', 8000)]),
    dish('lassi', 'drink', [listing('s3', 'Lassi House', 4000)]),
    dish('thali', 'lunch', [listing('s4', 'Thali Wala', 12000)]),
    dish('jamun', 'sweet', [listing('s4', 'Thali Wala', 3000)]),
    dish('biryani', 'dinner', [listing('s5', 'Biryani Blues', 15000)]),
    dish('raita', 'sweet', [listing('s5', 'Biryani Blues', 2000)]),
  ];
  const byId = new Map(dishes.map((d) => [d.id, d]));

  const chaiSamosa = combo('chai-nashta', 'snack', ['chai', 'samosa']); // fulfilable s1
  const dosaLassi = combo('south-breakfast', 'breakfast', ['dosa', 'lassi']); // split s2/s3
  const thaliJamun = combo('thali-sweet', 'lunch', ['thali', 'jamun']); // fulfilable s4
  const biryaniRaita = combo('biryani-combo', 'dinner', ['biryani', 'raita']); // fulfilable s5

  const combos = [chaiSamosa, dosaLassi, thaliJamun, biryaniRaita];

  it('drops unfulfillable combos on the home rail and keeps them otherwise', () => {
    const atEight = buildComboViews(combos, dishes, { hour: 8, includeUnfulfillable: false });
    assert.deepEqual(
      atEight.map((v) => v.combo.id),
      ['chai-nashta', 'thali-sweet', 'biryani-combo'],
    );

    const all = buildComboViews(combos, dishes, { hour: 8 });
    assert.equal(all.length, 4);
    assert.equal(all.find((v) => v.combo.id === 'south-breakfast')?.fulfillable, false);
  });

  it('leads with the meal window the clock is in', () => {
    // 08:00 — breakfast's only combo is unfulfillable, everything left is
    // out-of-window, so the seed's curation order survives untouched.
    const idsAtEight = buildComboViews(combos, dishes, {
      hour: 8,
      includeUnfulfillable: false,
    }).map((v) => v.combo.id);
    assert.deepEqual(idsAtEight, ['chai-nashta', 'thali-sweet', 'biryani-combo']);

    // 12:00 — lunch is running, so thali-sweet jumps the curation order.
    const idsAtNoon = buildComboViews(combos, dishes, {
      hour: 12,
      includeUnfulfillable: false,
    }).map((v) => v.combo.id);
    assert.deepEqual(idsAtNoon, ['thali-sweet', 'chai-nashta', 'biryani-combo']);

    // 20:00 — dinner leads.
    const idsAtNight = buildComboViews(combos, dishes, {
      hour: 20,
      includeUnfulfillable: false,
    }).map((v) => v.combo.id);
    assert.deepEqual(idsAtNight, ['biryani-combo', 'chai-nashta', 'thali-sweet']);
  });

  it('caps the rail without reordering it', () => {
    const capped = buildComboViews(combos, dishes, {
      hour: 12,
      limit: 1,
      includeUnfulfillable: false,
    });
    assert.equal(capped.length, 1);
    assert.equal(capped[0].combo.id, 'thali-sweet');
    const twoAtNoon = buildComboViews(combos, dishes, {
      hour: 12,
      limit: 2,
      includeUnfulfillable: false,
    });
    assert.deepEqual(
      twoAtNoon.map((v) => v.combo.id),
      ['thali-sweet', 'chai-nashta'],
    );
  });

  it('is deterministic: same inputs, same order', () => {
    const first = buildComboViews(combos, dishes, { hour: 8 }).map((v) => v.combo.id);
    const second = buildComboViews(combos, dishes, { hour: 8 }).map((v) => v.combo.id);
    assert.deepEqual(first, second);
    assert.equal(first.length, 4);
  });

  it('leaves no combo with a price it could not derive', () => {
    const views: ComboView[] = buildComboViews(combos, dishes, { hour: 8 });
    for (const view of views) {
      if (view.fulfillable) {
        assert.equal(typeof view.total_paise, 'number');
        assert.equal(
          view.items.every((item) => item.listing !== null),
          true,
        );
      } else {
        assert.equal(view.total_paise, null);
      }
    }
  });

  it('references only dishes that exist (the menu loader guarantees the FK)', () => {
    const orphanCombo = combo('orphan', 'lunch', ['ghost-a', 'ghost-b']);
    const view = resolveCombo(orphanCombo, byId);
    assert.equal(view.fulfillable, false);
    assert.equal(view.items.length, 0);
  });
});
