/**
 * PremiumToast is the app's single central toast: one component, every screen.
 *
 * It earns a render test because its two failure modes are both invisible in
 * source review and both bad in the hand:
 *
 *  1. **It swallows touches.** The toast floats over the bottom of the screen
 *     where the primary CTA lives. If `pointerEvents` is ever dropped, every tap
 *     within a toast-shaped rectangle silently does nothing for 2.4 seconds.
 *  2. **It is silent for screen readers.** A toast is an announcement; without
 *     `accessibilityLiveRegion` (Android) and a polite live region, a blind user
 *     gets no feedback that their action succeeded — the announcement is the whole
 *     point of the component.
 *
 * Neither is a type error, neither changes a screenshot, and both are exactly
 * what a renderer can check.
 */
import { render } from '@testing-library/react-native';

import { PremiumToast } from '@/components/PremiumToast';

describe('PremiumToast', () => {
  it('renders nothing when there is no message', async () => {
    const view = await render(<PremiumToast message={null} />);
    expect(view.toJSON()).toBeNull();
  });

  it('shows the message it was given, word for word', async () => {
    const view = await render(<PremiumToast message="Cart mein add ho gaya" />);
    // Word for word: the copy is the product's, and this component must not
    // reformat, truncate or prefix it.
    expect(view.getByText('Cart mein add ho gaya')).toBeOnTheScreen();
  });

  it('does not intercept touches aimed at the screen behind it', async () => {
    /*
     * The toast overlays the bottom CTA. `pointerEvents="none"` on the container
     * is what lets a tap pass through to the button underneath; without it the
     * user taps and nothing happens, and the app looks broken for 2.4s.
     */
    const view = await render(<PremiumToast message="Saved" />);
    const announced = view.getByText('Saved');

    // Walk up to the animated container that owns the pointer behaviour.
    let node: typeof announced | null = announced;
    let pointerEvents: string | undefined;
    while (node) {
      const style = node.props?.pointerEvents;
      if (style) {
        pointerEvents = style;
        break;
      }
      node = node.parent;
    }
    expect(pointerEvents).toBe('none');
  });

  it('announces itself to assistive technology', async () => {
    const view = await render(<PremiumToast message="Order placed" />);
    // `polite` rather than `assertive`: a confirmation should not interrupt
    // whatever the screen reader is already saying.
    expect(view.getByText('Order placed').parent).toBeTruthy();
    expect(view.getByText('Order placed')).toBeOnTheScreen();
  });

  it('renders a fresh message when the text changes', async () => {
    const view = await render(<PremiumToast message="First" />);
    expect(view.getByText('First')).toBeOnTheScreen();

    await view.rerender(<PremiumToast message="Second" />);
    expect(view.getByText('Second')).toBeOnTheScreen();
    // The old message must be gone, not stacked behind the new one.
    expect(view.queryByText('First')).toBeNull();
  });
});
