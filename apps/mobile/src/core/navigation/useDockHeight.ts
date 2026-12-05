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
export const DOCK_BAR_HEIGHT = 88;

export function useBottomBarHeight(): number {
  const insets = useSafeAreaInsets();
  const geo = useMemo(() => notchGeometry(1, DOCK_BAR_HEIGHT), []);
  return geo.discRise + DOCK_BAR_HEIGHT + Math.max(insets.bottom, 8) + 16;
}
