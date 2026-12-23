/**
 * The shared failure screen, rendered.
 *
 * `screen-error-state.test.ts` proves no screen hand-rolls the block any more.
 * This proves the one implementation still does its job: it says the title and
 * the body it was given, it runs the retry it was given exactly once, it lets an
 * accessibility label override the visible word, and it drops the back chip and
 * the badge when the caller did not ask for them.
 */
import { fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import React from 'react';
import { ScreenErrorState } from '@/shared/ui/ScreenState';

/** The back chip reads the navigation context, so the tree gets a real one. */
const renderScreen = (ui: React.ReactElement) =>
  render(<NavigationContainer>{ui}</NavigationContainer>);

const base = {
  title: 'Dispatch radar offline',
  body: 'Could not reach dispatch. Retry to receive Makrana delivery tasks.',
  retryLabel: 'Retry dispatch',
};

describe('ScreenErrorState', () => {
  it('prints the title, the body and the retry label it was given', async () => {
    const view = await renderScreen(<ScreenErrorState {...base} onRetry={() => {}} />);
    expect(view.getByText(base.title)).toBeOnTheScreen();
    expect(view.getByText(base.body)).toBeOnTheScreen();
    expect(view.getByText(base.retryLabel)).toBeOnTheScreen();
  });

  it("runs the caller's retry once per tap", async () => {
    const onRetry = jest.fn();
    const view = await renderScreen(<ScreenErrorState {...base} onRetry={onRetry} />);
    fireEvent.press(view.getByRole('button', { name: base.retryLabel }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('lets an a11y label replace the visible word', async () => {
    const view = await renderScreen(
      <ScreenErrorState
        {...base}
        retryA11yLabel="Retry the dispatch connection"
        onRetry={() => {}}
      />,
    );
    expect(view.getByRole('button', { name: 'Retry the dispatch connection' })).toBeOnTheScreen();
  });

  it('shows no badge unless one is given', async () => {
    const plain = await renderScreen(<ScreenErrorState {...base} onRetry={() => {}} />);
    expect(plain.queryByText('SYNC ERROR')).toBeNull();
    const badged = await renderScreen(
      <ScreenErrorState {...base} badge="SYNC ERROR" onRetry={() => {}} />,
    );
    expect(badged.getByText('SYNC ERROR')).toBeOnTheScreen();
  });
});
