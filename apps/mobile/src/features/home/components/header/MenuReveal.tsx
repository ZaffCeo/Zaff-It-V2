/**
 * The 140ms a dropdown needs to be a dropdown.
 *
 * ## Why this exists
 *
 * Both header menus used to appear in one frame: tap, and a card that was not there
 * is there. On a phone that reads as a repaint rather than as an answer to the tap —
 * the eye has nothing to follow from the control to the card it opened, so the
 * connection between "I tapped the address" and "a list of addresses appeared" has
 * to be inferred. Everything else in this app moves (the dock, the wordmark, the
 * mascot), which made the header the only part of the screen that felt like a
 * web page.
 *
 * The motion is small on purpose: 6dp of travel, 2% of scale, 140ms. A menu that
 * slides further than its anchor reads as a sheet; a menu that fades without travel
 * reads as a glitch. It starts from *under the bar* (negative translate is applied
 * to the anchor, so the card grows away from the control) and never overshoots —
 * springs are for things you throw, not for things you read.
 *
 * ## Reduced motion
 *
 * `usePrefersReducedMotion` is the app's single answer to the OS setting. When it is
 * on, the card is mounted at its final state with no animation at all: the menu is
 * still usable, it simply does not move. That is the whole point of the hook — the
 * preference is about the movement, not about the feature.
 */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, type ViewStyle } from 'react-native';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';

/** 140ms: long enough to see, short enough not to wait for. */
const DURATION = 140;

export interface MenuRevealProps {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
}

export function MenuReveal({ children, style }: MenuRevealProps): React.ReactElement {
  const reduced = usePrefersReducedMotion();
  /*
   * `useState` with a lazy initialiser, not `useRef(...).current`: the value has to
   * exist for the first render (it is the thing being animated), and reading a ref
   * during render is exactly what React's compiler rules forbid. A lazy state
   * initialiser gives one `Animated.Value` per mount without touching a ref.
   *
   * It starts at 1 when the OS asks for reduced motion, because the effect below will
   * never run the animation in that case — a card that begins at opacity 0 and is
   * never animated is an invisible menu, not a still one.
   */
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: DURATION,
      easing: Easing.out(Easing.cubic),
      /* `useNativeDriver` is false for `height`-free transforms on web, where the
         native driver is a no-op that logs; on native it keeps the animation off the
         JS thread. */
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [-6, 0],
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.985, 1],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export default MenuReveal;
