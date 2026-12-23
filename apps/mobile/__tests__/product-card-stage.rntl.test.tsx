import { useRoute } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render } from '@testing-library/react-native';

import { CompactProductCard } from '@/features/home/components/CompactProductCard';
import { ProductCard } from '@/features/home/components/ProductCard';
import { getTranslation } from '@/i18n';
import { ProductDetailScreen } from '@/screens/customer/discovery/ProductDetailScreen';
import type { CatalogueProduct } from '@zaff-it/shared/types';

// Keep the real stage while stubbing the Reanimated primitives exported from
// the shared UI barrel; Reanimated's native runtime cannot load in this Jest preset.
jest.mock('@/shared/ui/PremiumKit', () => ({
  PressableScale: jest.requireActual('react-native').Pressable,
}));
jest.mock('@/shared/ui/BottomSheetModal', () => ({
  BottomSheetModal: () => null,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({}),
  useRoute: jest.fn(),
}));
jest.mock('@/core/api/supabase', () => ({
  ...jest.requireActual('@/core/api/supabase'),
  isSupabaseConfigured: () => false,
}));

const product: CatalogueProduct = {
  product_id: 'product-1',
  store_id: 'store-1',
  store_name: 'Corner Shop',
  name: 'Tata Salt',
  category_name: 'Pantry',
  image_url: 'https://cdn.example/catalogue/salt.webp',
  mrp_paise: 2500,
  selling_price_paise: 2000,
  available_to_sell: 10,
  unit_label: '1 kg',
  eta_min_minutes: 10,
  eta_max_minutes: 20,
};

const cardProps = {
  inCart: undefined,
  onAdd: jest.fn(),
  onChangeQuantity: jest.fn(),
  onOpenDetail: jest.fn(),
};

const allLayers = { includeHiddenElements: true };

/*
 * The grid card stages ONE copy of the seller's photograph, not two.
 *
 * Until commit 04c84a7 it drew a blurred duplicate behind a contained original. The
 * catalogue's supplier photographs arrive already inside a white rectangle, so the
 * duplicate traced that rectangle as a visible frame around every tile — the card
 * read as a picture in a picture. `flat` replaced it with a single contained image on
 * the card's own surface. The wishlist control is still here and still the point of
 * this test's second half, so it stays asserted.
 */
test('the grid stages one copy of the seller photo and keeps the wishlist overlay usable', async () => {
  const onToggleWishlist = jest.fn();
  const t = getTranslation('en');
  const view = await render(
    <ProductCard
      {...cardProps}
      item={product}
      isWishlisted={false}
      onToggleWishlist={onToggleWishlist}
      t={t}
      cartFlight={{ refFor: () => () => {}, launch: jest.fn() }}
    />,
  );

  expect(view.queryByTestId('product-stage-backdrop', allLayers)).toBeNull();
  expect(view.queryByTestId('product-stage-shadow', allLayers)).toBeNull();
  const foreground = view.getByLabelText(product.name);
  expect(foreground.props.source).toEqual([expect.objectContaining({ uri: product.image_url })]);
  expect(foreground.props.contentFit).toBe('contain');
  expect(view.getByText('20% OFF')).toBeOnTheScreen();
  /*
   * The ETA chip is gone from the grid card by design (round 64): at three
   * columns the promise is made once in the header instead of on every tile, so
   * this asserts its absence rather than its text — a re-added chip would make
   * the tile taller than its neighbours in a three-up row.
   */
  expect(view.queryByText(`10-20 ${t.etaUnit}`)).toBeNull();

  await fireEvent.press(view.getByRole('button', { name: `Wishlist ${product.name}` }));
  expect(onToggleWishlist).toHaveBeenCalledTimes(1);
  expect(onToggleWishlist).toHaveBeenCalledWith(product.product_id);
});

/*
 * One action per control, not one action for the tile.
 *
 * The whole card used to be `accessibilityRole="button"` with a heart and an add
 * button inside it — a button inside a button, which is invalid on the web and
 * collapses three real actions into one announcement. The card is still named and
 * still opens the product on tap; what changed is that the controls are the only
 * things announced as buttons.
 */
