import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WISHLIST_KEY,
  parseWishlistStorage,
  serializeWishlistMap,
  toggleWishlistMap,
} from '../src/features/catalogue/wishlist.ts';
import {
  mergeStoreOffers,
  type AisleRow,
} from '../src/screens/customer/discovery/exploreAisles.ts';

test('wishlist storage roundtrips JSON array format used by zaff.wishlist.v1', () => {
  assert.equal(WISHLIST_KEY, 'zaff.wishlist.v1');
  assert.deepEqual(parseWishlistStorage(null), {});
  assert.deepEqual(parseWishlistStorage('not-json'), {});
  assert.deepEqual(parseWishlistStorage('["p1","","p2"]'), { p1: true, p2: true });

  const toggled = toggleWishlistMap({ p1: true }, 'p2');
  assert.deepEqual(toggled, { p1: true, p2: true });
  const untoggled = toggleWishlistMap(toggled, 'p1');
  assert.deepEqual(untoggled, { p2: true });
  assert.deepEqual(parseWishlistStorage(serializeWishlistMap(untoggled)), { p2: true });
});

const mkOffer = (over: Partial<AisleRow>): AisleRow => ({
  product_id: 'prod-1',
  store_id: 'store-a',
  store_name: 'Store A',
  name: 'Atta 5kg',
  brand: null,
  category_name: 'Staples',
  image_url: null,
  unit_label: '5 kg',
  mrp_paise: 25600,
  selling_price_paise: 22000,
  available_to_sell: 10,
  eta_min_minutes: 25,
  eta_max_minutes: 30,
  ...over,
});

test('mergeStoreOffers picks in-stock lowest price and records exact shop count', () => {
  const merged = mergeStoreOffers([
    mkOffer({ store_id: 's1', store_name: 'Cheapest OOS', selling_price_paise: 19000, available_to_sell: 0 }),
    mkOffer({ store_id: 's2', store_name: 'Dearer In Stock', selling_price_paise: 23000, available_to_sell: 5 }),
    mkOffer({ store_id: 's3', store_name: 'Best Offer', selling_price_paise: 21500, available_to_sell: 8 }),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].store_id, 's3');
  assert.equal(merged[0].selling_price_paise, 21500);
  assert.equal(merged[0].shop_count, 3);
});
