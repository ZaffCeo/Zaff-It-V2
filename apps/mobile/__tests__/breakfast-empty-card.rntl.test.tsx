/**
 * The empty breakfast shelf must be a card, not a gap.
 *
 * The rail used to unmount itself when it had no items, which is the same broken
 * promise its own comment warns about: a customer sees a hole where milk used to be
 * and cannot tell whether the shop is out, the app failed, or the row moved.
 *
 * These tests are about the three things that make the card worth rendering —
 * it names the row, it explains the state, and it offers a way out that goes
 * somewhere.
 */
import { fireEvent, render } from '@testing-library/react-native';

import { BreakfastEmptyCard } from '@/features/home/components/BreakfastEmptyCard';

const COPY = {
  title: 'Breakfast & Dairy',
  body: 'Nothing on this shelf yet. Ask for what you need and we will try to get it.',
  cta: 'Request it',
};

describe('BreakfastEmptyCard', () => {
  it('keeps the row name, so the row has not silently moved', async () => {
    const { getByText } = await render(<BreakfastEmptyCard {...COPY} onPressCta={() => {}} />);
    expect(getByText('Breakfast & Dairy')).toBeTruthy();
  });

  it('says why the shelf is empty instead of leaving a blank space', async () => {
    const { getByText } = await render(<BreakfastEmptyCard {...COPY} onPressCta={() => {}} />);
    expect(getByText(COPY.body)).toBeTruthy();
  });

  it('offers the one action that helps, and it is a real button', async () => {
    const onPressCta = jest.fn();
    const { getByRole, getByText } = await render(
      <BreakfastEmptyCard {...COPY} onPressCta={onPressCta} />,
    );

    const button = getByRole('button', { name: 'Request it' });
    expect(getByText('Request it')).toBeTruthy();

    fireEvent.press(button);
    expect(onPressCta).toHaveBeenCalledTimes(1);
  });

  it('is styled as a normal state, not an error', async () => {
    /*
     * No error role and no danger colour: an empty catalogue is a normal state
     * while the intake queue fills it (see migration 098). Announcing it as a
     * failure would teach the customer that the app is broken.
     */
    const { queryByRole, queryByText } = await render(
      <BreakfastEmptyCard {...COPY} onPressCta={() => {}} />,
    );
    expect(queryByRole('alert')).toBeNull();
    expect(queryByText(/error|failed|problem/i)).toBeNull();
  });
});
