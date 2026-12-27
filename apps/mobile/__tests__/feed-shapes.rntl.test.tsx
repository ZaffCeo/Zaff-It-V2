/**
 * The four feed shapes, rendered.
 *
 * `feed-shapes.test.ts` proves the *schedule* (which block goes where, no
 * duplicate products, deals only over real cuts). This file proves the block
 * that lands on screen actually says what the plan claimed and offers the one
 * action it should:
 *
 *   - the offers block prints a discount only for a genuinely discounted tile;
 *   - the restock list shows the **size** next to the price (a bare "₹85" is the
 *     oldest trick in the aisle);
 *   - a collection card titles itself with the category the items share, and
 *     falls back to a neutral heading instead of inventing a theme;
 *   - the featured pick carries the store name, because a single hero card is
 *     exactly where a customer asks "who is selling me this?".
 */
/*
 * The studio stage is mocked away, narrowly.
 *
 * `@/shared/ui` is the only permitted entry point for the UI kit, and importing
 * it pulls in the motion kit — which pulls Reanimated, whose Jest mock in this
 * environment resolves a worklets native module that does not exist under
 * `node`. That is a harness problem, not a product one: the block's behaviour
 * (what it prints, what a tap does) is what these tests are about, so the stage
 * becomes a plain container and the rest of the real modules stay real.
 */
jest.mock('@/shared/ui', () => {
  const mockReact = jest.requireActual('react');
  const mockNative = jest.requireActual('react-native');
  /* Forwards the rest of the props, because a card's add control *is* a
   * `BouncePress` and its accessibility label is what the tap test finds. */
  const container =
    (name: string) =>
    ({
      children,
      overlay,
      ...rest
    }: {
      children?: unknown;
      overlay?: unknown;
      [key: string]: unknown;
    }) =>
      mockReact.createElement(
        mockNative.View,
        { testID: name, ...rest },
        /* `overlay` carries the discount chip and the heart on `ProductCard`, so a
         * mock that dropped it would make this file unable to see the card's own
         * decisions. */
        overlay as never,
        children,
      );
  /* The one add control. Mocked as a real button carrying the dictionary verb,
   * because these tests assert that the row's ADD says "Add" in the chosen
   * language — the behaviour the shared pill exists to guarantee. */
  const addPill = ({
    label,
    accessibilityLabel,
    onPress,
  }: {
    label?: string;
    accessibilityLabel?: string;
    onPress?: () => void;
  }) =>
    mockReact.createElement(
      mockNative.Pressable,
      { accessibilityLabel, accessibilityRole: 'button', onPress },
      mockReact.createElement(mockNative.Text, null, label),
    );
  return {
    AddToCartPill: addPill,
    ProductStage: container('ProductStage'),
    /* The shapes now share `ProductCard`, which also wraps its add control in
     * `PopInView` and its tiles in `BouncePress`. Same narrow mock, same reason:
     * the motion kit pulls a worklets native module that does not exist under node. */
    PopInView: container('PopInView'),
    BouncePress: container('BouncePress'),
    /* The grid and rail cards now wrap the tile in `LiftPress` (entrance + press
     * spring). Same narrow container mock, so the nested controls stay reachable. */
    LiftPress: container('LiftPress'),
  };
});

import { fireEvent, render } from '@testing-library/react-native';

import { getTranslation } from '@/i18n';
import {
  CollectionBlock,
  CompactBlock,
  DealsBlock,
  FeaturedBlock,
} from '@/features/home/components/FeedStyleSlots';
import type { CatalogueProduct } from '@zaff-it/shared/types';

const product = (over: Partial<CatalogueProduct> & { product_id: string }): CatalogueProduct => ({
  store_id: 'store-1',
  store_name: 'Zaff Fresh — Apna Fruits Godown',
  name: 'Amul Taaza Toned Milk',
  category_name: 'Dairy & Breakfast',
  image_url: null,
  mrp_paise: 6000,
  selling_price_paise: 5400,
  available_to_sell: 10,
  unit_label: '500 ml',
  eta_min_minutes: 25,
  eta_max_minutes: 30,
  ...over,
});

const noCart = () => undefined;
const add = jest.fn();
const change = jest.fn();
const open = jest.fn();

beforeEach(() => {
  add.mockClear();
  change.mockClear();
  open.mockClear();
});

