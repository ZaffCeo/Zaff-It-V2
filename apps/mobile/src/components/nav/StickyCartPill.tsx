/**
 * The sticky cart pill that floats above the navigation bar.
 *
 * ```
 *   ┌────────────────────────────────────────────────┐
 *   │░▒▓▓▓▓▓▓▓▓▓▓▓▓░░░░░ ┌───────────────┐░░░░░░░░░░░│  ← fill = free-delivery progress
 *   │ 2 Items • ₹240      │  Basket →     │           │
 *   │ Add ₹59 for Free    └───────────────┘           │
 *   └────────────────────────────────────────────────┘
 * ```
 *
 * ## The progress fill
 *
 * The pill *is* the progress bar. A panel slides in from the left as the basket
 * approaches the zone's free-delivery threshold; the copy underneath stays
 * legible over it because the fill is a dark, saturated colour rather than a pale
 * tint.
 *
 * The fill is animated by **transform only** (`translateX`), never by `width`.
 * Width animation is a layout pass on every frame and drops frames on mid-range
 * Android; a full-width panel translated on X is one compositor property and runs
 * on the UI thread. That distinction is the whole reason this is cheap enough to
 * sit above a scrolling product list.
 *
 * ## Why the colour changes as it fills
 *
 * A single fill colour makes the pill look like it is loading. Instead the panel
 * moves through three stops, so the *colour itself* is a second, pre-attentive
 * read of progress:
 *
 *   - **Emerald** (empty → ~45%): "keep going", the same green the app already
 *     uses for success and savings.
 *   - **Amber** (45% → 85%): "nearly there" — warm, and it does not collide with
 *     the brand gold sitting right next to it in the CTA.
 *   - **Brand gold** (85% → full): "you made it", handing off to the gold of the
 *     free-delivery state so the two read as one story rather than two.
 *
 * The stops crossfade rather than snap: two stacked panels whose opacities are
 * driven by the same `progress` value, so a basket that jumps from 40% to 90% in
 * one add fades between bands instead of blinking.
 *
 * ## The shimmer
 *
 * While the fill is growing, a slow highlight sweeps across it. It is a single
 * `translateX` on a soft white gradient, it runs only when there is room left to
 * fill, and it stops the moment delivery is unlocked — a "completed" bar does not
 * need to advertise. Under reduce-motion it is not rendered at all.
 *
 * ## Propagation of presses
 *
 * The pill sits in a transparent container that spans the full width. That
 * container must not swallow taps meant for the bar underneath, so it is
 * `pointerEvents="box-none"` and only the pill itself accepts touches. Without
 * that, the 10dp gap above the bar becomes a dead strip.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { MOTION, RADII } from '@zaff-it/shared/tokens';

/* ─────────────────────────────── palette ─────────────────────────────── */

/**
 * Pill shell. A deep, slightly blue-shifted charcoal rather than pure black:
 * pure black on a cream app reads as a hole, and it kills the fill's contrast
 * because the fill has nowhere darker to go.
 */
const SHELL = '#15181D';

/** The CTA. Brand gold — the only saturated element in the bar's neighbourhood. */
const ACCENT = '#FFC703';
/** Ink on the accent. Warm near-black, never pure black on gold. */
const ACCENT_INK = '#1A1200';

const TEXT_PRIMARY = '#FFFFFF';
const TEXT_MUTED = 'rgba(255,255,255,0.60)';

/** Progress bands. Index 0 is the earliest stage. */
const BANDS = [
  { from: '#1B7F4B', to: '#0E6B3C' }, // emerald — "keep going"
  { from: '#8A5A12', to: '#6E4610' }, // amber — "nearly there"
  { from: '#8A6E00', to: '#6B5500' }, // brand gold, held dark enough for white text
] as const;

/** Unlocked state. A bright emerald that reads as a full bar, not a band. */
const UNLOCKED_FROM = '#12915A';

/* ─────────────────────────────── props ─────────────────────────────── */

