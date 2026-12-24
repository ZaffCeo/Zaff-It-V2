/**
 * Order Placed Celebration (W30 founder: green check + confetti burst <=600ms,
 * loop={false}, tap/success-triggered — never a loop). Shown ONLY on real
 * order-creation success (honest data rule). Reduced-motion users get a
 * static check with the same message, no particles.
 */
import React, { useEffect } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';

const CONFETTI_COLORS = [
  BRAND_COLORS.goldenYellow,
  BRAND_COLORS.electricGreen,
  BRAND_COLORS.cream,
  BRAND_COLORS.goldMid,
  '#8FBF9F',
];

type Particle = {
  angleDeg: number;
  distance: number;
  size: number;
  color: string;
  rotate: number;
  delay: number;
};

// Deterministic spread (no Math.random churn between renders)
const PARTICLES: Particle[] = Array.from({ length: 14 }, (_, i) => ({
  angleDeg: (360 / 14) * i + (i % 3) * 8,
  distance: 64 + (i % 4) * 14,
  size: 5 + (i % 3) * 2,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  rotate: (i % 2 === 0 ? 1 : -1) * (160 + i * 10),
  delay: (i % 5) * 24,
}));

export const OrderPlacedCelebration: React.FC<{
  orderNumber?: string | null;
  onDone: () => void;
}> = ({ orderNumber, onDone }) => {
  const tr = getTranslation(useAppStore((s) => s.language));
  const reduced = usePrefersReducedMotion();
  const check = useAnimatedValue(reduced ? 1 : 0.3);
  const scrim = useAnimatedValue(0);
  const burst = useAnimatedValue(0);
  const label = useAnimatedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      const t = setTimeout(onDone, 900);
      return () => clearTimeout(t);
    }
    Animated.timing(scrim, {
      toValue: 1,
      duration: 140,
      useNativeDriver: true,
    }).start();
    Animated.spring(check, {
      toValue: 1,
      friction: 4,
      tension: 210,
      useNativeDriver: true,
    }).start();
    Animated.timing(label, {
      toValue: 1,
      delay: 140,
      duration: 180,
      useNativeDriver: true,
    }).start();
    Animated.timing(burst, {
      toValue: 1,
      duration: 560,
      delay: 90,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
    const t = setTimeout(onDone, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  return (
    <View style={StyleSheet.absoluteFill} accessibilityLabel={tr.celeOrderPlaced}>
      <Animated.View style={[styles.scrim, { opacity: scrim }]} />
      <View style={styles.centerCol} pointerEvents="none">
        <View style={styles.checkWrap}>
          {PARTICLES.map((pt, i) => {
            const rad = (pt.angleDeg * Math.PI) / 180;
            const tx = burst.interpolate({
              inputRange: [0, 1],
              outputRange: [0, Math.cos(rad) * pt.distance],
            });
            const ty = burst.interpolate({
              inputRange: [0, 1],
              outputRange: [0, Math.sin(rad) * pt.distance],
            });
            const rotate = burst.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', `${pt.rotate}deg`],
            });
            return (
              <Animated.View
                key={i}
                style={[
                  styles.particle,
                  {
                    width: pt.size,
                    height: pt.size * 1.6,
                    backgroundColor: pt.color,
                    opacity: burst,
                    transform: [{ translateX: tx }, { translateY: ty }, { rotate }],
                  },
                ]}
              />
            );
          })}
          <Animated.View
            style={[styles.checkCircle, { transform: [{ scale: check }], opacity: scrim }]}
          >
            <Ionicons name="checkmark" size={54} color={BRAND_COLORS.pureWhite} />
          </Animated.View>
        </View>
        <Animated.View style={{ opacity: label, alignItems: 'center' }}>
          <Text style={styles.title}>Order Placed! 🎉</Text>
          <Text style={styles.sub}>
            {orderNumber ? `${orderNumber} · ` : ''}A rider will be assigned shortly. Let&apos;s
            open live tracking.
          </Text>
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  scrim: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(18,20,22,0.86)',
  },
  centerCol: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  checkWrap: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  checkCircle: {
    width: 92,
    height: 92,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  particle: {
    position: 'absolute',
    borderRadius: 4,
  },
  title: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  sub: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: 'rgba(255,255,255,0.82)',
    textAlign: 'center',
    lineHeight: 20,
  },
});
