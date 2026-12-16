/**
 * The Infinity-Z slider as a customer sees it — the three states, and the promises
 * that must survive a disabled control.
 *
 * The geometry and the snap rule are covered by `__tests__/checkout-slider.test.ts`
 * (numbers in, numbers out). What a unit test cannot see is *what the control says*
 * while it says it: that the idle capsule names the amount, that the paid capsule
 * stops asking for a swipe, and that a blocked capsule is still announced as a
 * button to a screen reader rather than becoming an unlabelled `View`.
 *
 * Two modules are mocked, narrowly and only in this file:
 *
 *   - `react-native-gesture-handler` — the detector needs a native view to attach
 *     to, and the pan itself is not what this file asserts.
 *   - `react-native-reanimated` — the package's own `react-native-reanimated/mock`
 *     re-imports the real module, which pulls `react-native-worklets`' native
 *     binding and throws `loadUnpackersWithCode` before one assertion runs here.
 *
 * Everything below the detector — the thumb, the trail, the prompt, the confirmed
 * row — is the real component.
 */
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { InfinitySplitLoopSlider } from '@/features/checkout/components/InfinitySplitLoopSlider';

jest.mock('react-native-reanimated', () => {
  /* `jest.requireActual`, not `require`: the factory is hoisted above the imports,
     so it can only reach modules through jest's own resolver. */
  const { Text, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View, Text, ScrollView: View, Image: View },
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    /* The animation is not under test; the style factory only has to run once. */
    interpolate: (value: number) => value,
    interpolateColor: (value: number) => `rgba(0,0,0,${String(value)})`,
    runOnJS: (fn: () => void) => fn,
    useAnimatedStyle: (factory: () => object) => factory(),
    useSharedValue: (initial: unknown) => ({ value: initial }),
    withSpring: (to: unknown) => to,
    withTiming: (to: unknown) => to,
  };
});

/*
 * The pan's handlers are captured, not just stubbed: a drag is the one thing a
 * screenshot cannot show and a customer cannot forgive getting wrong, so the
 * tests below replay one. Every builder returns the chain again (it is a fluent
 * API); function arguments are kept under their builder's name.
 */
const mockPan: Record<string, ((event?: unknown) => void) | undefined> = {};

jest.mock('react-native-gesture-handler', () => {
  const Pan = () => {
    const chain = new Proxy(
      {},
      {
        /* No type annotations in the factory: babel reads them as free variables. */
        get: (_target, key) => (argument) => {
          if (typeof argument === 'function') {
            mockPan[String(key)] = argument;
          }
          return chain;
        },
      },
    );
    return chain;
  };
  return {
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    Gesture: { Pan },
  };
});

const onComplete = jest.fn();

const baseProps = {
  amountLabel: '₹420',
  promptLabel: 'Complete ∞',
  promptSuffix: 'to Pay',
  confirmedLabel: 'Order Confirmed',
  accessibilityLabel: 'Complete swipe to pay',
  onComplete,
};

const renderSlider = (overrides: Record<string, unknown> = {}) =>
  render(<InfinitySplitLoopSlider {...baseProps} {...overrides} />);

const LABEL = 'Complete swipe to pay';

beforeEach(() => {
  onComplete.mockClear();
});

test('the idle capsule asks for the swipe and names the amount', async () => {
  const view = await renderSlider();
  // The glyph is its own styled node, so the sentence is assembled from three
  // parts — the assertion is on the sentence a customer reads, not the split.
  expect(view.getByText('Complete ∞ to Pay ₹420')).toBeOnTheScreen();
  expect(view.queryByText(/Order Confirmed/)).toBeNull();
});

test('a paid capsule stops asking and confirms the order instead', async () => {
  const view = await renderSlider({ paid: true });
  expect(view.getByText('Order Confirmed • ₹420')).toBeOnTheScreen();
  expect(view.queryByText(/to Pay/)).toBeNull();
});

test('the confirmed row is announced, not just painted', async () => {
  const view = await renderSlider({ paid: true });
  // Android reads a polite live region aloud when its content changes; without it
  // the order is confirmed silently for a TalkBack user who is still on the control.
  expect(view.getByTestId('checkout-slider-confirmed').props.accessibilityLiveRegion).toBe(
    'polite',
  );
});

test('nothing announces before the order exists', async () => {
  const view = await renderSlider();
  expect(view.queryByTestId('checkout-slider-confirmed')).toBeNull();
});

