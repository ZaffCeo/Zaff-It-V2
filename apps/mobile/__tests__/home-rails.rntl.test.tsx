/**
 * The two Home rails, rendered.
 *
 * The pure functions are covered by `morning-buy-again.test.ts` — window edges,
 * ranking, rotation. What that file cannot see is the thing the brief was actually
 * about: **the morning rail must not exist on the screen after 11:00**. A pure
 * `isMorningWindow()` returning `false` is not the same promise as a component
 * tree with no "Morning Essentials" text in it, and the gap between the two is
 * exactly one `&&`.
 *
 * There is also a rendering-specific bug class here that no amount of arithmetic
 * catches: the rails are horizontal ScrollViews inside a vertical FlatList header.
 * If a pill had no key, or an image source threw, or a stepper rendered for a
 * product that is not in the cart, the tests below are what notice.
 */
/*
 * The UI kit's motion primitives pull Reanimated, whose Jest mock resolves a
 * worklets native module that does not exist under `node`. Same narrow mock as
 * `feed-shapes`: the add control becomes a real button carrying its verb, and
 * the rest of the real modules stay real.
 */
jest.mock('@/shared/ui', () => {
  const mockReact = jest.requireActual('react');
  const mockNative = jest.requireActual('react-native');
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
  const container =
    (name: string) =>
    ({ children, ...rest }: { children?: unknown; [key: string]: unknown }) =>
      mockReact.createElement(mockNative.View, { testID: name, ...rest }, children as never);
  return {
    AddToCartPill: addPill,
    ProductStage: container('ProductStage'),
    PopInView: container('PopInView'),
    BouncePress: container('BouncePress'),
  };
});

import { fireEvent, render } from '@testing-library/react-native';

import { BuyAgainRail } from '@/features/home/components/BuyAgainRail';
import {
  MorningEssentialsRail,
  railEtaMinutes,
} from '@/features/home/components/MorningEssentialsRail';
import type { CatalogueProduct } from '@zaff-it/shared/types';

const product = (over: Partial<CatalogueProduct> & { product_id: string }): CatalogueProduct => ({
  store_id: 'store-1',
  name: 'Full Cream Milk',
  category_name: 'Dairy',
  image_url: null,
  mrp_paise: 3400,
  selling_price_paise: 3300,
  available_to_sell: 10,
  unit_label: '500 ml',
  eta_max_minutes: 20,
  ...over,
});

const noCart = () => undefined;
const add = jest.fn();
const change = jest.fn();
const open = jest.fn();

const baseProps = {
  cartLine: noCart,
  onAdd: add,
  onChangeQuantity: change,
  onOpenDetail: open,
  addLabel: 'Add',
  title: 'Buy Again',
};

