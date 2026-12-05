/**
 * Home's category list must be the same list as the grid's.
 *
 * This pins the regression that shipped once already: `CustomerHomeScreen`
 * suggested five hardcoded categories from `homeData.TOP_CATEGORIES` while the
 * ShopByCategory grid rendered sixteen from `categoryTiles.ts`. Two lists, one
 * customer — the search box offered "Zaff Fresh" (which the grid no longer had)
 * and had never heard of "Zaff Pharmacy".
 *
 * The fix was to delete the second list. This test is what stops it coming back:
 * the builder is pure, so it can be called directly with no React.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSearchSuggestions } from '../src/features/home/searchSuggestions.ts';

test('every category tile appears in the search suggestions', async () => {
  // The pure half of the tile data — no require(), so Node can load it.
  const { ALL_CATEGORY_META } = await import('../src/features/catalogue/categoryMeta.ts');
  const items = buildSearchSuggestions([], []);
  const categories = items.filter((i) => i.type === 'category');

  assert.equal(
    categories.length,
    ALL_CATEGORY_META.length,
    'search suggests a different number of categories than the grid renders',
  );
  for (const tile of ALL_CATEGORY_META) {
    assert.ok(
      categories.some((c) => c.id === tile.id),
      `tile "${tile.title}" (${tile.id}) is in the grid but missing from search`,
    );
  }
});

test('a category with no catalogue backing is marked unavailable, not hidden', () => {
  const categories = buildSearchSuggestions([], []).filter((i) => i.type === 'category');
  const soon = categories.filter((c) => c.isAvailable === false);
  // Ten of the sixteen tiles have no catalogue row yet (see category-tiles.test).
  assert.ok(soon.length > 0, 'expected at least one not-live category in suggestions');
  for (const c of soon) {
    assert.equal(c.subtitle, 'Coming soon', `${c.id} should say Coming soon, got "${c.subtitle}"`);
  }
});

test('products and shops still come through unchanged', () => {
  const items = buildSearchSuggestions(
    [
      {
        product_id: 'p1',
        store_id: 's1',
        store_name: 'Makrana Kirana',
        name: 'Amul Taaza Milk',
        category_name: 'Dairy & Breakfast',
        unit_label: '500 ml',
        mrp_paise: 3000,
        selling_price_paise: 2800,
        available_to_sell: 12,
      } as never,
    ],
    [{ id: 's1', name: 'Makrana Kirana', city: 'Makrana', is_open: true }],
  );

  const product = items.find((i) => i.type === 'product');
  const shop = items.find((i) => i.type === 'shop');
  assert.equal(product?.title, 'Amul Taaza Milk');
  assert.equal(product?.isAvailable, true);
  assert.equal(shop?.title, 'Makrana Kirana');
});
