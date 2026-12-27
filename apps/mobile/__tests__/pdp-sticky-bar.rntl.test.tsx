/**
 * The product page's bottom bar, in the two states that carry the money action.
 *
 * The visible verb flips from "Add to Basket" to "View Basket" the moment the
 * line is in the basket. The spoken label did not: `addA11y` was passed for both
 * states, so a VoiceOver user heard "Add to Basket Amul Cow Ghee" on a button
 * that navigates to the basket. These tests read the accessibility tree the way
 * a screen reader does, which is the only place that bug is visible.
 */
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { PdpStickyBar } from '@/features/catalog/pdp/PdpStickyBar';

const props = {
  qty: 1,
  priceLabel: '₹215',
  outOfStock: false,
  alerted: false,
  addLabel: 'Add to Basket',
  viewBasketLabel: 'View Basket',
  addA11y: 'Add to Basket Cow Ghee',
  viewBasketA11y: 'View basket Cow Ghee',
  notifyLabel: 'Notify me',
  alertOnLabel: 'Alert on',
  decA11y: 'Decrease quantity',
  incA11y: 'Increase quantity',
  onAdd: jest.fn(),
  onViewBasket: jest.fn(),
  onIncrement: jest.fn(),
  onDecrement: jest.fn(),
  onToggleAlert: jest.fn(),
};

test('a fresh product offers the add action, in words and in the label', async () => {
  const onAdd = jest.fn();
  const view = await render(<PdpStickyBar {...props} inCartQty={0} onAdd={onAdd} />);
  expect(view.getByText('Add to Basket • ₹215')).toBeOnTheScreen();
  const cta = view.getByLabelText('Add to Basket Cow Ghee');
  fireEvent.press(cta);
  expect(onAdd).toHaveBeenCalledTimes(1);
});

test('once the line is in the basket the label follows the verb', async () => {
  const onViewBasket = jest.fn();
  const view = await render(<PdpStickyBar {...props} inCartQty={2} onViewBasket={onViewBasket} />);
  expect(view.getByText('View Basket • ₹215')).toBeOnTheScreen();
  expect(view.queryByLabelText('Add to Basket Cow Ghee')).toBeNull();
  const cta = view.getByLabelText('View basket Cow Ghee');
  fireEvent.press(cta);
  expect(onViewBasket).toHaveBeenCalledTimes(1);
});

test('out of stock replaces the stepper and the CTA with one alert control', async () => {
  const view = await render(<PdpStickyBar {...props} inCartQty={0} outOfStock />);
  expect(view.getByLabelText('Notify me')).toBeOnTheScreen();
  expect(view.queryByText('Add to Basket • ₹215')).toBeNull();
});