/*
 * Real English, not `{} as never`: the shapes now share `ProductCard`, whose labels
 * are composed from `t` ("Add Parle-G"), so a stub dictionary would make the card
 * announce "undefined Parle-G" and the assertions would be testing the stub.
 */
const t = getTranslation('en');

const baseProps = {
  cartLine: noCart,
  wishlistIds: {} as Record<string, boolean>,
  onToggleWishlist: jest.fn(),
  cartFlight: { refFor: () => () => {}, launch: jest.fn() },
  onAdd: add,
  onChangeQuantity: change,
  onOpenDetail: open,
  t,
};

describe('DealsBlock', () => {
  const items = [
    product({ product_id: 'a', name: 'Amul Butter', mrp_paise: 6000, selling_price_paise: 5400 }),
    product({ product_id: 'b', name: 'Parle-G', mrp_paise: 4000, selling_price_paise: 4000 }),
  ];

  it('prints the percentage only for a tile that is really discounted', async () => {
    const view = await render(<DealsBlock {...baseProps} items={items} />);
    expect(view.getByText("Today's deals")).toBeOnTheScreen();
    // 6000 → 5400 is 10%.
    expect(view.getByText('10% OFF')).toBeOnTheScreen();
    // Parle-G is full price: no badge, because there is no cut to claim.
    expect(view.queryByText('0% OFF')).toBeNull();
  });

  /*
   * The regression this round removed: the deals row drew its own tile, so the two
   * blocks a customer scrolls through in ten seconds offered different cards — one
   * with a heart and a stepper, one without. The test is a wishlist label and an
   * "Add" because those are the two affordances the old tile did not have.
   */
  it('renders the same card as the grid, heart and all', async () => {
    const view = await render(<DealsBlock {...baseProps} items={items} />);
    expect(view.getByLabelText('Wishlist Parle-G')).toBeOnTheScreen();
    expect(view.getAllByText('Add')).toHaveLength(2);
  });

  it('adds the tile the customer tapped, not the first one', async () => {
    const view = await render(<DealsBlock {...baseProps} items={items} />);
    await fireEvent.press(view.getByLabelText('Add Parle-G'));
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0].product_id).toBe('b');
  });
});

describe('CompactBlock', () => {
  it('shows the size beside the price', async () => {
    const view = await render(
      <CompactBlock
        {...baseProps}
        items={[product({ product_id: 'a', name: 'Tata Salt', unit_label: '1 kg' })]}
      />,
    );
    expect(view.getByText('Quick restock')).toBeOnTheScreen();
    expect(view.getByText('Tata Salt')).toBeOnTheScreen();
    // The size is the thing that makes the price comparable across packs.
    expect(view.getByText('1 kg')).toBeOnTheScreen();
  });

  it('opens detail instead of adding when the row itself is tapped', async () => {
    const view = await render(
      <CompactBlock {...baseProps} items={[product({ product_id: 'a', name: 'Tata Salt' })]} />,
    );
    await fireEvent.press(view.getByLabelText('Tata Salt'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
  });
});

describe('CollectionBlock', () => {
  const items = [
    product({ product_id: 'a', name: 'Amul Milk' }),
    product({ product_id: 'b', name: 'Britannia Bread', category_name: 'Bakery' }),
  ];

  it('titles itself with the shared category when there is one', async () => {
    const view = await render(
      <CollectionBlock {...baseProps} items={[items[0]]} sharedCategory="Dairy & Breakfast" />,
    );
    expect(view.getByText('Dairy & Breakfast')).toBeOnTheScreen();
  });

  it('falls back to a neutral heading rather than inventing a theme', async () => {
    const view = await render(<CollectionBlock {...baseProps} items={items} />);
    expect(view.getByText('Handpicked for you')).toBeOnTheScreen();
    expect(view.queryByText('Dairy & Breakfast')).toBeNull();
  });
});

describe('FeaturedBlock', () => {
  it('names the store on the hero card', async () => {
    const view = await render(
      <FeaturedBlock {...baseProps} items={[product({ product_id: 'a' })]} />,
    );
    expect(view.getByText("Today's pick")).toBeOnTheScreen();
    expect(view.getByText(/Zaff Fresh — Apna Fruits Godown/)).toBeOnTheScreen();
  });

  it('renders nothing when the plan has no product left to feature', async () => {
    const view = await render(<FeaturedBlock {...baseProps} items={[]} />);
    expect(view.toJSON()).toBeNull();
  });
});
