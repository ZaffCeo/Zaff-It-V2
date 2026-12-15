/**
 * How much bottom padding a screen needs so its last row clears the customer dock.
 *
 * This lived inside the dock component (`docks/CustomerDock.tsx`), which meant
 * eight screens imported the whole 674-line bar to get one number. A screen that
 * only needs to know "how tall is the thing at the bottom" should not depend on
 * how that thing is drawn, or on the cart animation layer it renders.
 *
 * The arithmetic is the dock's own, moved not rewritten, so the two cannot
 * disagree: bar height + disc rise + home indicator + a breathing gap.
 */
import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notchGeometry } from './notchGeometry';

/**
 * The customer dock's canonical height, in dp.
 *
 * Exported because `notchGeometry` needs the same number to compute the notch,
 * and two constants that must match are one constant.
 */
export const DOCK_BAR_HEIGHT = 68;

/*
 * The dock's bottom gutter.
 *
 * `max(12, safe area)`, not `max(8, …)`: the bar floats 12dp clear of the screen
 * edge per the approved spec, and only a device with a taller gesture bar asks
 * for more. Anything smaller makes the dock look glued to the edge, which costs
 * it the "floating" read the whole design rests on.
 */
export const DOCK_BOTTOM_GUTTER = 12;

/**
 * The pill dock's own numbers (see `CustomerDock`'s `PILL_HEIGHT`).
 *
 * They are duplicated here on purpose: a screen asks "how tall is the thing at
 * the bottom", and the answer must not depend on which silhouette is drawn
 * today. The paddle's raised button reaches 20dp higher than the saddle's disc,
 * so `useBottomBarHeight` takes the **maximum** of the two — content that pads
 * for the taller chrome is safe under either, and a screen that guessed the
 * shorter one would hide its last row behind the ZAFF button.
 */
export const PILL_DOCK_HEIGHT = 64;
export const PILL_DISC_RISE = 42;

export function useBottomBarHeight(): number {
  const insets = useSafeAreaInsets();
  const geo = useMemo(() => notchGeometry(1, DOCK_BAR_HEIGHT), []);
  const gutter = Math.max(insets.bottom, DOCK_BOTTOM_GUTTER);
  const saddle = geo.discRise + DOCK_BAR_HEIGHT + gutter + 16;
  const pill = PILL_DISC_RISE + PILL_DOCK_HEIGHT + gutter + 16;
  return Math.max(saddle, pill);
}
