/**
 * Home motion primitives (W32 split — extracted verbatim from
 * CustomerHomeScreen; zero behavior change). Reduced-motion is respected at
 * the call-site micro-effect layer (W30).
 */
import React, { useEffect } from 'react';
import { Animated, Pressable, type ViewInstance } from 'react-native';
import { PRESS, SPRING } from '@zaff-it/shared/tokens';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

/** Pop-in on mount — ADD button / stepper entrance delight. */
export function PopInView({ children }: { children: React.ReactNode }) {
  const reducedMotion = usePrefersReducedMotion();
  const anim = useAnimatedValue(reducedMotion ? 1 : 0.75);
  useEffect(() => {
    if (reducedMotion) {
      anim.setValue(1);
      return;
    }
    Animated.spring(anim, {
      toValue: 1,
      ...SPRING.pop,
      useNativeDriver: true,
    }).start();
  }, [anim, reducedMotion]);
  return (
    <Animated.View style={{ opacity: anim, transform: [{ scale: anim }] }}>
      {children}
    </Animated.View>
  );
}

/**
 * Press bounce — premium button feel (scale 0.9 in, spring back out).
 *
 * `ref` is forwarded to the outer `Animated.View` so callers can measure the
 * control in window space — the fly-to-cart animation needs the button's real
 * position, and a ref on the inner `Pressable` would be buried behind this
 * component's own wrapper.
 */
export const BouncePress = function BouncePress({
  onPress,
  style,
  children,
  accessibilityRole,
  accessibilityLabel,
  hitSlop,
  ref,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityRole?: 'button';
  accessibilityLabel?: string;
  hitSlop?: PressableProps['hitSlop'];
  /*
   * React 19 passes `ref` as an ordinary prop. `forwardRef` still works and is
   * deprecated — it also hides `ref` from the compiler and from the type of
   * anything that spreads props, so the two components in this app that had it
   * were moved over. No codemod: there were two.
   */
  ref?: React.Ref<ViewInstance>;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const scale = useAnimatedValue(1);
  return (
    <Animated.View ref={ref} style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        hitSlop={hitSlop}
        onPressIn={() => {
          if (reducedMotion) return;
          Animated.timing(scale, {
            toValue: PRESS.scale,
            duration: PRESS.durationMs,
            useNativeDriver: true,
          }).start();
        }}
        onPressOut={() => {
          if (reducedMotion) return;
          Animated.spring(scale, {
            toValue: 1,
            ...PRESS.spring,
            useNativeDriver: true,
          }).start();
        }}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
};
