/**
 * The sticky basket pill — the container.
 *
 * ```text
 *        ╭──────────────────────────────────────────╮   near-black + gold rim
 *        │ ⬤⬤⬤  3 Items        ≈₹324      ▐Basket→▌│   60dp (PillSaddleShell)
 *        │      Checking prices…                    │
 *        ╰────────────╮                  ╭──────────╯
 *                     ╰────╭──────────╮──╯              ← the saddle
 *                          │ ∞  ZAFF  │                  (see saddleGeometry)
 *   ───────────────────────┴──────────┴───────────────  ← the dock
 * ```
 *
 * ## What this file is, and what it is not
 *
 * It is the *stage manager*. It owns four things and delegates everything else:
 *
 *   1. **Placement** — where the capsule sits relative to the dock and the safe
 *      area, in `barHeight + SADDLE_GAP + bottomOffset`.
 *   2. **Presence** — the entrance slide after the first add and the exit slide
 *      after the last removal (the pill stays mounted to animate out; a hard
 *      unmount is a pop with no story).
 *   3. **Reaction** — the squash when a token lands, the puff when a disc leaves.
 *   4. **Which pieces fit** — three discs or two, status line or not, all decided
 *      from the measured width, never from a hard-coded assumption about phones.
 *
 * It does **not** decide what to say (`pillCopy`), how to draw the shell
 * (`PillSaddleShell`), what the discs are (`PillThumbnails`), what the words are
 * (`PillSummary`), what the money is (`PillTotals`) or what the button does
 * (`PillCta`). A change to the arrow, the status ink, the notch or the wording
 * touches exactly one of those files.
 *
 * It also does not decide *whether it exists*: that is `useCartPillVisibility`,
 * a single selector over route, keyboard, overlays and basket validity, evaluated
 * once in the navigator. A component that hides itself is a component whose
 * absence nobody can test.
 *
 * ## Why the surface is an SVG path and not a styled View
 *
 * The bottom edge is notched, and React Native cannot express that on a View:
 * `borderRadius` rounds corners, there is no `clipPath`, and a punched hole leaves
 * a seam under the rim. The shell is therefore one path — fill and rim from the
 * same `d` — which is what lets the gold line run unbroken around the saddle.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { notchGeometry } from '@/core/navigation/notchGeometry';
import {
  SADDLE_GAP,
  SADDLE_MARGIN,
  pillCtaHeight,
  saddleGeometry,
} from '@/core/navigation/docks/saddleGeometry';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MOTION } from '@zaff-it/shared/tokens';
import type { ViewInstance } from 'react-native';
import type { ThumbnailEntry } from '../cartThumbnails';
import { pillStatusGlyph, type PillLabels } from '../pill/pillCopy';
import { PillSaddleShell } from '../pill/PillSaddleShell';
import { PillThumbnails } from '../pill/PillThumbnails';
import { PillSummary } from '../pill/PillSummary';
import { PillTotals } from '../pill/PillTotals';
import { PillCta } from '../pill/PillCta';
import { PILL_ACCENT_INK, PILL_CTA_HEIGHT, PILL_HEIGHT, PILL_STATUS_INK } from '../pill/pillTheme';

export interface StickyCartPillProps {
  /** Sum of quantities. Drives the count *and* the entrance/exit slide. */
  itemCount: number;
  /** "₹324" — formatted by the caller, which owns the currency and the locale. */
  totalLabel: string;
  /** Everything the pill says. See `buildPillLabels`. */
  labels: PillLabels;
  /**
   * True when `totalPaise` came from the server for this exact basket. False
   * prints the estimate mark — see `PillTotals`.
   */
  verifiedTotal: boolean;
  /** The most recently touched products, newest first; the capsule shows two. */
  thumbnails?: readonly ThumbnailEntry[];
  onPressCta: () => void;
  /** Row-level press: the whole capsule opens the basket too. */
  onPress?: () => void;
  /**
   * `compact` drops the discs and the status line, leaving count + total + CTA.
   * Used while the page is scrolling forward, so the pill shrinks with the dock
   * instead of being the one thing that does not.
   */
  density?: 'full' | 'compact';
  visible?: boolean;
  /** Bottom safe-area inset. */
  bottomOffset?: number;
  /** The dock's height, so the pill stays glued to it if that changes. */
  barHeight?: number;
  reduceMotion?: boolean;
  /** Bumped on every basket mutation; the pill squashes when a token lands. */
  pulseKey?: number;
  /** Forwarded so the flight layer can measure where the pill actually is. */
  containerRef?: React.RefObject<ViewInstance | null>;
  /**
   * The dock's own translation. Passed in rather than animated here so the two
   * share one clock: they cannot drift apart mid-gesture.
   */
  translateY?: Animated.AnimatedInterpolation<number> | Animated.Value;
}

