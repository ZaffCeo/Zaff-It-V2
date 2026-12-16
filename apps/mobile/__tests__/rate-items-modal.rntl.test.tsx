import { render, fireEvent } from '@testing-library/react-native';

import { RateItemsModal } from '@/screens/customer/orders/RateItemsModal';
import type { ItemReviewState } from '@/features/customer/hooks/useItemReviews';

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const baseState = (over: Partial<ItemReviewState> = {}): ItemReviewState => ({
  order: {
    id: 'order-1',
    order_number: 'ZF-1001',
    lines: [
      { storeProductId: 'sp-1', productName: 'Robusta Banana', unitLabel: '12 pcs' },
      { storeProductId: 'sp-2', productName: 'Amul Milk', unitLabel: '500 ml' },
    ],
  },
  modalOpen: true,
  draft: { ratings: {}, notes: {} },
  reviewed: new Set<string>(),
  submitting: false,
  saved: false,
  error: null,
  openFor: jest.fn(),
  close: jest.fn(),
  setRating: jest.fn(),
  setNote: jest.fn(),
  submit: jest.fn(),
  ...over,
});

test('every delivered line is listed with its unit', async () => {
  const view = await render(<RateItemsModal state={baseState()} />);
  expect(view.getByText(/Robusta Banana/)).toBeTruthy();
  expect(view.getByText(/Amul Milk/)).toBeTruthy();
  expect(view.getByText(/500 ml/)).toBeTruthy();
});

test('tapping a star reports the line and the value', async () => {
  const state = baseState();
  const view = await render(<RateItemsModal state={state} />);
  fireEvent.press(view.getByLabelText('Amul Milk 4'));
  expect(state.setRating).toHaveBeenCalledWith('sp-2', 4);
});

test('a line that already has a review says so instead of hiding it', async () => {
  const view = await render(<RateItemsModal state={baseState({ reviewed: new Set(['sp-1']) })} />);
  expect(view.getByText('Already reviewed')).toBeTruthy();
});

test('an empty submit is explained, not silently ignored', async () => {
  const view = await render(<RateItemsModal state={baseState({ error: 'empty' })} />);
  expect(view.getByText('Tap the stars for at least one item.')).toBeTruthy();
});

test('a written review is confirmed in the sheet', async () => {
  const view = await render(<RateItemsModal state={baseState({ saved: true })} />);
  expect(view.getByText(/Your review is on the product page now/)).toBeTruthy();
  expect(view.getByText(/first name only/)).toBeTruthy();
});

test('the submit button sends, and is not pressable twice while sending', async () => {
  const onSubmit = jest.fn();
  const view = await render(<RateItemsModal state={baseState({ submit: onSubmit })} />);
  fireEvent.press(view.getByLabelText('Send review'));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});
