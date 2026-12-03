import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BRAND_COLORS, RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';

/**
 * Sticky cart pill with a liquid fill.
 *
 * A dark capsule holds an emerald panel that slides in from the left as the
 * basket approaches the free-delivery threshold. When the threshold is crossed
 * the panel stays put and the copy switches to "FREE Delivery Unlocked!" with a
 * checkmark.
 *
 * ```
 *   ┌──────────────────────────────────────────────┐
 *   │ ██████████████████████░░░░░░  ┌────────────┐ │
 *   │  2 Items · ₹257               │ View Cart →│ │
 *   │  ₹42 away from Free Delivery  └────────────┘ │
 *   └──────────────────────────────────────────────┘
 * ```
 *
 * ## How the fill animates
 *
 * The fill is a full-width emerald panel inside an `overflow: 'hidden'` capsule,
 * translated on the X axis: at 0% it sits one full width to the left, at 100%
 * it is at rest. Only `transform` is animated, so with `useNativeDriver: true`
 * the whole thing runs on the UI thread and cannot be starved by JS work — this
 * is what keeps it at 60fps while the product list is still virtualising.
 *
 * The panel is deliberately a plain rectangle rather than a width-animated
 * View: animating `width` is a layout pass on every frame and drops frames on
 * mid-range Android.
 *
 * ## Accessibility
 *
 * - `AccessibilityInfo.isReduceMotionEnabled()` switches the fill to an instant
 *   jump. The information is not lost — the fill still ends in the right place,
 *   it just does not travel there.
 * - The pill is a `summary` carrying both the count/total and the delivery
 *   status in one label, because a screen-reader user should not have to visit
 *   two elements to learn one thing. The CTA is a separate, explicitly labelled
 *   button.
 * - Numbers use `fontVariant: ['tabular-nums']` so the total and the shortfall
 *   do not jitter horizontally as digits change.
 */

export interface StickyCartProgressPillProps {
  /** Total item count (sum of quantities). */
  itemCount: number;
  /** Current basket subtotal, in integer paise. Drives the fill. */
  subtotalPaise: number;
  /** Grand total shown next to the count, in integer paise. */
  grandTotalPaise: number;
  /** Free-delivery threshold, in integer paise. */
  freeDeliveryThresholdPaise?: number;
  /** Format a paise amount for display. Injected so the caller owns currency. */
  formatPaise: (paise: number) => string;
  /** Copy for the CTA. */
  ctaLabel: string;
  /** Localised "Items" word, used in the summary. */
  itemsLabel: string;
  /** Localised singular "Item" word, used when the basket holds exactly one. */
  itemsLabelOne?: string;
  /** Pressing the CTA. */
  onPressCta: () => void;
  /** Hide entirely (e.g. transitions). */
  visible?: boolean;
}

/** Emerald ramp for the liquid panel. Deep, saturated, readable under white text. */
const FILL_FROM = '#0E7A1F';
const FILL_TO = '#0B6B19';
/** Capsule shell. Near-black with a blue-grey cast, matching the reference. */
const SHELL = '#1E2328';
/** Overall animation length, in ms. */
const FILL_DURATION_MS = 520;

