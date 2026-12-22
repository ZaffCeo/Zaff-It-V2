/**
 * "You're about 1.2 km from this address" — and nothing else.
 *
 * The nudge is worth having only if it is quiet. A bar that appears on every
 * checkout, or one that appears when we do not actually know the distance, trains
 * the customer to ignore the one time it is right. So these tests are mostly about
 * **not** rendering:
 *
 *   * nothing at 250 m — they are at the shop,
 *   * nothing when the distance is unknown (no permission, no pin, GPS timeout);
 *   * one line and two ways out past 300 m;
 *   * a different sentence past 5 km, because at that distance it is a different place.
 */
import { fireEvent, render } from '@testing-library/react-native';

import { AddressDriftBar, CheckoutAddressNudge } from '@/screens/customer/cart/AddressDriftBar';

/* The real dictionary: if a key is missing or renamed, this fails here rather than
 * on a customer's checkout screen. */
import { en } from '@/i18n/locales/en';

const noop = () => {};

const renderAt = (metres: number | null) =>
  render(<AddressDriftBar metres={metres} t={en} onChange={noop} onCorrect={noop} />);

describe('AddressDriftBar', () => {
  it('says nothing at 250 m — they are already there', async () => {
    const { toJSON } = await renderAt(250);
    expect(toJSON()).toBeNull();
  });

  it('says nothing when the distance is unknown', async () => {
    expect((await renderAt(null)).toJSON()).toBeNull();
    expect((await renderAt(Number.NaN)).toJSON()).toBeNull();
  });

  it('states the distance, rounded to 100 m, past 300 m', async () => {
    const { getByText, toJSON } = await renderAt(1_240);
    expect(getByText("You're about 1.2 km from this address")).toBeTruthy();

    /*
     * Announced politely and labelled once. `alert` would interrupt a screen reader
     * mid-sentence, which makes a nudge sound like a failure — the one thing this
     * screen must not do while the customer is trying to pay.
     */
    const root = toJSON() as { props: Record<string, unknown> };
    expect(root.props.accessibilityLabel).toBe("You're about 1.2 km from this address");
    expect(root.props.accessibilityLiveRegion).toBe('polite');
    expect(root.props.accessibilityRole).toBeUndefined();
  });

  it('drops the number past 5 km and says it looks like another place', async () => {
    const { getByText, queryByText } = await renderAt(5_400);
    expect(getByText('This looks like a different place')).toBeTruthy();
    expect(queryByText(/km from this address/)).toBeNull();
  });

  it('offers exactly the two ways out, and neither is a trap', async () => {
    const onChange = jest.fn();
    const onCorrect = jest.fn();
    const { getByRole } = await render(
      <AddressDriftBar metres={1_200} t={en} onChange={onChange} onCorrect={onCorrect} />,
    );

    fireEvent.press(getByRole('button', { name: en.checkoutDriftChange }));
    expect(onChange).toHaveBeenCalledTimes(1);
    /* Saying "yes, it is right" never opens a picker and never pays — it closes the bar. */
    fireEvent.press(getByRole('button', { name: en.checkoutDriftCorrect }));
    expect(onCorrect).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('CheckoutAddressNudge', () => {
  it('asks nothing and shows nothing without an address', async () => {
    const { toJSON } = await render(
      <CheckoutAddressNudge addressId={null} t={en} onChange={noop} />,
    );
    expect(toJSON()).toBeNull();
  });
});
