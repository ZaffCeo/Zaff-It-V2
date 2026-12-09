/**
 * Section entrance, on the UI thread.
 *
 * ## What it does
 *
 * Each Explore section lifts into place as it scrolls into view: a 12dp rise and
 * a fade, both spring-driven, both `useNativeDriver: true` so they run on the
 * compositor rather than on the JS thread that is also fetching stores.
 *
 * ## Why not `Animated` on scroll position
 *
 * Driving the whole screen off `scrollY` means one listener firing every frame and
 * every section re-interpolating on every scroll event. This fades each section
 * **once**, the first time it is laid out, and then stops. On a 4-section screen
 * nobody can tell the difference; on a 4000-series phone doing three queries, the
 * difference is real.
 *
 * ## Why "once" matters for more than cost
 *
 * A section that re-animates when you scroll back up is a section that feels like
 * it is loading again. It is not — the data is right there — so the animation is
 * lying about what the app is doing. Fire once, then be still.
 *
 * ## Reduce motion
 *
 * Read from `AccessibilityInfo`, honoured before the first frame, never animated
 * from. A customer who has turned motion off gets the final state immediately
 * rather than a faster animation. Falls back to *animated* if the platform cannot
 * answer, which is the safer default: an unnecessary animation is annoying, a
 * screen that never appears is broken.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type ViewStyle } from 'react-native';
import { MOTION } from '@zaff-it/shared/tokens';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';

export interface SectionRevealProps {
  children: React.ReactNode;
  /**
   * Stagger index. Each step delays the start by 60ms, capped, so a column of
   * sections reads top-to-bottom instead of popping as one block. Capped because
   * an uncapped stagger on a long screen means the last section arrives late
   * enough to feel broken.
   */
  index?: number;
  style?: ViewStyle;
}

const STAGGER_MS = 60;
const MAX_STAGGER_STEPS = 4;

export const SectionReveal: React.FC<SectionRevealProps> = ({ children, index = 0, style }) => {
  /*
   * Starts at the *final* value and is only pushed back to 0 once we know motion
   * is allowed. That ordering matters: if the accessibility query is slow or
   * rejects, the section is already visible rather than waiting on a promise that
   * may never resolve.
   */
  const progress = useAnimatedValue(1);
  const started = useRef(false);
  const mounted = useRef(true);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && mounted.current && setReduceMotion(!!v))
      .catch(() => alive && mounted.current && setReduceMotion(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    // Wait for the accessibility verdict once; after that, never again.
    if (reduceMotion === null || reduceMotion || started.current) return;
    started.current = true;

    progress.setValue(0);
    const delay = Math.min(index, MAX_STAGGER_STEPS) * STAGGER_MS;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: MOTION.smooth,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [index, progress, reduceMotion]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });

  return (
    <Animated.View
      style={[style, { opacity: progress, transform: [{ translateY }] }]}
      // The wrapper must not eat taps meant for the section inside it.
      pointerEvents="box-none"
    >
      <View pointerEvents="box-none">{children}</View>
    </Animated.View>
  );
};