export interface StickyCartPillProps {
  /** Sum of quantities, e.g. 2. */
  itemCount: number;
  /** Basket grand total in integer paise. */
  totalPaise: number;
  /** Amount still needed for free delivery, in integer paise. 0 = unlocked. */
  remainingForFreePaise: number;
  /** Basket subtotal in integer paise. Drives the fill. */
  subtotalPaise: number;
  /** Free-delivery threshold in integer paise. */
  freeDeliveryThresholdPaise: number;
  /** Formats paise for display — injected so the caller owns currency/locale. */
  formatPaise: (paise: number) => string;
  /** Localised "Items" / "Item". */
  itemsLabel: string;
  /** Whole subline when a threshold applies, e.g. "Add ₹59 for Free Delivery". */
  deliveryHint: string;
  /** Subline once the threshold is met. */
  deliveryUnlockedLabel: string;
  /** CTA copy, e.g. "Basket →". Passed complete by the caller. */
  ctaLabel: string;
  onPressCta: () => void;
  /** Row-level press (the whole pill opens the same place). */
  onPress?: () => void;
  visible?: boolean;
  /** Extra bottom offset for safe areas, or 0. */
  bottomOffset?: number;
  /**
   * The bar's height below its notched top edge. The pill floats a fixed 10dp
   * above the bar's top edge, so its offset is `barHeight + 10 + bottomOffset`.
   * Passing it in keeps the pill glued to the bar if the bar's height changes.
   */
  barHeight?: number;
  /** Snap the fill and drop the shimmer. */
  reduceMotion?: boolean;
  /**
   * Pop the summary when the item count changes. Driven by the same store value
   * that fires the flight, so the pill and the token land together.
   */
  pulseKey?: number;
  /** Forwarded so the flight layer can measure where the pill actually is. */
  containerRef?: React.RefObject<View | null>;
  /**
   * Hide animation, owned by the bar. Passed in rather than computed here so the
   * pill and the dock share one clock and cannot drift apart mid-gesture.
   */
  translateY?: Animated.AnimatedInterpolation<number> | Animated.Value;
  opacity?: Animated.AnimatedInterpolation<number> | Animated.Value;
}

