/**
 * The product details card, which the founder's design made two states of one card.
 *
 * Closed: the title and a two-line teaser of the description. Open: the same title
 * over a label/value table and the green promise line. The promise is the part worth
 * a test — it is the only claim on the card, and it must not appear before the
 * customer has asked to see the details, nor disappear when they have.
 */
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { PdpDetailsCard } from '@/features/catalog/pdp/PdpDetailsCard';

const rows = [
  { label: 'Brand', value: 'Zaff Fresh' },
  { label: 'Pack size', value: '500 g' },
];

const props = {
  title: 'Product Details',
  description: 'Fresh, naturally ripened guavas.',
  rows,
  promise: 'Quality Assured • Easy Returns',
  toggleLabel: 'Product details',
};

test('closed shows the teaser and no table', async () => {
  const view = await render(<PdpDetailsCard {...props} open={false} onToggle={() => {}} />);
  expect(view.getByText('Product Details')).toBeOnTheScreen();
  expect(view.getByText('Fresh, naturally ripened guavas.')).toBeOnTheScreen();
  expect(view.queryByText('Zaff Fresh')).toBeNull();
  expect(view.queryByText('Quality Assured • Easy Returns')).toBeNull();
});

test('open shows every row we hold, and the promise once', async () => {
  const view = await render(<PdpDetailsCard {...props} open onToggle={() => {}} />);
  for (const row of rows) {
    expect(view.getByText(row.label)).toBeOnTheScreen();
    expect(view.getByText(row.value)).toBeOnTheScreen();
  }
  expect(view.getByText('Quality Assured • Easy Returns')).toBeOnTheScreen();
});

test('the whole header is the toggle, and it says whether it is open', async () => {
  const onToggle = jest.fn();
  const view = await render(<PdpDetailsCard {...props} open={false} onToggle={onToggle} />);
  const head = view.getByLabelText('Product details');
  expect(head).toBeCollapsed();
  await fireEvent.press(head);
  expect(onToggle).toHaveBeenCalledTimes(1);
});
