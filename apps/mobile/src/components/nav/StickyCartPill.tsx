/**
 * The sticky cart pill that floats above the navigation bar.
 *
 * ```
 *   ┌────────────────────────────────────────────────┐
 *   │ 2 Items • ₹240            ┌───────────────┐    │
 *   │ Add ₹59 for Free Delivery │  Basket →     │    │
 *   └────────────────────────────────────────────────┘
 * ```
 *
 * ## Why it is a sibling of the bar and not a child
 *
 * The bar is a notched SVG shape. Anything painted inside it is clipped by that
 * shape on iOS. The pill floats *above* the bar with a 10dp gap, so it lives in
 * the same absolutely-positioned layer as the disc — z-ordered beneath it, so
 * the disc's gold pops over the pill if they ever meet on a very short screen.
 *
 * ## Propagation of presses
 *
 * The pill sits in a transparent container that spans the full width. That
 * container must not swallow taps meant for the bar underneath, so it is
 * `pointerEvents="box-none"` and only the pill itself accepts touches. Without
 * that, a 10dp gap above the bar becomes a dead strip.
 *
 * ## The delivery line
 *
 * "Add ₹59 for Free Delivery" is arithmetic, not copy: the remaining amount is
 * passed in already computed by the caller, because only the caller knows the
 * zone's threshold and whether a campaign has waived it. When the basket clears
 * the threshold the line flips to the unlocked state and the accent strip goes
 * green — the pill never says "Add ₹0".
 */
import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { MOTION, RADII } from '@zaff-it/shared/tokens';

/** Carbon shell, per spec. */
const SHELL = '#181A20';
/** Accent for the CTA — the brand gold. */
const ACCENT = '#FFC703';
/** Ink on the accent. Warm near-black, not pure black. */
const ACCENT_INK = '#1A1200';
const TEXT_PRIMARY = '#FFFFFF';
const TEXT_MUTED = 'rgba(255,255,255,0.62)';
/** Unlocked state. Deliberately a different hue from the accent, so the strip
 *  changing colour is the signal rather than the text alone. */
const UNLOCKED = '#38D07A';

export interface StickyCartPillProps {
  /** Sum of quantities, e.g. 2. */
  itemCount: number;
  /** Basket grand total in integer paise. */
  totalPaise: number;
  /** Amount still needed for free delivery, in integer paise. 0 = unlocked. */
  remainingForFreePaise: number;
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
   * The bar's height below its notched top edge.
   *
   * The pill floats a fixed 10dp gap above the bar's *top edge*, so its absolute
   * offset is `barHeight + 10 + bottomOffset`. Passing the height in rather than
   * hard-coding 85 keeps the pill glued to the bar if the bar's height changes —
   * a stale literal here is exactly how a floating pill ends up half-swallowed
   * by the dock.
   */
  barHeight?: number;
}

export function StickyCartPill({
  itemCount,
  totalPaise,
  remainingForFreePaise,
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
}: StickyCartPillProps): React.ReactElement | null {
  const unlocked = remainingForFreePaise <= 0;

  const summary = useMemo(
    () => `${itemCount} ${itemsLabel} • ${formatPaise(totalPaise)}`,
    [formatPaise, itemCount, itemsLabel, totalPaise],
  );

  /*
   * The pill is hidden, not unmounted, for the empty basket: an `opacity`
   * transition on a mounted view can animate out of the leaving screen, while an
   * unmount cannot. `pointerEvents` follows visibility so an invisible pill never
   * eats a tap.
   */
  if (!visible || itemCount <= 0) return null;

  const content = (
    <View style={styles.row}>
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
    </View>
  );

  return (
    <View
      style={[styles.layer, { bottom: barHeight + 10 + bottomOffset }]}
      // The layer spans the full width for the shadow's sake, but only the pill
      // itself is touchable — otherwise the gap above the bar is a dead strip.
      pointerEvents="box-none"
    >
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="summary"
          accessibilityLabel={`${summary}. ${unlocked ? deliveryUnlockedLabel : deliveryHint}`}
          style={[styles.pill, Platform.OS === 'web' && styles.pillWeb]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={[styles.pill, Platform.OS === 'web' && styles.pillWeb]}>{content}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * Absolutely positioned, full width, 16dp gutters — the pill is 16dp from each
   * edge, per spec. `box-none` keeps the transparent margin from eating taps.
   */
  layer: {
    position: 'absolute',
    left: 16,
    right: 16,
    // Sits below the disc in stacking order so the disc overlaps it rather than
    // being covered by it on short screens.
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
    // Soft shadow. On web this needs an explicit boxShadow string; RN's
    // shadow* props do not paint on a React Native Web view.
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 6,
  },
  pillWeb: {
    // Web-only style: RN's native shadow* props do not paint on React Native
    // Web, so an explicit box-shadow is the only way the pill gets any depth
    // in the browser build.
    boxShadow: '0 6px 22px rgba(0,0,0,0.24)',
  } as object,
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
    // Digits must not jitter horizontally as the total changes.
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
    color: UNLOCKED,
    fontWeight: '700',
  },
  cta: {
    backgroundColor: ACCENT,
    borderRadius: RADII.full,
    paddingHorizontal: 18,
    // 40dp tall inside a 56dp pill: a comfortable target that still leaves the
    // pill reading as one object rather than a button in a tube.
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
