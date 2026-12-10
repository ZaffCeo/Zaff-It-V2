import { fireEvent, render } from '@testing-library/react-native';
import type { CatalogueProduct } from '@zaff-it/shared/types';

import { CompactProductCard } from '@/features/home/components/CompactProductCard';
import { ProductCard } from '@/features/home/components/ProductCard';
import { TRANSLATIONS } from '@/i18n';

// Use the real stage without initializing the unrelated native animation
// modules in the UI barrel. The sold-out fixture does not render cart controls.
jest.mock('@/shared/ui', () => ({
  ProductStage: jest.requireActual('@/shared/ui/ProductStage').ProductStage,
}));

// LocalizedText needs a language, but mounting a card should not hydrate the app store.
jest.mock('@/store/useAppStore', () => ({
  formatPaise: jest.requireActual('@zaff-it/shared/money').formatPaise,
  useAppStore: (select: (state: { language: string }) => unknown) => select({ language: 'en' }),
}));

const add = jest.fn();
const change = jest.fn();
const open = jest.fn();

const cardItem: CatalogueProduct = {
  store_id: 'store-1',
  store_name: 'Test Store',
  category_name: 'Pantry',
  unit_label: '1 kg',
  eta_min_minutes: 10,
  eta_max_minutes: 20,
  product_id: 'salt',
  name: 'Tata Salt',
  image_url: 'https://cdn.example/catalogue/salt.webp',
  mrp_paise: 4000,
  selling_price_paise: 3000,
  available_to_sell: 0,
};

test('the compact card stages bundled art when a listing has no photo and keeps the discount', async () => {
  const view = await render(
    <CompactProductCard
      item={{ ...cardItem, image_url: null }}
      inCart={undefined}
      onAdd={add}
      onChangeQuantity={change}
      onOpenDetail={open}
    />,
  );

  expect(
    view.getByTestId('product-stage-backdrop', { includeHiddenElements: true }),
  ).toBeOnTheScreen();
  expect(view.queryByTestId('product-stage-shadow', { includeHiddenElements: true })).toBeNull();
  expect(view.getByText('25% OFF')).toBeOnTheScreen();
});

test('the grid card stages the listing photo without losing its wishlist action or discount', async () => {
  const onToggleWishlist = jest.fn();
  const view = await render(
    <ProductCard
      item={cardItem}
      inCart={undefined}
      isWishlisted={false}
      onToggleWishlist={onToggleWishlist}
      onAdd={add}
      onChangeQuantity={change}
      cartFlight={{ refFor: () => () => {}, launch: jest.fn() }}
      t={TRANSLATIONS.en}
    />,
  );

  const listingSource = expect.arrayContaining([expect.objectContaining({ uri: cardItem.image_url })]);
  expect(view.getByLabelText('Tata Salt')).toHaveProp('source', listingSource);
  expect(view.getByTestId('product-stage-backdrop', { includeHiddenElements: true })).toHaveProp(
    'source',
    listingSource,
  );
  expect(view.getByTestId('product-stage-shadow')).toBeOnTheScreen();
  expect(view.getByText('25% OFF')).toBeOnTheScreen();
  await fireEvent.press(view.getByRole('button', { name: 'Wishlist Tata Salt' }));
  expect(onToggleWishlist).toHaveBeenCalledWith(cardItem.product_id);
});