test('the card is not one giant button around three real ones', async () => {
  const t = getTranslation('en');
  const view = await render(
    <ProductCard
      {...cardProps}
      item={product}
      isWishlisted={false}
      onToggleWishlist={jest.fn()}
      t={t}
      cartFlight={{ refFor: () => () => {}, launch: jest.fn() }}
    />,
  );

  const buttons = view.getAllByRole('button');
  /* The heart and the add control. Two, not three — the card is not a third. */
  expect(buttons).toHaveLength(2);
  expect(view.queryByRole('button', { name: new RegExp(`^${product.name},`) })).toBeNull();
  /* Still tappable and still named, so opening the product card is unaffected. */
  await fireEvent.press(view.getByLabelText(new RegExp(`^${product.name},`)));
});

/*
 * The rail card follows the grid card: one copy of the photograph, on the card's own
 * white surface. It kept the blurred duplicate until round 129, which is why the same
 * "picture in a picture" frame was still visible on the deals row after the grid was
 * fixed — and a rule that holds on one card and not the other is not a rule.
 */
test('a rail card stages one copy of the photo and falls back to the emoji when it is gone', async () => {
  const onOpenDetail = jest.fn();
  const withoutArt = {
    ...product,
    image_url: '',
    name: 'House Blend Coffee',
    selling_price_paise: 2500,
  };
  const view = await render(
    <CompactProductCard {...cardProps} item={product} onOpenDetail={onOpenDetail} />,
  );

  expect(view.queryByTestId('product-stage-backdrop', allLayers)).toBeNull();
  expect(view.queryByTestId('product-stage-shadow', allLayers)).toBeNull();
  const staged = view
    .getAllByLabelText(product.name)
    .filter((node) => node.props.source !== undefined);
  expect(staged).toHaveLength(1);
  expect(staged[0].props.source).toEqual([expect.objectContaining({ uri: product.image_url })]);
  expect(view.getByText('20% OFF')).toBeOnTheScreen();

  await view.rerender(
    <CompactProductCard {...cardProps} item={withoutArt} onOpenDetail={onOpenDetail} />,
  );

  expect(view.getByText('🛒')).toBeOnTheScreen();
  expect(view.queryByText(/% OFF/)).toBeNull();
});

/*
 * The rail card's add pill used to print a literal "ADD" — English on the one
 * control the card exists to offer, in an app that ships Hindi, Hinglish and
 * Marwari. It reads the same dictionary key as the grid card now.
 */
test("the rail card asks for the basket in the customer's language", async () => {
  const { useAppStore } = jest.requireActual(
    '@/store/useAppStore',
  ) as typeof import('@/store/useAppStore');
  const previous = useAppStore.getState().language;
  useAppStore.setState({ language: 'hi' });
  try {
    const view = await render(<CompactProductCard {...cardProps} item={product} />);
    const hindi = getTranslation('hi').addBtn;
    expect(hindi).not.toBe('ADD');
    expect(view.getAllByText(hindi).length).toBeGreaterThan(0);
    expect(view.queryByText('ADD')).toBeNull();
  } finally {
    useAppStore.setState({ language: previous });
  }
});

test.each([product.image_url, null])('detail hero handles image source %s', async (imageUrl) => {
  jest.mocked(useRoute).mockReturnValue({
    key: 'product-detail',
    name: 'ProductDetail',
    params: { product: { ...product, image_url: imageUrl } },
  });
  const view = await render(
    <SafeAreaProvider>
      <ProductDetailScreen />
    </SafeAreaProvider>,
  );

  expect(view.getByText(product.name)).toBeOnTheScreen();
  /*
   * The gallery was rebuilt since this test was written (a paged hero instead of
   * the card's `ProductStage`), and it had grown three nodes carrying the same
   * accessibility label — the pager, the pressable and the image. The contract
   * that matters is narrower and true: exactly one announced hero, and when the
   * seller has a photo it is the picture that is rendered.
   */
  expect(view.getAllByLabelText(product.name)).toHaveLength(1);
  if (imageUrl) {
    expect(view.getByTestId('pdp-hero-image').props.source).toEqual([
      expect.objectContaining({ uri: imageUrl }),
    ]);
  } else {
    /* No seller photo: bundled art or the fallback plate, never a network URI. */
    const hero = view.queryByTestId('pdp-hero-image');
    if (hero) expect(JSON.stringify(hero.props.source)).not.toContain('http');
  }
});
