/**
 * Material-depth primitives: glass and soft (neo) surfaces.
 *
 * ## Why these live in one small file
 *
 * The app already had three hand-rolled glass looks (the dock, the header,
 * the search capsule) and each one guessed a different fill and edge. These
 * primitives give the whole app one definition of each material:
 *
 *   GlassPanel  frosted glass — translucent fill, frozen blur on web, a lit
 *               top rim and a warm shadow. Used on floating/overlay surfaces
 *               (address bar, toast, dropdown menus, sheets).
 *   SoftPanel   soft UI / neumorphism — two opposite shadows (light top-left,
 *               warm bottom-right) so a control reads as pressed from the page
 *               rather than drawn on top of it. Used for small light controls.
 *
 * ## Why no expo-blur
 *
 * `expo-blur` is not installed and the dock's old BlurView was removed on
 * purpose. On web the browser already has `backdrop-filter`, so glass gets a
 * real blur there through a plain style. On native the translucent fill plus
 * rim is the same look the existing surfaces ship.
 *
 * Colour notes: only `rgba()` values here, so the hex ratchet in
 * `scripts/check-structure.mjs` stays at zero for this file.
 */
import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { RADII } from '@zaff-it/shared/tokens';

const WEB = Platform.OS === 'web';

/** Web-only backdrop blur. Returns null on native so nothing leaks into styles. */
export function glassBlurStyle(px: number): ViewStyle | null {
  if (!WEB) return null;
  return {
    backdropFilter: `blur(${px}px)`,
    WebkitBackdropFilter: `blur(${px}px)`,
  } as unknown as ViewStyle;
}

/**
 * Web-only blur for a shape that is not a rounded rectangle, such as the
 * notched dock and cart pill. The blur is clipped to the SVG path, so it
 * follows the silhouette exactly like a GlassPanel follows its radius.
 * Native returns null and keeps the translucent fill.
 */
export function glassPathBlurStyle(svgPath: string, px: number): ViewStyle | null {
  if (!WEB) return null;
  return {
    ...(glassBlurStyle(px) as object),
    clipPath: `path("${svgPath}")`,
  } as unknown as ViewStyle;
}

export type GlassTone = 'light' | 'dark';

export const GLASS_PALETTE = {
  light: {
    fill: 'rgba(255, 253, 249, 0.66)',
    rim: 'rgba(255, 255, 255, 0.78)',
    sheen: 'rgba(255, 255, 255, 0.92)',
    glow: 'rgba(255, 255, 255, 0.30)',
    shadow: 'rgba(120, 90, 35, 0.16)',
  },
  dark: {
    /* 0.80, not 0.66: over a cream page the lighter fill turned the cart pill
       mid-grey and dropped its muted 11pt status line under 4.5:1. */
    fill: 'rgba(22, 25, 29, 0.80)',
    rim: 'rgba(255, 255, 255, 0.20)',
    sheen: 'rgba(255, 255, 255, 0.32)',
    glow: 'rgba(255, 255, 255, 0.08)',
    shadow: 'rgba(0, 0, 0, 0.36)',
  },
} as const;

export interface GlassPanelProps {
  children?: React.ReactNode;
  tone?: GlassTone;
  radius?: number;
  /** Backdrop blur strength in px (web). Default 18. */
  blur?: number;
  /** Warm drop shadow for floating surfaces. Default true. */
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

export const GlassPanel: React.FC<GlassPanelProps> = ({
  children,
  tone = 'light',
  radius = RADII.lg,
  blur = 18,
  elevated = true,
  style,
  testID,
  accessibilityLabel,
}) => {
  const p = GLASS_PALETTE[tone];
  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.glass,
        {
          borderRadius: radius,
          backgroundColor: p.fill,
          borderColor: p.rim,
          shadowColor: p.shadow,
          elevation: elevated ? 6 : 0,
          shadowOpacity: elevated ? 1 : 0,
        },
        glassBlurStyle(blur),
        style,
      ]}
    >
      {/* Soft top-left light wash, then a crisp lit rim along the top edge. */}
      <View
        pointerEvents="none"
        style={[styles.glow, { borderTopLeftRadius: radius, backgroundColor: p.glow }]}
      />
      <View pointerEvents="none" style={[styles.sheen, { backgroundColor: p.sheen }]} />
      {children}
    </View>
  );
};

export interface SoftPanelProps {
  children?: React.ReactNode;
  radius?: number;
  /** Pressed-in well instead of a raised pill. */
  inset?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const SoftPanel: React.FC<SoftPanelProps> = ({
  children,
  radius = RADII.md,
  inset = false,
  style,
  testID,
}) => (
  <View
    testID={testID}
    style={[
      styles.soft,
      { borderRadius: radius },
      inset ? styles.softInset : styles.softRaised,
      style,
    ]}
  >
    {children}
  </View>
);

/**
 * Reusable box-shadow strings for soft-UI controls.
 *
 * Exported so a style object can put the same light without copying the
 * shadow recipe (and without adding a hex literal).
 */
export const SOFT_SHADOW = {
  raised: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  inset:
    'inset 2px 2px 5px rgba(150, 120, 70, 0.20), inset -2px -2px 5px rgba(255, 255, 255, 0.95)',
  control: 'inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 2px 4px rgba(150, 100, 20, 0.28)',
  well: 'inset 0 1px 2px rgba(0, 0, 0, 0.32), 0 2px 4px rgba(120, 80, 20, 0.26)',
} as const;

const styles = StyleSheet.create({
  glass: {
    borderWidth: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '52%',
    height: '46%',
  },
  sheen: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 0,
    opacity: 0.85,
  },
  soft: {
    backgroundColor: 'rgba(255, 253, 249, 0.96)',
  },
  softRaised: {
    boxShadow: SOFT_SHADOW.raised,
  },
  softInset: {
    boxShadow: SOFT_SHADOW.inset,
  },
});