export function StickyCartProgressPill({
  itemCount,
  subtotalPaise,
  grandTotalPaise,
  freeDeliveryThresholdPaise = 29900,
  formatPaise,
  ctaLabel,
  itemsLabel,
  itemsLabelOne,
  onPressCta,
  visible = true,
}: StickyCartProgressPillProps): React.ReactElement | null {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  /**
   * 0 = fill fully off to the left, 1 = fill at rest.
   *
   * Derived from the subtotal, clamped at both ends so an empty basket does not
   * produce a negative fraction and a very large one does not overshoot.
   */
  const targetProgress = useMemo(() => {
    const threshold = Math.max(1, Math.trunc(freeDeliveryThresholdPaise));
    return Math.min(1, Math.max(0, subtotalPaise / threshold));
  }, [subtotalPaise, freeDeliveryThresholdPaise]);

  const unlockd = subtotalPaise >= freeDeliveryThresholdPaise;
  const remainingPaise = Math.max(0, freeDeliveryThresholdPaise - subtotalPaise);
  /**
   * "1 Items" is the kind of small wrongness that makes an app feel unfinished,
   * so the pill takes both forms and picks by count. Hindi and Marathi have no
   * plural marker here — their singular and plural strings are identical, which
   * is why the caller passes both rather than the component trying to inflect.
   */
  const countLabel = itemCount === 1 && itemsLabelOne ? itemsLabelOne : itemsLabel;

  const anim = useRef(new Animated.Value(targetProgress)).current;
  /**
   * Measured capsule width, in px.
   *
   * Needed because the fill is translated in absolute pixels rather than
   * percentages: a percentage `translateX` resolves against the parent box on
   * RN Web, not against the animated element itself, which over-shifts the
   * panel by exactly the capsule width.
   */
  const [shellWidth, setShellWidth] = useState(0);

  /* ── Reduce motion ─────────────────────────────────────────────────────── */
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {
        // Not implemented everywhere; default to motion.
      });
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled: boolean) => setReduceMotion(enabled),
    );
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, []);

  /* ── Keyboard ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  /* ── Drive the fill ────────────────────────────────────────────────────── */
  useEffect(() => {
    if (reduceMotion) {
      // Jump straight to the final value. No animation, information intact.
      anim.setValue(targetProgress);
      return;
    }
    const animation = Animated.timing(anim, {
      toValue: targetProgress,
      duration: FILL_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      // Transform-only animation: this is what keeps it off the JS thread.
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [anim, targetProgress, reduceMotion]);

  const handleCta = useCallback(() => {
    onPressCta();
  }, [onPressCta]);

  /**
   * `translateX` runs in "progress" space: 0 -> 1 maps to one full pill width.
   * Output is in px, derived from the measured capsule, so the fill's right
   * edge always sits at `progress * width` from the left edge.
   *
   * Memoised on `shellWidth` on purpose. `interpolate()` returns a fresh node
   * each call, and the animated view keeps whichever node it was first mounted
   * with — which, before layout has run, is `[-0, 0]` and never moves. Tying
   * the node's identity to the measured width is what makes the re-attach
   * happen exactly once, when the measurement arrives.
   *
   * This hook must stay ABOVE the early returns below. Every hook in a
   * component has to run on every render in the same order; a hook placed after
   * `if (!visible) return null` only runs once the pill becomes visible, which
   * React reports as "Rendered more hooks than during the previous render" and
   * then unmounts the whole subtree. That is exactly how this component used to
   * fail: the pill never rendered at all, on web or native.
   */
  const translateX = useMemo(
    () =>
      anim.interpolate({
        inputRange: [0, 1],
        outputRange: [-shellWidth, 0],
      }),
    [anim, shellWidth],
  );

  // All hooks are declared above this line — see the note on `translateX`.
  if (!visible || itemCount <= 0) return null;
  // Hiding while the keyboard is up keeps the pill off the input row it would
  // otherwise cover on short screens.
  if (keyboardOpen) return null;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View
        style={styles.shell}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && w !== shellWidth) setShellWidth(w);
        }}
      >
        {/* Liquid panel — full size, slid in from the left. */}
        <Animated.View
          pointerEvents="none"
          style={[styles.fill, { transform: [{ translateX }] }]}
        >
          <View style={styles.fillGradientFrom} />
          <View style={styles.fillGradientTo} />
        </Animated.View>

        {/* Content sits above the fill. */}
        <View
          style={styles.content}
          accessible
          accessibilityRole="summary"
          accessibilityLabel={
            unlockd
              ? `${itemCount} ${countLabel}, ${formatPaise(grandTotalPaise)}. Free delivery unlocked.`
              : `${itemCount} ${countLabel}, ${formatPaise(grandTotalPaise)}. ${formatPaise(
                  remainingPaise,
                )} away from free delivery.`
          }
        >
          <View style={styles.textCol}>
            <Text style={styles.summaryLine} numberOfLines={1}>
              {itemCount} {countLabel}
              {' · '}
              {formatPaise(grandTotalPaise)}
            </Text>
            <View style={styles.statusRow}>
              {unlockd ? (
                <Ionicons name="checkmark-circle" size={13} color="#B9F6C4" />
              ) : null}
              <Text style={styles.statusLine} numberOfLines={1}>
                {unlockd
                  ? 'FREE Delivery Unlocked!'
                  : `${formatPaise(remainingPaise)} away from Free Delivery`}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={handleCta}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            hitSlop={6}
            style={({ pressed }) => [
              styles.cta,
              { transform: [{ scale: pressed ? 0.97 : 1 }] },
            ]}
          >
            <Text style={styles.ctaText} numberOfLines={1}>
              {ctaLabel}
            </Text>
            <Ionicons name="arrow-forward" size={15} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * Absolute positioning, because the pill is rendered as a sibling of the list
   * (not inside its scroll content) so it stays put while the list scrolls.
   *
   * `bottom: 10` matches the containing block: the screen area above the tab
   * bar, which already reserves ~106dp. The tab-bar capsule is 62dp and the
   * ZAFF disc rises 22dp above it, so 10dp lands the pill just clear of the
   * disc rather than behind it.
   */
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    paddingHorizontal: SPACING.screenPadding,
  },
  /**
   * The capsule. `overflow: 'hidden'` is what clips the emerald panel to the
   * rounded ends — without it the panel's square corners would show at the
   * left edge as it slides in.
   */
  shell: {
    borderRadius: RADII.full,
    backgroundColor: SHELL,
    overflow: 'hidden',
    // The reference has a soft drop shadow that lifts the pill off the page.
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 10,
  },
  /**
   * Absolute fill. Two stacked Views fake a left-to-right gradient without
   * depending on `expo-linear-gradient` inside a native-driven transform, and
   * without the extra layer a gradient would add inside an animated subtree.
   */
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  fillGradientFrom: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: FILL_FROM,
  },
  fillGradientTo: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: '45%',
    backgroundColor: FILL_TO,
    opacity: 0.85,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingLeft: SPACING.lg,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 56,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  summaryLine: {
    color: '#FFFFFF',
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    letterSpacing: 0.1,
    // Digits must not shuffle the line horizontally as they change.
    fontVariant: ['tabular-nums'],
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  statusLine: {
    color: '#D7F5DB',
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: TOUCH_TARGETS.primaryCtaHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  ctaText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
});

export default StickyCartProgressPill;
