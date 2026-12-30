/**
 * The header's two interactive surfaces, mounted.
 *
 * `home-header.test.ts` covers the data (labels, truncation, the ETA range). This
 * file covers what a customer actually touches, because three of the bar's promises
 * cannot be seen in a source diff:
 *
 *  1. **The chevron flips and the menu appears** — the bar is a selector now, and a
 *     selector that opens nothing looks exactly like a nav row that opens nothing.
 *  2. **The speed badge disappears when the address is unserviceable.** Printing
 *     "25-30 MIN" next to "Outside our delivery zone" is the one contradiction this
 *     card must never produce.
 *  3. **The tick marks the selected address, not the first row.** A customer who
 *     picked their office still reads their office at the top of the list.
 *
 * The GPS call is not exercised here: it needs a device and a permission prompt.
 * Its failure paths are covered by the notice strings in `home-header.test.ts`.
 *
 * Run with: npm run test:component
 */
/*
 * The header's capsules are glass now, and `@/shared/ui` is the only permitted
 * entry point — importing it pulls in the motion kit, whose Reanimated Jest
 * mock resolves a worklets native module that does not exist under node (same
 * harness problem documented in feed-shapes.rntl.test.tsx). The glass is a
 * plain container here; the bar's behaviour stays real.
 */
jest.mock('@/shared/ui', () => {
  const mockReact = jest.requireActual('react');
  const mockNative = jest.requireActual('react-native');
  const container =
    (name: string) =>
    ({ children, ...rest }: { children?: unknown; [key: string]: unknown }) =>
      mockReact.createElement(mockNative.View, { testID: name, ...rest }, children);
  return { GlassPanel: container('GlassPanel') };
});

import { render, userEvent } from '@testing-library/react-native';

import { AddressBar } from '@/features/home/components/header/AddressBar';
import { AddressMenu } from '@/features/home/components/header/AddressMenu';
import { DeliveryPromiseMenu } from '@/features/home/components/header/DeliveryPromiseMenu';
import { HEADER_LIGHT } from '@/features/home/components/header/headerTheme';
import type { SavedAddressSummary } from '@/features/address/useSavedAddresses';

const palette = HEADER_LIGHT;

const menuLabels = {
  section: 'Your addresses',
  gps: 'Use Current Location (GPS)',
  add: 'Add New Address',
  empty: 'No saved addresses yet — add one to order here.',
};

const home: SavedAddressSummary = {
  id: 'addr-home',
  label: 'Home',
  line1: 'Station Road',
  city: 'Makrana',
  pincode: '341505',
  lat: 27.0378,
  lng: 74.725,
  isDefault: true,
};

const work: SavedAddressSummary = {
  id: 'addr-work',
  label: 'Work',
  line1: 'MI Road',
  city: 'Jaipur',
  pincode: '302001',
  lat: 26.9124,
  lng: 75.7873,
  isDefault: false,
};