export function StickyCartPill({
  itemCount,
  totalPaise,
  remainingForFreePaise,
  subtotalPaise,
  freeDeliveryThresholdPaise,
  formatPaise,
  itemsLabel,
  deliveryHint,
  deliveryUnlockedLabel,
  ctaLabel,
  onPressCta,
  onPress,
  visible = true,
  bottomOffset = 0,
  barHeight = 88,
  reduceMotion: reduceMotionProp,
  pulseKey,
  containerRef,
  translateY,
  opacity: hideOpacity,
}: StickyCartPillProps): React.ReactElement | null {
  const unlocked = remainingForFreePaise <= 0;

  /* Honour the OS preference unless the caller has already resolved it. */
  const [systemReduced, setSystemReduced] = React.useState(false);
  useEffect(() => {
    if (reduceMotionProp !== undefined) return;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => {
        if (alive) setSystemReduced(!!v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [reduceMotionProp]);
  const reduceMotion = reduceMotionProp ?? systemReduced;

  /**
   * 0 = nothing filled, 1 = threshold met.
   *
   * Clamped at both ends: an empty basket must not produce a negative fraction
   * and an oversized one must not overshoot the panel off the right edge. A
   * threshold of 0 or less would divide by zero, so it is floored at 1 paise.
   */
  const targetProgress = useMemo(() => {
    if (unlocked) return 1;
    const threshold = Math.max(1, Math.trunc(freeDeliveryThresholdPaise));
    const spent = Math.max(0, Math.trunc(subtotalPaise));
    return Math.max(0, Math.min(1, spent / threshold));
  }, [freeDeliveryThresholdPaise, subtotalPaise, unlocked]);

  /**
   * Measured pill width. The fill panel is exactly this wide and slides by it, so
   * at 0 the panel's right edge sits on the pill's left edge — a clean empty
   * state with no sliver of colour already showing.
   */
  const [pillWidth, setPillWidth] = React.useState(0);

  const progress = useRef(new Animated.Value(targetProgress)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const shimmer = useRef(new Animated.Value(0)).current;
  const previousPulseKey = useRef(pulseKey);

  /* Fill movement. */
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(targetProgress);
      return;
    }
    Animated.timing(progress, {
      toValue: targetProgress,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [progress, reduceMotion, targetProgress]);

  /* Summary pop on every basket change. */
  useEffect(() => {
    if (previousPulseKey.current === pulseKey) return;
    previousPulseKey.current = pulseKey;
    if (reduceMotion) return;
    pulse.setValue(0.94);
    Animated.spring(pulse, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
  }, [pulse, pulseKey, reduceMotion]);

  /* Shimmer, only while there is progress left to make. */
  useEffect(() => {
    if (reduceMotion || unlocked) {
      shimmer.stopAnimation();
      shimmer.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
      shimmer.setValue(0);
    };
  }, [reduceMotion, shimmer, unlocked]);

  const summary = useMemo(
    () => `${itemCount} ${itemsLabel} • ${formatPaise(totalPaise)}`,
    [formatPaise, itemCount, itemsLabel, totalPaise],
  );

  if (!visible || itemCount <= 0) return null;

  /*
   * The panel slides from one full width to the left. `useNativeDriver` cannot
   * read `-100%`, so the distance is the measured pill width in dp. Until the
   * first layout lands the width is 0, which parks the panel off-view and shows
   * nothing — the correct first-frame appearance for an empty basket.
   */
  const FILL_TRAVEL = Math.max(1, pillWidth);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-FILL_TRAVEL, 0],
  });

  /*
   * Band crossfades. Each panel is fully opaque at its own stage and fades out
   * as the next takes over, so a single large jump interpolates smoothly instead
   * of snapping between colours.
   */
  const emeraldOpacity = progress.interpolate({
    inputRange: [0, 0.42, 0.52],
    outputRange: [1, 1, 0],
    extrapolate: 'clamp',
  });
  const amberOpacity = progress.interpolate({
    inputRange: [0.42, 0.52, 0.8, 0.9],
    outputRange: [0, 1, 1, 0],
    extrapolate: 'clamp',
  });
  const goldOpacity = progress.interpolate({
    inputRange: [0.8, 0.9, 1],
    outputRange: [0, 1, 1],
    extrapolate: 'clamp',
  });

  const shimmerTranslate = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-160, FILL_TRAVEL],
  });

  /*
   * The progress head rides the fill's leading edge: the panel's right edge is at
   * `translateX + pillWidth`, so the head shares the same translation and is
   * offset by the panel width.
   */
  const headTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, FILL_TRAVEL],
  });

  const content = (
    <>
      {/* ── the fill ────────────────────────────────────────────────────── */}
      <View style={styles.fillLayer} pointerEvents="none">
        <Animated.View
          style={[
            styles.fillPanel,
            { width: FILL_TRAVEL, transform: [{ translateX }] },
          ]}
        >
          <Animated.View style={[StyleSheet.absoluteFill, styles.bandEmerald, { opacity: emeraldOpacity }]} />
          <Animated.View style={[StyleSheet.absoluteFill, styles.bandAmber, { opacity: amberOpacity }]} />
          <Animated.View style={[StyleSheet.absoluteFill, styles.bandGold, { opacity: goldOpacity }]} />

          {/* Unlocked: one solid panel, no banding. */}
          {unlocked ? <View style={[StyleSheet.absoluteFill, styles.bandUnlocked]} /> : null}

          {/* Sweeping highlight, only while filling. */}
          {!unlocked && !reduceMotion ? (
            <Animated.View
              style={[styles.shimmer, { transform: [{ translateX: shimmerTranslate }] }]}
            />
          ) : null}
        </Animated.View>
      </View>

      {/* Hairline that traces the fill's leading edge — the "progress head". */}
      {unlocked ? null : (
        <Animated.View
          style={[styles.fillHead, { transform: [{ translateX: headTranslateX }] }]}
          pointerEvents="none"
        />
      )}

      {/* ── the content ─────────────────────────────────────────────────── */}
      <Animated.View style={[styles.row, { transform: [{ scale: pulse }] }]}>
        <View style={styles.textCol}>
          <Text style={styles.summary} numberOfLines={1} allowFontScaling={false}>
            {summary}
          </Text>
          <Text
            style={[styles.subline, unlocked && styles.sublineUnlocked]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {unlocked ? deliveryUnlockedLabel : deliveryHint}
          </Text>
        </View>

        <Pressable
          onPress={onPressCta}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          hitSlop={8}
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
        >
          <Text style={styles.ctaText} numberOfLines={1} allowFontScaling={false}>
            {ctaLabel}
          </Text>
        </Pressable>
      </Animated.View>
    </>
  );

  return (
    <Animated.View
      ref={containerRef}
      style={[
        styles.layer,
        { bottom: barHeight + 10 + bottomOffset },
        translateY ? { transform: [{ translateY }] } : null,
        hideOpacity ? { opacity: hideOpacity } : null,
      ]}
      // Full-width layer for the shadow's sake, but only the pill is touchable —
      // otherwise the gap above the bar is a dead strip.
      pointerEvents="box-none"
    >
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="summary"
          accessibilityLabel={`${summary}. ${unlocked ? deliveryUnlockedLabel : deliveryHint}`}
          style={[styles.pill, Platform.OS === 'web' && styles.pillWeb]}
          onLayout={(e) => setPillWidth(e.nativeEvent.layout.width)}
        >
          {content}
        </Pressable>
      ) : (
        <View
          style={[styles.pill, Platform.OS === 'web' && styles.pillWeb]}
          onLayout={(e) => setPillWidth(e.nativeEvent.layout.width)}
        >
          {content}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 16,
    right: 16,
    // Below the disc in stacking order: the disc must overlap the pill, never
    // the other way round.
    zIndex: 5,
  },
  pill: {
    backgroundColor: SHELL,
    borderRadius: 20,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    minHeight: 56,
    justifyContent: 'center',
    // Clips the fill panel and its shimmer to the pill's own rounded shape.
    // Without this the panel is a rectangle poking past the corners.
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 6,
  },
  pillWeb: {
    // RN's native shadow* props do not paint on React Native Web, so an explicit
    // box-shadow is the only way the pill gets depth in the browser build.
    boxShadow: '0 6px 22px rgba(0,0,0,0.24)',
  } as object,

  /* Fill */
  fillLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    // The panel is oversized and translated; clipping happens here so the
    // shimmer can never paint outside the pill.
    overflow: 'hidden',
  },
  fillPanel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  bandEmerald: {
    backgroundColor: BANDS[0].from,
  },
  bandAmber: {
    backgroundColor: BANDS[1].from,
  },
  bandGold: {
    backgroundColor: BANDS[2].from,
  },
  bandUnlocked: {
    backgroundColor: UNLOCKED_FROM,
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 120,
    backgroundColor: 'rgba(255,255,255,0.10)',
    // A soft edge rather than a hard stripe: 12dp of transparent padding either
    // side is enough to read as light, not as a moving bar of its own.
    borderLeftWidth: 30,
    borderRightWidth: 30,
    borderColor: 'transparent',
  },
  /**
   * The bright leading edge of the fill. One 2dp line at the panel's right edge
   * is what separates "a background that changes colour" from "a progress bar".
   */
  fillHead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 2,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },

  /* Content */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textCol: {
    flex: 1,
    paddingRight: 12,
  },
  summary: {
    color: TEXT_PRIMARY,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.1,
    fontVariant: ['tabular-nums'],
  },
  subline: {
    color: TEXT_MUTED,
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  sublineUnlocked: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cta: {
    backgroundColor: ACCENT,
    borderRadius: RADII.full,
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { transitionDuration: `${MOTION.fast}ms` } as object,
      default: {},
    }),
  },
  ctaPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
  ctaText: {
    color: ACCENT_INK,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});

export default StickyCartPill;