export function StickyCartPill({
  itemCount,
  totalLabel,
  labels,
  verifiedTotal,
  thumbnails = [],
  onPressCta,
  onPress,
  density = 'full',
  visible = true,
  bottomOffset = 0,
  barHeight = 88,
  reduceMotion: reduceMotionProp,
  pulseKey,
  containerRef,
  translateY,
}: StickyCartPillProps): React.ReactElement | null {
  /*
   * Width from the window, not from `onLayout`.
   *
   * The SVG path is derived from the width, so measuring would paint the capsule
   * one frame late at the wrong shape — visible as a flash on mount and on every
   * rotation. The dock's gutters are the same gutters, so the two edges line up
   * by construction. On native the window *is* this layer's parent, so it holds.
   *
   * On web it does not: the app renders inside a centred column narrower than the
   * browser window, so a window-sized shell overflowed that column. There the
   * layer's own laid-out width is the truth; measure it. A single frame of the
   * window fallback on web is an acceptable cost, and native is untouched.
   */
  const { width: windowWidth } = useWindowDimensions();
  const [measuredW, setMeasuredW] = useState(0);
  const pillWidth =
    Platform.OS === 'web' && measuredW > 0
      ? measuredW
      : Math.max(0, windowWidth - SADDLE_MARGIN * 2);

  /*
   * Two independent reductions, deliberately kept apart.
   *
   * **Narrow** is a fact about the phone (320/360dp), so it is measured from the
   * capsule's own width: two discs instead of three, and the status line gives way,
   * because at 296dp the interior cannot hold discs + count + status + total + CTA
   * and something has to be dropped. The dropped product is folded into the "+N"
   * chip, so the pill still accounts for everything in the basket.
   *
   * **Scroll-compact** is a fact about the gesture: while the page is scrolling
   * forward the pill becomes count + total + CTA and nothing else. It restores the
   * discs and the status line the moment the customer scrolls back, which is why
   * it is a *density* rather than a different pill.
   *
   * Merging the two (as a first pass did) meant a 360dp phone lost its thumbnails
   * permanently — a width adaptation pretending to be a scroll state.
   */
  const narrow = pillWidth < 340;
  /*
   * The third tier: 320dp phones.
   *
   * At 296dp of capsule the interior is 268dp, the totals wing needs ~171 of it
   * (a total and a gold CTA), and two discs plus their "+N" chip need 79 — which
   * leaves 18dp for the count and renders "3 It…". So on a 320dp phone the pill
   * drops the discs rather than the words: the number of items is the fact the
   * customer is watching change, and the discs are the decoration around it.
   */
  const micro = pillWidth < 320;
  const scrollCompact = density === 'compact';
  const hideDiscs = scrollCompact || micro;
  /*
   * Two discs, never three, and no "+N" chip.
   *
   * Measured on the export at 390dp with five lines in the basket: three discs
   * plus the chip took 87 of the capsule's 338dp interior (26%), the count was
   * squeezed to 27dp and painted "5…", and the status line painted "Ch…". The
   * chip was also redundant - the count line already says how many products are
   * in the basket - and it is the chip, not the count, that pays for the extra
   * disc. Two discs are enough to say "these are your things"; the words on the
   * left are what the customer is reading.
   */
  /* One disc on a 360dp phone: two discs and the count floor together are 41dp
   * more than the capsule's 308dp interior can hold beside a five-figure total. */
  const maxDiscs = narrow ? 1 : 2;
  const visibleThumbnails = thumbnails.slice(0, maxDiscs);

  /** How far the disc rises above the dock's top edge — the notch is cut for it. */
  const discRise = useMemo(() => notchGeometry(1, 0).discRise, []);

  /*
   * The band is `PILL_HEIGHT - dip`, and the notch is what makes it short. Measure it
   * here so the Basket button can be sized to the space actually available instead of
   * a flat 40dp that overflows into the crescent.
   */
  const bandHeight = useMemo(() => {
    const geo = saddleGeometry(pillWidth, PILL_HEIGHT, discRise);
    return Math.max(0, PILL_HEIGHT - geo.dip);
  }, [pillWidth, discRise]);
  const ctaHeight = pillCtaHeight(bandHeight);

  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    if (reduceMotionProp !== undefined) return;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((value) => {
        if (alive) setSystemReduced(!!value);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [reduceMotionProp]);
  const reduceMotion = reduceMotionProp ?? systemReduced;

  /* ── the landing bump ──────────────────────────────────────────────────── */
  const pulse = useAnimatedValue(1);
  const previousPulseKey = useRef(pulseKey);

  useEffect(() => {
    if (previousPulseKey.current === pulseKey) return;
    previousPulseKey.current = pulseKey;
    if (reduceMotion) return;
    /*
     * 1 → 1.18 → 1, the Phase 2 landing: the token has just arrived, so the pill
     * takes the hit and rebounds. This replaced a 0.955 *compression* — that shape
     * read as absorbing the item, and the founder asked for the bump instead, which
     * is a different sentence: "it's in".
     *
     * Two springs in sequence rather than one overshooting spring, so the peak is a
     * number we chose (1.18) instead of whatever the physics happened to produce,
     * and the return settles without a second bounce. `overshootClamping` on the way
     * back keeps it from ringing.
     *
     * The light haptic fires here, not on the add press: a tap that travels 600 dp
     * should be felt where it landed.
     */
    if (Platform.OS !== 'web') {
      try {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {
        /* decorative; a buzz must never break a cart update */
      }
    }
    Animated.sequence([
      Animated.spring(pulse, {
        toValue: 1.18,
        damping: MOTION.springSnappy.damping,
        stiffness: MOTION.springSnappy.stiffness,
        mass: MOTION.springSnappy.mass,
        useNativeDriver: true,
      }),
      Animated.spring(pulse, {
        toValue: 1,
        damping: MOTION.springSnappy.damping,
        stiffness: MOTION.springSnappy.stiffness,
        mass: MOTION.springSnappy.mass,
        overshootClamping: true,
        useNativeDriver: true,
      }),
    ]).start();
  }, [pulse, pulseKey, reduceMotion]);

  /* ── puffs for products that left ──────────────────────────────────────── */
  const [puffs, setPuffs] = useState<ThumbnailEntry[]>([]);
  const previousThumbnails = useRef(thumbnails);

  useEffect(() => {
    const before = previousThumbnails.current;
    previousThumbnails.current = thumbnails;
    const nowIds = new Set(thumbnails.map((entry) => entry.productId));
    const gone = before.filter((entry) => !nowIds.has(entry.productId));
    if (gone.length === 0) return;
    setPuffs((current) => {
      /* Never stack two ghosts for one product: a fast tap-tap on minus can remove
         and re-add inside one frame budget. */
      const deduped = current.filter((entry) => !gone.some((g) => g.productId === entry.productId));
      return [...deduped, ...gone];
    });
  }, [thumbnails]);

  const clearPuff = React.useCallback((productId: string) => {
    setPuffs((current) => current.filter((entry) => entry.productId !== productId));
  }, []);

  /* ── entrance / exit ───────────────────────────────────────────────────── */
  const [presence, setPresence] = useState(itemCount > 0 ? 1 : 0);
  const presenceAnim = useAnimatedValue(itemCount > 0 ? 1 : 0);

  useEffect(() => {
    const target = itemCount > 0 ? 1 : 0;
    if (reduceMotion) {
      presenceAnim.setValue(target);
      setPresence(target);
      return;
    }
    Animated.timing(presenceAnim, {
      toValue: target,
      duration: target === 1 ? MOTION.base : MOTION.smooth,
      easing: target === 1 ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setPresence(target);
    });
  }, [itemCount, presenceAnim, reduceMotion]);

  if (!visible || (itemCount <= 0 && presence <= 0)) return null;

  const content = (
    <View style={[styles.content, { transform: [{ scale: pulse }] }]}>
      <View style={styles.left}>
        <View
          /* The disc's ink and glyph are both the status's, never a default:
             a green tick over "Checking…" claims a verified total we do not
             have. See `pillStatusGlyph`. */
          style={[styles.statusDot, { backgroundColor: PILL_STATUS_INK[labels.status] }]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <Ionicons name={pillStatusGlyph(labels.status)} size={12} color={PILL_ACCENT_INK} />
        </View>
        <PillSummary
          countLabel={labels.countLabel}
          statusLabel={labels.statusLabel}
          status={labels.status}
          compact={narrow}
        />
      </View>

      <View style={styles.right}>
        {hideDiscs ? null : (
          <PillThumbnails
            thumbnails={visibleThumbnails}
            /* The count line carries the number; a "+N" chip beside two discs
               was a second, smaller way of saying "6 Items" and cost 25dp. */
            overflow={0}
            puffs={puffs}
            onPuffDone={clearPuff}
            reduceMotion={reduceMotion}
          />
        )}
        <PillTotals totalLabel={totalLabel} verified={verifiedTotal} compact={narrow} />
        <PillCta
          label={labels.ctaLabel}
          a11yLabel={labels.ctaA11yLabel}
          onPress={onPressCta}
          height={ctaHeight}
          compact={narrow}
        />
      </View>
    </View>
  );

  return (
    <Animated.View
      ref={containerRef}
      onLayout={
        Platform.OS === 'web'
          ? (e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0) setMeasuredW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
            }
          : undefined
      }
      style={[
        styles.layer,
        {
          bottom: barHeight + SADDLE_GAP + bottomOffset,
          opacity: presenceAnim,
          transform: [
            { translateY: presenceAnim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            ...(translateY ? [{ translateY }] : []),
          ],
        },
      ]}
      pointerEvents="box-none"
    >
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="summary"
          accessibilityLabel={labels.a11yLabel}
          hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
          style={styles.capsule}
        >
          <PillSaddleShell width={pillWidth} discRise={discRise} contentStyle={styles.bandRow}>
            {content}
          </PillSaddleShell>
        </Pressable>
      ) : (
        <View style={styles.capsule}>
          <PillSaddleShell width={pillWidth} discRise={discRise} contentStyle={styles.bandRow}>
            {content}
          </PillSaddleShell>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: SADDLE_MARGIN,
    right: SADDLE_MARGIN,
    zIndex: 5,
  },
  capsule: {
    height: PILL_HEIGHT,
    justifyContent: 'center',
  },
  bandRow: {
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: '100%',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  statusDot: {
    width: 22,
    height: 22,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    marginLeft: 8,
    gap: 6,
    height: PILL_CTA_HEIGHT,
  },
});

export default StickyCartPill;
