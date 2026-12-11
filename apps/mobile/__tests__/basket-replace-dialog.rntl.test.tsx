/**
 * One basket, one shop: the dialog that stops a cross-shop add.
 *
 * The markup used to exist twice (search + store screen), by copy-and-paste, and
 * only one of the two copies had labelled its scrim. These tests exist because
 * the thing that made it wrong was *duplication*, so the fix is only worth
 * anything if both call sites get the same behaviour — and there is now exactly
 * one place that behaviour can live.
 */
import { fireEvent, render } from '@testing-library/react-native';

import { BasketReplaceDialog } from '@/features/cart/components/BasketReplaceDialog';

const COLORS = {
  scrim: '#00000088',
  card: '#FFFFFF',
  border: '#EEE',
  title: '#111',
  body: '#444',
  cancelText: '#111',
  confirmText: '#111',
};

const base = {
  visible: true,
  title: 'Items from another store',
  body: 'Your cart has items from Shop A. Replace them with items from this store (Shop B)?',
  cancelLabel: 'Cancel',
  confirmLabel: 'Replace',
  a11yDismiss: 'Dismiss basket dialog',
  a11yDialog: 'Basket dialog',
  colors: COLORS,
};

describe('BasketReplaceDialog', () => {
  it('names both shops, so the customer knows what is being replaced by what', async () => {
    const { getByText } = await render(
      <BasketReplaceDialog {...base} onCancel={() => {}} onConfirm={() => {}} />,
    );
    expect(getByText('Items from another store')).toBeTruthy();
    expect(getByText(/from Shop A/)).toBeTruthy();
    expect(getByText(/Shop B/)).toBeTruthy();
  });

  it('offers exactly two buttons — the scrim and the card are not controls', async () => {
    const { queryAllByRole, getByRole } = await render(
      <BasketReplaceDialog {...base} onCancel={() => {}} onConfirm={() => {}} />,
    );
    // If the scrim or the card announced themselves as buttons, a screen-reader
    // user would hear four actions for a two-action decision.
    expect(queryAllByRole('button')).toHaveLength(2);
    expect(getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(getByRole('button', { name: 'Replace' })).toBeTruthy();
  });

  it('keeps the spoken labels specific even though the visible words are short', async () => {
    const { getByRole } = await render(
      <BasketReplaceDialog
        {...base}
        cancelA11y="Cancel replace"
        confirmA11y="Replace cart with this store's items"
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );
    // "Cancel" alone is the same word as the account-deletion dialog's cancel.
    expect(getByRole('button', { name: 'Cancel replace' })).toBeTruthy();
  });

  it('only replaces when Replace is pressed, and both paths dismiss', async () => {
    const onCancel = jest.fn();
    const onConfirm = jest.fn();
    const { getByText } = await render(
      <BasketReplaceDialog {...base} onCancel={onCancel} onConfirm={onConfirm} />,
    );

    fireEvent.press(getByText('Replace'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.press(getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while hidden — no stray scrim over the screen', async () => {
    const { queryByText } = await render(
      <BasketReplaceDialog {...base} visible={false} onCancel={() => {}} onConfirm={() => {}} />,
    );
    expect(queryByText('Items from another store')).toBeNull();
  });
});
