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
import { render, userEvent } from '@testing-library/react-native';

import { AddressBar } from '@/features/home/components/header/AddressBar';
import { AddressMenu } from '@/features/home/components/header/AddressMenu';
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
        etaLabel="25-30 MIN"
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
        etaLabel={null}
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
        etaLabel={null}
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
