/**
 * The basket screen's title bar, in the two widths that matter.
 *
 * Measured at 360dp: "Your Basket" and the "5 Items • 25 min" chip together gave
 * the title 126dp and it painted "Your Bas…". The chip now drops to the count
 * below 380dp — the ETA is repeated in the delivery card immediately under the
 * header — so the screen keeps its name at every width.
 */
import { Dimensions } from 'react-native';
import { render } from '@testing-library/react-native';
import React from 'react';

import { CartHeader } from '@/screens/customer/cart/CartHeader';

const props = {
  title: 'Your Basket',
  etaChipLabel: '5 Items • 25 min',
  itemsChipLabel: '5 Items',
  backLabel: 'Go back',
  onBack: () => {},
};

const setWidth = (width: number) =>
  Dimensions.set({
    window: { width, height: 800, scale: 2, fontScale: 1 },
    screen: { width, height: 800, scale: 2, fontScale: 1 },
  });

test('a 390dp phone keeps the ETA beside the title', async () => {
  setWidth(390);
  const view = await render(<CartHeader {...props} />);
  expect(view.getByText('5 Items • 25 min')).toBeOnTheScreen();
  expect(view.queryByText('5 Items')).toBeNull();
});

test('a 360dp phone drops the ETA and keeps the title whole', async () => {
  setWidth(360);
  const view = await render(<CartHeader {...props} />);
  expect(view.getByText('5 Items')).toBeOnTheScreen();
  expect(view.queryByText('5 Items • 25 min')).toBeNull();
  expect(view.getByText('Your Basket')).toBeOnTheScreen();
});