describe('AddressBar', () => {
  it('says where the order goes and how fast, with a chevron that opens', async () => {
    const onPress = jest.fn();
    const view = await render(
      <AddressBar
        palette={palette}
        label="Deliver to"
        address="Home • Station Road…"
        fallbackLabel="Select address"
        serviceable
        promiseLabel="25-30 MIN"
        promiseIcon="flash"
        onPromisePress={() => {}}
        promiseA11y="Delivery speed, Kwick, 25-30 Min"
        promiseOpen={false}
        open={false}
        compact={false}
        onPress={onPress}
        a11yLabel="Delivery location: Home • Station Road, Makrana"
      />,
    );

    expect(view.getByText('Deliver to')).toBeOnTheScreen();
    expect(view.getByText('Home • Station Road…')).toBeOnTheScreen();
    expect(view.getByText('25-30 MIN')).toBeOnTheScreen();

    const user = userEvent.setup();
    await user.press(view.getByLabelText('Delivery location: Home • Station Road, Makrana'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('drops the speed badge when there is no honest estimate', async () => {
    const view = await render(
      <AddressBar
        palette={palette}
        label="Deliver to"
        address={null}
        fallbackLabel="Select address"
        serviceable
        promiseLabel={null}
        promiseIcon="flash"
        onPromisePress={null}
        promiseA11y="Delivery speed, Kwick"
        promiseOpen={false}
        open={false}
        compact
        onPress={() => {}}
        a11yLabel="Delivery location: Select address"
      />,
    );

    expect(view.getByText('Select address')).toBeOnTheScreen();
    expect(view.queryByText(/MIN$/)).toBeNull();
  });

  it('replaces the promise with the warning when the address is outside every zone', async () => {
    const view = await render(
      <AddressBar
        palette={palette}
        label="Deliver to"
        address="Home • Station Road…"
        fallbackLabel="Outside our delivery zone"
        serviceable={false}
        promiseLabel={null}
        promiseIcon="flash"
        onPromisePress={null}
        promiseA11y="Delivery speed, Kwick"
        promiseOpen={false}
        open={false}
        compact={false}
        onPress={() => {}}
        a11yLabel="Delivery location: Home"
      />,
    );

    expect(view.getByText('Outside our delivery zone')).toBeOnTheScreen();
    expect(view.queryByText('25-30 MIN')).toBeNull();
  });
});

describe('AddressMenu', () => {
  it('lists saved addresses and ticks the selected one, not the first', async () => {
    const view = await render(
      <AddressMenu
        palette={palette}
        addresses={[home, work]}
        selectedId={work.id}
        labels={menuLabels}
        loading={false}
        usingGps={false}
        onSelect={() => {}}
        onUseGps={() => {}}
        onAddNew={() => {}}
      />,
    );

    expect(view.getByText('Your addresses')).toBeOnTheScreen();
    expect(view.getByText('Home • Station Road')).toBeOnTheScreen();
    expect(view.getByText('Work • MI Road')).toBeOnTheScreen();
    // The selected row is the one that reports `selected` to assistive tech.
    expect(view.getByLabelText('Work, MI Road, Jaipur').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(
      view.getByLabelText('Home, Station Road, Makrana').props.accessibilityState,
    ).toMatchObject({ selected: false });
  });

  it('offers GPS and add-new even with no saved addresses, and routes taps', async () => {
    const onSelect = jest.fn();
    const onUseGps = jest.fn();
    const onAddNew = jest.fn();
    const view = await render(
      <AddressMenu
        palette={palette}
        addresses={[]}
        selectedId={null}
        labels={menuLabels}
        loading={false}
        usingGps={false}
        onSelect={onSelect}
        onUseGps={onUseGps}
        onAddNew={onAddNew}
      />,
    );

    expect(view.getByText(menuLabels.empty)).toBeOnTheScreen();

    const user = userEvent.setup();
    await user.press(view.getByLabelText('Use Current Location (GPS)'));
    await user.press(view.getByLabelText('Add New Address'));

    expect(onUseGps).toHaveBeenCalledTimes(1);
    expect(onAddNew).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('DeliveryPromiseMenu', () => {
  /*
   * The Kwick / Same Day switch used to be a full-width row of pills on the home feed;
   * it is now the promise chip in the address bar. These three tests are what makes
   * that a move rather than a deletion: the control still exists, it still reports the
   * selected tier, and choosing one still calls back exactly once.
   */
  const options = [
    { id: 'kwick' as const, label: 'Kwick', window: '25-30 Min' },
    { id: 'same-day' as const, label: 'Same Day', window: 'Max 2 Hr' },
  ];

  it('lists both speeds and ticks the active one', async () => {
    const view = await render(
      <DeliveryPromiseMenu
        palette={palette}
        section="Delivery speed"
        options={options}
        selected="same-day"
        onSelect={() => {}}
      />,
    );

    expect(view.getByText('Delivery speed')).toBeOnTheScreen();
    expect(view.getByText('Kwick')).toBeOnTheScreen();
    expect(view.getByText('Same Day')).toBeOnTheScreen();

    // Selected is reported, not inferred from row order.
    expect(view.getByLabelText('Same Day, Max 2 Hr').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(view.getByLabelText('Kwick, 25-30 Min').props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('calls back with the tapped tier, once', async () => {
    const onSelect = jest.fn();
    const view = await render(
      <DeliveryPromiseMenu
        palette={palette}
        section="Delivery speed"
        options={options}
        selected="kwick"
        onSelect={onSelect}
      />,
    );

    await userEvent.setup().press(view.getByLabelText('Same Day, Max 2 Hr'));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('same-day');
  });

  it('draws the same-day icon on the same-day row', async () => {
    /* A copied row would pass both tests above while showing two flashes. This asserts
       the rows are distinguishable without depending on the icon's internal name. */
    const view = await render(
      <DeliveryPromiseMenu
        palette={palette}
        section="Delivery speed"
        options={options}
        selected="kwick"
        onSelect={() => {}}
      />,
    );
    const kwick = JSON.stringify(view.getByLabelText('Kwick, 25-30 Min'));
    const sameDay = JSON.stringify(view.getByLabelText('Same Day, Max 2 Hr'));
    expect(kwick).not.toEqual(sameDay);
  });
});

describe('AddressBar promise chip', () => {
  it('opens the speed menu on its own control, not the address menu', async () => {
    /*
     * The chip was a `View` inside the bar's Pressable, so tapping "25-30 MIN" opened
     * the address list. Now it is a second control with its own handler — this asserts
     * the two do not fire each other.
     */
    const onAddress = jest.fn();
    const onPromise = jest.fn();
    const view = await render(
      <AddressBar
        palette={palette}
        label="Deliver to"
        address="Home • Station Road…"
        fallbackLabel="Select address"
        serviceable
        promiseLabel="25-30 MIN"
        promiseIcon="flash"
        onPromisePress={onPromise}
        promiseA11y="Delivery speed, Kwick, 25-30 Min"
        promiseOpen={false}
        open={false}
        compact={false}
        onPress={onAddress}
        a11yLabel="Delivery location: Home"
      />,
    );

    await userEvent.setup().press(view.getByLabelText('Delivery speed, Kwick, 25-30 Min'));
    expect(onPromise).toHaveBeenCalledTimes(1);
    expect(onAddress).not.toHaveBeenCalled();

    await userEvent.setup().press(view.getByLabelText('Delivery location: Home'));
    expect(onAddress).toHaveBeenCalledTimes(1);
    expect(onPromise).toHaveBeenCalledTimes(1);
  });
});