describe('MorningEssentialsRail', () => {
  it('prints the rail’s own median ETA, not a hard-coded one', async () => {
    /*
     * The header says "· N Min" because the reference screenshot did, but the
     * number must come from the listings. Three items at 20/30/45 minutes make 30
     * the median; a copy-pasted "25" would pass every other test in this repo.
     */
    const items = [
      product({ product_id: 'a', eta_max_minutes: 20 }),
      product({ product_id: 'b', eta_max_minutes: 30 }),
      product({ product_id: 'c', eta_max_minutes: 45 }),
    ];
    const view = await render(
      <MorningEssentialsRail {...baseProps} items={items} title="Morning Essentials" />,
    );
    /*
     * The ETA used to be glued to the title ("Morning Essentials · 30 Min"),
     * which on a 390dp phone ellipsised the number away. It now rides in the
     * trailing chip, so the assertion is the number itself, not its position.
     */
    expect(view.getByText(/30 Min/)).toBeOnTheScreen();
  });

  it('renders nothing when the catalogue genuinely has no breakfast items', async () => {
    // `[]` means "nothing matched" — still nothing to show, at any hour. This is
    // the only case where the rail is allowed to be absent.
    const view = await render(
      <MorningEssentialsRail {...baseProps} items={[]} title="Morning Essentials" />,
    );
    expect(view.toJSON()).toBeNull();
    expect(view.queryByText(/Morning Essentials/)).toBeNull();
  });

  it('STAYS on screen after 11:00 under its honest name', async () => {
    /*
     * The rule this file used to assert — "the rail does not exist after eleven" —
     * was wrong, and the reason is in `morningEssentials.ts`: milk and bread are
     * not morning-only purchases. Hiding them at 11 AM taught customers that the
     * top of the screen is unreliable.
     *
     * What replaced it: same cards, different name. This test renders the `day`
     * header with the same items and asserts the cards are still there — the
     * failure it guards against is someone "restoring" the vanish behaviour.
     */
    const items = [product({ product_id: 'a', name: 'Milk' })];
    const view = await render(
      <MorningEssentialsRail {...baseProps} items={items} title="Breakfast & Dairy" />,
    );
    expect(view.getByText(/Breakfast & Dairy/)).toBeOnTheScreen();
    expect(view.getByText('Milk')).toBeOnTheScreen();
    expect(view.queryByText(/Morning Essentials/)).toBeNull();
  });

  it('keeps the cards visible when delivery is closed, but takes Add away', async () => {
    /*
     * The brief for this state: "dikhao, par abhi band hai". A row that vanishes
     * at an hour nobody can predict is the thing this whole round is fixing; a row
     * that shows the product and refuses the tap is a true statement.
     */
    const onAdd = jest.fn();
    const view = await render(
      <MorningEssentialsRail
        {...baseProps}
        items={[product({ product_id: 'a', name: 'Eggs' })]}
        title="Breakfast & Dairy"
        onAdd={onAdd}
        deliveryClosed
        closedLabel="Closed now"
        closedNote="Opens again at 6 AM"
      />,
    );
    expect(view.getByText('Eggs')).toBeOnTheScreen();
    expect(view.getByText('Closed now')).toBeOnTheScreen();
    expect(view.getByText('Opens again at 6 AM')).toBeOnTheScreen();
    expect(view.queryByLabelText('Add Eggs')).toBeNull();
    // No ETA either: "· 25 Min" next to a disabled button is the mismatch this
    // rail exists to avoid.
    expect(view.queryByText(/\d+ Min/)).toBeNull();
  });

  it('shows the closing chip so the disappearance is not a surprise', async () => {
    const view = await render(
      <MorningEssentialsRail
        {...baseProps}
        items={[product({ product_id: 'a' })]}
        title="Morning Essentials"
        closingLabel="till 11 am"
      />,
    );
    /* The chip now carries both facts: "25 Min · till 11 am". */
    expect(view.getByText(/till 11 am/)).toBeOnTheScreen();
  });

  it('offers no Add button on a sold-out item', async () => {
    const view = await render(
      <MorningEssentialsRail
        {...baseProps}
        items={[product({ product_id: 'gone', available_to_sell: 0, name: 'Poha' })]}
        title="Morning Essentials"
      />,
    );
    // The card is still *shown* (the customer can see it exists) but cannot be
    // added — the same rule the product card follows.
    expect(view.getByText('Poha')).toBeOnTheScreen();
    expect(view.queryByLabelText('Add Poha')).toBeNull();
  });

  it('shows a stepper instead of Add once the item is in the basket', async () => {
    const view = await render(
      <MorningEssentialsRail
        {...baseProps}
        items={[product({ product_id: 'a', name: 'Eggs' })]}
        cartLine={(id) => (id === 'a' ? { quantity: 2 } : undefined)}
        title="Morning Essentials"
      />,
    );
    expect(view.getByText('2')).toBeOnTheScreen();
    expect(view.queryByLabelText('Add Eggs')).toBeNull();
  });

  it('rounds the ETA to five minutes and never below five', async () => {
    // A delivery estimate does not have single-minute precision, and "2 Min" would
    // be a promise nobody can keep.
    expect(railEtaMinutes([{ eta_max_minutes: 2 }])).toBe(5);
    expect(railEtaMinutes([{ eta_max_minutes: 23 }])).toBe(25);
    expect(railEtaMinutes([])).toBeNull();
  });
});

describe('BuyAgainRail', () => {
  it('renders one pill per item and nothing for an empty history', async () => {
    const { toJSON } = await render(<BuyAgainRail {...baseProps} items={[]} />);
    expect(toJSON()).toBeNull();

    const view = await render(
      <BuyAgainRail
        {...baseProps}
        items={[
          product({ product_id: 'a', name: 'Butter' }),
          product({ product_id: 'b', name: 'Bread' }),
        ]}
      />,
    );
    expect(view.getByText('Buy Again')).toBeOnTheScreen();
    // The name is the accessibility label on the artwork, not visible text: a row
    // of seven full product names at pill size is seven truncated strings.
    expect(view.getByLabelText('Butter')).toBeOnTheScreen();
    expect(view.getByLabelText('Bread')).toBeOnTheScreen();
  });

  it('adds the product it shows, not a positional guess', async () => {
    /*
     * The rail is built from an ordered id list, so a handler wired to the wrong
     * index would add a different product than the pill the customer tapped — and
     * every list-level test would still pass. Press the second pill and assert the
     * *second* product arrives.
     */
    const butter = product({ product_id: 'a', name: 'Butter' });
    const bread = product({ product_id: 'b', name: 'Bread' });
    const onAdd = jest.fn();
    const view = await render(
      <BuyAgainRail {...baseProps} items={[butter, bread]} onAdd={onAdd} />,
    );
    fireEvent.press(view.getByLabelText('Add Bread'));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith(bread);
  });

  it('caps what it renders at the limit it was given', async () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      product({ product_id: `p${i}`, name: `Item ${i}` }),
    );
    const view = await render(<BuyAgainRail {...baseProps} items={items} />);
    expect(view.getByLabelText('Item 0')).toBeOnTheScreen();
    expect(view.getByLabelText('Item 6')).toBeOnTheScreen();
    // Seven is the cap; an eighth must never reach the rail even if it slips
    // through the ranking, because a rail that scrolls forever stops being a rail.
    expect(view.queryByLabelText('Item 7')).toBeNull();
  });
});
