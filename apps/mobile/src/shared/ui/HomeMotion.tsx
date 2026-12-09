/**
 * Home motion primitives (W32 split — extracted verbatim from
 * CustomerHomeScreen; zero behavior change). Reduced-motion is respected at
 * the call-site micro-effect layer (W30).
 */
import React, { useEffect } from 'react';
import { Animated, Pressable, type ViewInstance } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import type { StyleProp, ViewStyle } from 'react-native';

/** Pop-in on mount — ADD button / stepper entrance delight. */
export function PopInView({ children }: { children: React.ReactNode }) {
  const anim = useAnimatedValue(0.75);
  useEffect(() => {
    Animated.spring(anim, {
      toValue: 1,
      friction: 5,
      useNativeDriver: true,
    }).start();
  }, [anim]);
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
  ref,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityRole?: 'button';
  accessibilityLabel?: string;
  /*
   * React 19 passes `ref` as an ordinary prop. `forwardRef` still works and is
   * deprecated — it also hides `ref` from the compiler and from the type of
   * anything that spreads props, so the two components in this app that had it
   * were moved over. No codemod: there were two.
   */
  ref?: React.Ref<ViewInstance>;
}) {
  const scale = useAnimatedValue(1);
  return (
    <Animated.View ref={ref} style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={() =>
          Animated.timing(scale, {
            toValue: 0.9,
            duration: 80,
            useNativeDriver: true,
          }).start()
        }
        onPressOut={() =>
          Animated.spring(scale, {
            toValue: 1,
            friction: 4,
            useNativeDriver: true,
          }).start()
        }
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
};
