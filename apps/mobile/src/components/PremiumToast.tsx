/**
 * PremiumToast (W31 audit): single central toast — cream pill, gold border,
 * charcoal ink, slide+fade in from bottom, 2.4s auto-dismiss (loop=false,
 * reduced-motion = simple fade). Replaces per-screen ad-hoc toast blocks.
 */
import React, { useEffect } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, ELEVATION, RADII } from '@zaff-it/shared/tokens';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';

export const PremiumToast: React.FC<{ message: string | null }> = ({ message }) => {
  const reduced = usePrefersReducedMotion();
  const slide = useAnimatedValue(0);

  useEffect(() => {
    if (!message) {
      slide.setValue(0);
      return;
    }
    if (reduced) {
      slide.setValue(1);
      return;
    }
    Animated.spring(slide, {
      toValue: 1,
      friction: 6,
      tension: 220,
      useNativeDriver: true,
    }).start();
  }, [message, reduced, slide]);

  if (!message) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityLabel={message}
      style={[
        styles.toast,
        {
          opacity: slide,
          transform: [
            {
              translateY: slide.interpolate({
                inputRange: [0, 1],
                outputRange: [24, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 96,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    paddingVertical: 12,
    paddingHorizontal: 18,
    ...ELEVATION.md,
  },
  text: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 18,
  },
});
