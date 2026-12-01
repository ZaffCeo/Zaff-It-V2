/**
 * Home motion primitives (W32 split — extracted verbatim from
 * CustomerHomeScreen; zero behavior change). Reduced-motion is respected at
 * the call-site micro-effect layer (W30).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

/** Pop-in on mount — ADD button / stepper entrance delight. */
export function PopInView({ children }: { children: React.ReactNode }) {
  const anim = useRef(new Animated.Value(0.75)).current;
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

/** Press bounce — premium button feel (scale 0.9 in, spring back out). */
export function BouncePress({
  onPress,
  style,
  children,
  accessibilityRole,
  accessibilityLabel,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityRole?: 'button';
  accessibilityLabel?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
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
}

