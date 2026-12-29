import assert from 'node:assert/strict';
import test from 'node:test';

import {
  collectFlashStoreProductIds,
  matchFlashSaleProducts,
  parseFlashSaleWindows,
} from '../src/features/home/flashSales.ts';
import { mergeRecommendedCatalogue } from '../src/screens/customer/discovery/storeRecommendations.ts';
import { formatCouponRpcFeedback } from '../src/screens/customer/cart/cartPromo.ts';
import { en } from '../src/i18n/locales/en.ts';
import type { CatalogueProduct } from '../../packages/shared/src/types.ts';

const baseProduct = (overrides: Partial<CatalogueProduct>): CatalogueProduct => ({
  product_id: 'prod-1',
  store_id: 'store-1',
  store_name: 'ZAFF-IT Fresh',
  name: 'Chakki Atta 5 kg',
  category_name: 'Grocery',
  mrp_paise: 25600,
  selling_price_paise: 21500,
  available_to_sell: 10,
  unit_label: '5 kg',
  eta_min_minutes: 25,
  eta_max_minutes: 30,
  ...overrides,
});

test('flash sales match store_product_ids through map, skip OOS, and pick highest discount', () => {
  const windows = parseFlashSaleWindows([
    {
      id: 'fs-1',
      title: 'Morning Blitz',
      discount_percent: 15,
      store_product_ids: ['sp-1', 'sp-oos'],
      starts_at: '2026-12-26T00:00:00Z',
      ends_at: '2026-12-26T06:00:00Z',
    },
    {
      id: 'fs-2',
      title: 'Super Drop',
      discount_percent: 25,
      store_product_ids: ['sp-1'],
      starts_at: '2026-12-26T00:00:00Z',
      ends_at: '2026-12-26T07:00:00Z',
    },
  ]);
  assert.deepEqual(collectFlashStoreProductIds(windows), ['sp-1', 'sp-oos']);

  const map = new Map([
    ['sp-1', 'prod-1'],
    ['sp-oos', 'prod-oos'],
  ]);
  const items = matchFlashSaleProducts(
    windows,
    [baseProduct({}), baseProduct({ product_id: 'prod-oos', available_to_sell: 0 })],
    map,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].product.product_id, 'prod-1');
  assert.equal(items[0].discountPercent, 25);
});

test('store recommendations preserve repeat_purchase flags and drop unavailable items', () => {
  const catalog = [
    {
      product_id: 'p1',
      name: 'Atta',
      brand: null,
      image_url: null,
      category_name: 'Staples',
      unit_label: '5 kg',
      mrp_paise: 25000,
      selling_price_paise: 21500,
      available_to_sell: 5,
    },
    {
      product_id: 'p2',
      name: 'Milk',
      brand: null,
      image_url: null,
      category_name: 'Dairy',
      unit_label: '500 ml',
      mrp_paise: 3500,
      selling_price_paise: 3300,
      available_to_sell: 0,
    },
    {
      product_id: 'p3',
      name: 'Ghee',
      brand: null,
      image_url: null,
      category_name: 'Dairy',
      unit_label: '500 ml',
      mrp_paise: 35000,
      selling_price_paise: 31000,
      available_to_sell: 3,
    },
  ];

  const merged = mergeRecommendedCatalogue(
    [
      { product_id: 'p1', repeat_purchase: true },
      { product_id: 'p2', repeat_purchase: true },
      { product_id: 'p3', repeat_purchase: false },
    ],
    catalog,
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].item.product_id, 'p1');
  assert.equal(merged[0].repeatPurchase, true);
  assert.equal(merged[1].item.product_id, 'p3');
  assert.equal(merged[1].repeatPurchase, false);
});

test('formatCouponRpcFeedback handles discount, coins, free delivery, and refusal reasons', () => {
  assert.deepEqual(
    formatCouponRpcFeedback({ valid: true, code: 'ZAFF50', discount_paise: 5000 }, 'zaff50', en),
    { valid: true, message: 'ZAFF50 applied — save ₹50.00' },
  );
  assert.deepEqual(
    formatCouponRpcFeedback(
      { valid: true, code: 'WELCOME10', benefit_kind: 'coins', coins: 20 },
      'welcome10',
      en,
    ),
    { valid: true, message: 'WELCOME10 applied — earn 20 Z-Coins on delivery' },
  );
  assert.deepEqual(
    formatCouponRpcFeedback(
      { valid: true, code: 'FREEDEL', benefit_kind: 'free_delivery', free_delivery: true },
      'freedel',
      en,
    ),
    { valid: true, message: 'FREEDEL applied — free delivery unlocked' },
  );
  assert.deepEqual(
    formatCouponRpcFeedback({ valid: false, reason: 'min_order_not_met', min_order_paise: 19900 }, 'X', en),
    { valid: false, message: 'Minimum order ₹199.00 needed for this code.' },
  );
  assert.deepEqual(
    formatCouponRpcFeedback({ valid: false, reason: 'per_user_limit_reached' }, 'X', en),
    { valid: false, message: 'You have already used this offer.' },
  );
});
