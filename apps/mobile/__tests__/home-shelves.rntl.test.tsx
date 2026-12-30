/**
 * Home: header shelves and feed, mounted through the real `useHomeShelves` hook.
 *
 * `home-shelves.test.ts` pins the pure dedupe rule. This file checks the pair
 * that the screen actually wires together: the shelves the header renders and
 * the feed that scrolls below them. The failure it guards against is a customer
 * seeing the same product twice on one Home visit — once in "Under ₹99" (or
 * "Daily Essentials", or "Recently viewed") and again a moment later in the
 * feed.
 *
 * The store is mocked narrowly: the hook reads only `recentlyViewed`.
 */
type Viewed = { productId: string };
let mockRecentlyViewed: Viewed[] = [];

jest.mock('@/store/useAppStore', () => ({
  useAppStore: (selector: (state: { recentlyViewed: Viewed[] }) => unknown) =>
    selector({ recentlyViewed: mockRecentlyViewed }),
}));

import { renderHook } from '@testing-library/react-native';
import type { CatalogueProduct } from '@zaff-it/shared/types';

import { useHomeShelves } from '@/features/home/hooks/useHomeShelves';
import { feedAfterShelves } from '@/features/home/homeShelves';

const product = (over: Partial<CatalogueProduct> & { product_id: string }): CatalogueProduct => ({
  store_id: 'store-1',
  name: 'Product',
  category_name: 'Snacks',
  image_url: null,
  mrp_paise: 5000,
  selling_price_paise: 4000,
  available_to_sell: 10,
  unit_label: '1 pc',
  eta_max_minutes: 20,
  ...over,
});

const ids = (items: readonly { product_id: string }[]) => items.map((p) => p.product_id);

test('no product appears in both a header shelf and the feed', async () => {
  mockRecentlyViewed = [{ productId: 'chips' }, { productId: 'soap' }, { productId: 'gone' }];

  const milk = product({
    product_id: 'milk',
    name: 'Milk',
    category_name: 'Dairy & Breakfast',
    selling_price_paise: 3000,
  });
  const atta = product({
    product_id: 'atta',
    name: 'Atta',
    category_name: 'Groceries',
    selling_price_paise: 4500,
  });
  const apple = product({
    product_id: 'apple',
    name: 'Apple',
    category_name: 'Fruits',
    selling_price_paise: 8000,
  });
  const chips = product({ product_id: 'chips', name: 'Chips', selling_price_paise: 2000 });
  const biscuit = product({
    product_id: 'biscuit',
    name: 'Biscuit',
    selling_price_paise: 4000,
  });
  const dal = product({
    product_id: 'dal',
    name: 'Dal',
    category_name: 'Staples',
    selling_price_paise: 12500,
  });
  const soap = product({
    product_id: 'soap',
    name: 'Soap',
    category_name: 'Personal Care',
    selling_price_paise: 11000,
  });
  const shampoo = product({
    product_id: 'shampoo',
    name: 'Shampoo',
    category_name: 'Personal Care',
    selling_price_paise: 12000,
  });
  const products = [milk, atta, apple, chips, biscuit, dal, soap, shampoo];

  const { result } = await renderHook(() =>
    useHomeShelves(products, [milk], [atta], { items: [apple] }, []),
  );

  const shelves = result.current;
  const shelfIds = [
    ...ids(shelves.under99Products),
    ...ids(shelves.essentialsProducts),
    ...ids(shelves.recentlyViewedProducts),
  ];
  const feedIds = ids(feedAfterShelves(products, shelves.railIds));

  /* The shelves match their own rules. */
  expect(ids(shelves.under99Products)).toEqual(['chips', 'biscuit']);
  expect(ids(shelves.essentialsProducts)).toEqual(['dal']);
  expect(ids(shelves.recentlyViewedProducts)).toEqual(['soap']);

  /* No id repeats inside the header, and every shown id is in railIds. */
  expect(new Set(shelfIds).size).toBe(shelfIds.length);
  for (const id of shelfIds) expect(shelves.railIds.has(id)).toBe(true);

  /* The feed keeps only what no shelf shows. */
  expect(feedIds).toEqual(['shampoo']);
  expect(feedIds.filter((id) => shelfIds.includes(id))).toEqual([]);
});

test('a catalogue whose every product is in a shelf still keeps a non-empty feed', async () => {
  mockRecentlyViewed = [];
  const chips = product({ product_id: 'chips', selling_price_paise: 2000 });
  const biscuit = product({ product_id: 'biscuit', selling_price_paise: 3000 });
  const products = [chips, biscuit];

  const { result } = await renderHook(() =>
    useHomeShelves(products, [], [], { items: [] }, []),
  );
  const feed = feedAfterShelves(products, result.current.railIds);

  expect(feed.length).toBeGreaterThan(0);
});