test('while the payment is in flight the prompt is a spinner, not a second invitation', async () => {
  const view = await renderSlider({ isLoading: true });
  expect(view.queryByText(/to Pay/)).toBeNull();
  expect(view.queryByText(/Order Confirmed/)).toBeNull();
});

test('the capsule is announced as a button that is neither disabled nor busy', async () => {
  const view = await renderSlider();
  const control = view.getByLabelText(LABEL);
  expect(control).toBeEnabled();
  expect(control).not.toBeBusy();
});

test('a busy capsule says it is busy, so a screen reader does not invite a second pay', async () => {
  const view = await renderSlider({ isLoading: true });
  // Busy is not the same as disabled: the control is working, not refusing.
  expect(view.getByLabelText(LABEL)).toBeBusy();
});

test('a blocked capsule is disabled and does not pay from the accessibility action', async () => {
  const view = await renderSlider({ disabled: true });
  const control = view.getByLabelText(LABEL);
  expect(control).toBeDisabled();

  await fireEvent(control, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  expect(onComplete).not.toHaveBeenCalled();
});

test('an enabled capsule pays from the screen reader alone', async () => {
  const view = await renderSlider();
  const control = view.getByLabelText(LABEL);

  await fireEvent(control, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  expect(onComplete).toHaveBeenCalledTimes(1);
});

test('an unknown accessibility action does nothing', async () => {
  const view = await renderSlider();
  const control = view.getByLabelText(LABEL);

  await fireEvent(control, 'accessibilityAction', { nativeEvent: { actionName: 'magicTap' } });
  expect(onComplete).not.toHaveBeenCalled();
});

/* ─────────────────────────── the drag itself ─────────────────────────── */

/** Lay the capsule out on a 393 dp screen less the checkout's 20 dp gutters. */
const layout = async (view: Awaited<ReturnType<typeof renderSlider>>) => {
  await fireEvent(view.getByLabelText(LABEL), 'layout', {
    nativeEvent: { layout: { width: 353, height: 62, x: 0, y: 0 } },
  });
};

/*
 * The handlers run on the UI thread in the app and on this one in the test, so the
 * replay happens inside `act` — the pan's release calls `setState` through
 * `runOnJS`, which React would otherwise report as an unwrapped update.
 */
const drag = async (view: Awaited<ReturnType<typeof renderSlider>>, distance = 0) => {
  await layout(view);
  await act(async () => {
    mockPan.onStart?.();
    mockPan.onUpdate?.({ translationX: distance });
    mockPan.onEnd?.({ translationX: distance });
  });
};

test('a drag past 88 % pays, exactly once', async () => {
  const view = await renderSlider();
  // Travel is 353 − 50 − 12 = 291; 0.88 of it is 256.08, so 300 dp is over the line.
  await drag(view, 300);
  expect(onComplete).toHaveBeenCalledTimes(1);
});

test('a drag that falls short springs back and pays nothing', async () => {
  const view = await renderSlider();
  await drag(view, 120);
  expect(onComplete).not.toHaveBeenCalled();
});

test('a vertical scroll that starts on the capsule never pays', async () => {
  const view = await renderSlider();
  // A page scroll leaves the thumb where it was: translationX stays at zero.
  await drag(view, 0);
  expect(onComplete).not.toHaveBeenCalled();
});

test('a declined payment returns the thumb instead of leaving it paid', async () => {
  const view = await renderSlider();
  await drag(view, 300);
  expect(onComplete).toHaveBeenCalledTimes(1);

  /*
   * The screen now says "in flight", then stops saying it without `paid` having
   * become true: a refusal. The capsule must go back to asking, or the customer is
   * left holding a slider that looks paid on an order that does not exist.
   */
  await view.rerender(<InfinitySplitLoopSlider {...baseProps} isLoading />);
  await view.rerender(<InfinitySplitLoopSlider {...baseProps} />);
  expect(view.getByLabelText(LABEL)).toBeEnabled();
  expect(view.queryByTestId('checkout-slider-confirmed')).toBeNull();
  expect(onComplete).toHaveBeenCalledTimes(1);
});

test('a paid capsule never pays twice', async () => {
  const view = await renderSlider({ paid: true });
  const control = view.getByLabelText(LABEL);

  await fireEvent(control, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  expect(onComplete).not.toHaveBeenCalled();
});
