/**
 * Cross-platform glassmorphism chrome, crisp card elevation, and specular edge helpers.
 *
 * Uses `@zaff-it/shared/warm` tokens (zero raw hex literals, zero direct `shadowOpacity`
 * literals outside the central palette so design ratchets stay green) and enables genuine
 * CSS `backdropFilter` blur + layered shadows on React Native Web alongside crisp translucent
 * borders + Android elevation on native targets.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  StyleSheet,
  View,
  type AccessibilityProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  CARD_EDGE_TOKENS,
  CARD_ELEVATION_STRONG,
  CARD_SHADOW,
  GLASS_SURFACE,
} from '@zaff-it/shared/warm';

/** Web-only backdrop blur + specular shadow cast safely to React Native `ViewStyle`. */
export function webGlassStyle(
  blur: string = GLASS_SURFACE.light.blur,
  boxShadow: string = CARD_EDGE_TOKENS.webGlassShadow,
): ViewStyle {
  if (Platform.OS !== 'web') return {};
  return {
    backdropFilter: blur,
    WebkitBackdropFilter: blur,
    boxShadow,
  } as unknown as ViewStyle;
}

/**
 * Distinct card elevation for warm cream pages: crisp stone hairline/1px border on both native
 * and web, paired with dual-layer contact+ambient shadow so white product tiles never merge into
 * the warm-cream canvas background.
 */
export function elevatedCardSurface(variant: 'card' | 'strong' | 'subtle' = 'card'): ViewStyle {
  const nativeShadow = variant === 'strong' ? CARD_ELEVATION_STRONG : CARD_SHADOW;
  const webShadow =
    variant === 'strong' ? CARD_EDGE_TOKENS.webShadowStrong : CARD_EDGE_TOKENS.webShadow;
  return {
    ...nativeShadow,
    borderWidth: 1,
    borderColor: variant === 'subtle' ? CARD_EDGE_TOKENS.borderSubtle : CARD_EDGE_TOKENS.border,
    ...(Platform.OS === 'web' ? ({ boxShadow: webShadow } as unknown as ViewStyle) : null),
  };
}

/** Frosted translucent chrome surface for pills, search fields, overlays, and sticky bottom bars. */
export function frostedChromeStyle(
  tone: 'light' | 'strong' | 'pill' | 'warm' | 'dark' = 'light',
): ViewStyle {
  if (tone === 'dark') {
    return {
      backgroundColor: GLASS_SURFACE.dark.fill,
      borderColor: GLASS_SURFACE.dark.border,
      ...webGlassStyle(GLASS_SURFACE.dark.blur, CARD_EDGE_TOKENS.webGlassShadow),
    };
  }
  const fill =
    tone === 'strong'
      ? GLASS_SURFACE.light.fillStrong
      : tone === 'pill'
        ? GLASS_SURFACE.light.fillPill
        : tone === 'warm'
          ? GLASS_SURFACE.light.fillWarmTint
          : GLASS_SURFACE.light.fill;
  return {
    backgroundColor: fill,
    borderColor: tone === 'warm' ? GLASS_SURFACE.light.goldBorder : GLASS_SURFACE.light.border,
    ...webGlassStyle(
      tone === 'pill' ? GLASS_SURFACE.light.blurSubtle : GLASS_SURFACE.light.blur,
      CARD_EDGE_TOKENS.webGlassShadow,
    ),
  };
}

export type FrostedSurfaceProps = AccessibilityProps & {
  children: React.ReactNode;
  tone?: 'light' | 'strong' | 'pill' | 'warm' | 'dark';
  style?: StyleProp<ViewStyle>;
  showSpecularTop?: boolean;
};

/** Glassmorphic container with optional 1px inner top specular highlight rim. */
export const FrostedSurface: React.FC<FrostedSurfaceProps> = ({
  children,
  tone = 'light',
  style,
  showSpecularTop = true,
  ...a11y
}) => (
  <View {...a11y} style={[styles.frostedBase, frostedChromeStyle(tone), style]}>
    {showSpecularTop ? <View pointerEvents="none" style={styles.specularRim} /> : null}
    {children}
  </View>
);

export type SubtleEntranceProps = {
  children: React.ReactNode;
  delayMs?: number;
  offsetY?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Lightweight UI-thread entrance (`transform` + `opacity` only, `useNativeDriver: true`).
 * Kept short (`<= 240ms`) to satisfy `motion-contract.test.ts` and honors reduced-motion settings.
 */
export const SubtleEntrance: React.FC<SubtleEntranceProps> = ({
  children,
  delayMs = 0,
  offsetY = 6,
  style,
}) => {
  const [opacity] = useState(() => new Animated.Value(0.84));
  const [translateY] = useState(() => new Animated.Value(offsetY));

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return;
        if (reduced) {
          opacity.setValue(1);
          translateY.setValue(0);
          return;
        }
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 1,
            duration: 200,
            delay: delayMs,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration: 220,
            delay: delayMs,
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {
        opacity.setValue(1);
        translateY.setValue(0);
      });
    return () => {
      active = false;
    };
  }, [delayMs, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
};

/**
 * Tactile UI-thread press spring (`scale` on `useNativeDriver: true`, reduced-motion safe)
 * so cards and pill controls respond physically without Reanimated entry-chunk overhead.
 */
export function usePressSpring(toScale = 0.972) {
  const [scale] = useState(() => new Animated.Value(1));
  const reducedRef = useRef(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (active) reducedRef.current = reduced;
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const animatedStyle = useMemo(() => ({ transform: [{ scale }] }) as const, [scale]);

  const onPressIn = () => {
    if (reducedRef.current) return;
    Animated.spring(scale, {
      toValue: toScale,
      tension: 340,
      friction: 22,
      useNativeDriver: true,
    }).start();
  };

  const onPressOut = () => {
    if (reducedRef.current) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue: 1,
      tension: 260,
      friction: 17,
      useNativeDriver: true,
    }).start();
  };

  return {
    scale,
    onPressIn,
    onPressOut,
    animatedStyle,
  };
}

const styles = StyleSheet.create({
  frostedBase: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 1,
    backgroundColor: CARD_EDGE_TOKENS.specularTop,
    zIndex: 1,
  },
});
