/**
 * Home motion primitives (W32 split — extracted verbatim from
 * CustomerHomeScreen; zero behavior change). Reduced-motion is respected at
 * the call-site micro-effect layer (W30).
 */
import React, { useEffect } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { MOTION, PRESS, SPRING } from '@zaff-it/shared/tokens';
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
 * LiftPress — a card that rises in once on mount and springs under the thumb.
 *
 * Product tiles are white cards on a cream page. Two small motions make them
 * read as objects rather than cut-outs: an entrance fade with a 10dp rise the
 * first time the card mounts, and a 0.97 scale while it is pressed. Both run on
 * the native driver and both are skipped when reduce-motion is on.
 *
 * The layout box (flex / margin) goes on the outer Animated.View. The card's own
 * look — background, border, shadow, padding — goes on the Pressable through
 * `contentStyle`, so nested buttons (heart, +, stepper) stay tappable.
 */
export const LiftPress = function LiftPress({
  onPress,
  style,
  contentStyle,
  pressedContentStyle,
  accessibilityLabel,
  tilt = false,
  gloss = false,
  depth = false,
  depthEdge,
  children,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  pressedContentStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  /** Cards only: fold in on mount and press with a 3D perspective tilt. */
  tilt?: boolean;
  /** Cards only: a lit top rim so the face reads as a glossy plane. */
  gloss?: boolean;
  /** Cards only: an extruded bottom edge under the card (3D thickness). */
  depth?: boolean;
  /** Corner radius of the depth edge; match the card's radius. */
  depthEdge?: number;
  children: React.ReactNode;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const enter = useAnimatedValue(reducedMotion ? 1 : 0);
  const scale = useAnimatedValue(1);
  const press = useAnimatedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      enter.setValue(1);
      return;
    }
    const anim = Animated.timing(enter, {
      toValue: 1,
      duration: MOTION.smooth,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [enter, reducedMotion]);

  const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  const enterTilt = enter.interpolate({
    inputRange: [0, 1],
    outputRange: [tilt ? '10deg' : '0deg', '0deg'],
  });
  const pressTilt = press.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', tilt ? '4deg' : '0deg'],
  });

  /* Perspective must come before the rotations, or the flip reads as a flat squash. */
  const transform = [
    { perspective: 900 },
    { rotateX: enterTilt },
    { rotateX: pressTilt },
    { translateY },
    { scale },
  ];

  return (
    <Animated.View style={[style, { opacity: enter, transform }]}>
      {depth ? (
        <View
          pointerEvents="none"
          style={[styles.depthEdge, depthEdge ? { borderRadius: depthEdge } : null]}
        />
      ) : null}
      <Pressable
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}
        onPressIn={() => {
          if (reducedMotion) return;
          Animated.parallel([
            Animated.spring(scale, {
              toValue: 0.975,
              ...SPRING.press,
              useNativeDriver: true,
            }),
            Animated.spring(press, {
              toValue: 1,
              ...SPRING.press,
              useNativeDriver: true,
            }),
          ]).start();
        }}
        onPressOut={() => {
          if (reducedMotion) return;
          Animated.parallel([
            Animated.spring(scale, {
              toValue: 1,
              ...SPRING.press,
              useNativeDriver: true,
            }),
            Animated.spring(press, {
              toValue: 0,
              ...SPRING.press,
              useNativeDriver: true,
            }),
          ]).start();
        }}
        style={({ pressed }) => [contentStyle, pressed && pressedContentStyle]}
      >
        {children}
        {gloss ? <View pointerEvents="none" style={styles.gloss} /> : null}
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  depthEdge: {
    position: 'absolute',
    left: 3,
    right: 3,
    top: 6,
    bottom: -3,
    borderRadius: 24,
    backgroundColor: 'rgba(150, 108, 32, 0.22)',
  },
  gloss: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: 1.5,
    borderRadius: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
  },
});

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
