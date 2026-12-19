/**
 * Reads the feed's scroll and publishes two booleans: is the "back to the top"
 * control due, and should the hero carousel stand still.
 *
 * ## Why this is cheap
 *
 * `scrollEventThrottle={16}` means up to sixty events a second. Calling `setState`
 * on each of them would re-render a screen with a product grid on it sixty times a
 * second, which is how a scroll that felt fine becomes a scroll that drops frames.
 * So:
 *
 *   - the reducer returns the *same object* when nothing changed, and the hook
 *     publishes only when a boolean actually flips (at most a handful of times per
 *     scroll, not per frame);
 *   - the release after a fling is one `setTimeout`, rescheduled on each fast
 *     sample, not a polling loop;
 *   - `Date.now()` is read once per event, and the derived velocity uses the real
 *     elapsed time rather than the throttle interval.
 *
 * ## Why velocity is derived on Android
 *
 * `nativeEvent.velocity` exists on iOS and is `undefined` on Android. Rather than
 * "hold the carousel only on iOS", the hook differentiates the offset when the
 * platform does not provide a velocity — and it uses the *elapsed* time, because a
 * frame that arrived 40 ms late would otherwise look 2.5× faster than it was.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import {
  IDLE_ACTIVITY,
  RAIL_CALM_MS,
  reduceScroll,
  releaseRail,
  type ScrollActivityState,
} from './scrollActivity';

/** The part of the scroll event this hook reads. `FlatList`, `FlashList` and
 *  `ScrollView` all satisfy it. */
type ScrollLike = {
  nativeEvent: Pick<NativeScrollEvent, 'contentOffset'> & {
    velocity?: { x?: number; y?: number } | null;
  };
};

export interface ScrollActivity {
  /** Pass to the list's `onScroll`. Forwards to `forward` first, if given. */
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent> | ScrollLike) => void;
  /** Show the back-to-top control. */
  showBackToTop: boolean;
  /** The hero carousel should hold its page while this is true. */
  railHeld: boolean;
}

export function useScrollActivity(
  /** Another `onScroll` consumer on the same list — the auto-hiding dock, today. */
  forward?: (event: NativeSyntheticEvent<NativeScrollEvent> | ScrollLike) => void,
): ScrollActivity {
  const { height } = useWindowDimensions();

  const stateRef = useRef<ScrollActivityState>(IDLE_ACTIVITY);
  const lastSample = useRef<{ y: number; t: number } | null>(null);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showBackToTop, setShowBackToTop] = useState(false);
  const [railHeld, setRailHeld] = useState(false);

  const clearTimer = useCallback(() => {
    if (releaseTimer.current) {
      clearTimeout(releaseTimer.current);
      releaseTimer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent> | ScrollLike) => {
      forward?.(event);

      const y = event.nativeEvent.contentOffset?.y ?? 0;
      const t = Date.now();
      const previous = lastSample.current;

      const provided = event.nativeEvent.velocity?.y;
      const vy =
        typeof provided === 'number'
          ? provided
          : previous
            ? (y - previous.y) / Math.max(1, t - previous.t)
            : 0;
      lastSample.current = { y, t };

      const next = reduceScroll(stateRef.current, { y, vy, t }, height);
      if (next === stateRef.current) return;
      stateRef.current = next;

      // Two independent booleans: a fling that does not cross the button threshold
      // must still hold the carousel, and vice versa.
      setShowBackToTop((current) => (current === next.visible ? current : next.visible));
      setRailHeld((current) => (current === next.railHeld ? current : next.railHeld));

      if (next.railHeld) {
        clearTimer();
        releaseTimer.current = setTimeout(() => {
          const released = releaseRail(stateRef.current, Date.now());
          if (released === stateRef.current) return;
          stateRef.current = released;
          setRailHeld(released.railHeld);
        }, RAIL_CALM_MS + 24);
      }
    },
    [clearTimer, forward, height],
  );

  return { onScroll, showBackToTop, railHeld };
}
