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
import { AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { MOTION, RADII, pickProductArt } from '@zaff-it/shared/tokens';
import { THUMBNAIL_LIMIT, type ThumbnailEntry } from './cartThumbnails';
import { ThumbnailPuff } from './ThumbnailPuff';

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
   * Dock animation, owned by the bar. Passed in rather than computed here so the
   * pill and the dock share one clock and cannot drift apart mid-gesture. It is
   * a translation only: the pill docks behind the dock rather than fading out,
   * so the basket survives the gesture.
   */
  translateY?: Animated.AnimatedInterpolation<number> | Animated.Value;
  /**
   * The most recently touched products, newest first, at most three.
   *
   * Resolved by the caller from the *basket* (see `cartThumbnails.ts`): the pill
   * never decides membership, it only draws what the basket says is there and in
   * what order. An empty array leaves the layout exactly as it was before this
   * feature, so a basket of products with no thumbnails still looks right.
   */
  thumbnails?: readonly ThumbnailEntry[];
  /**
   * Unique products that do not fit in the three discs, rendered as "+N".
   *
   * The pill does not derive this itself: it receives the basket already
   * resolved (`resolveThumbnailTrack`), so the discs, the chip and the item count
   * are all cut from the same snapshot and cannot disagree mid-render.
   */
  overflowCount?: number;
}

/* ────────────────────────────── thumbnails ────────────────────────────── */

/**
 * Diameter of one thumbnail.
 *
 * 34dp, up from 30. At 30 the discs read as bullet points next to the summary;
 * the reference treats them as the visual evidence of what is in the basket, and
 * evidence has to be legible. 34 still fits three discs plus an overflow chip
 * inside the pill's 56dp min-height with the ring, and it is the size at which a
 * product photo is recognisable rather than a coloured dot.
 */
const THUMB = 34;

/**
 * Overlap between stacked thumbnails.
 *
 * 13dp, not 10: the stack is the one thing in the row whose width is pure style
 * rather than content, so it is the right place to buy back space. Three discs at
 * 13dp of overlap are 21dp narrower than at 10 — enough for the delivery subline
 * to stop truncating — and they still read as a tucked-in stack rather than as a
 * pile, because 21dp of each 34dp disc stays visible.
 */
const THUMB_OVERLAP = 13;

/**
 * The newest thumbnail rides the rightmost slot and the stack grows leftwards.
 * That direction is what makes the enter/exit motion read correctly: a new item
 * arrives from the side the basket is on (the CTA), and the oldest leaves off
 * the far edge — away from the text, which it must never collide with.
 */
function ThumbnailStack({
  thumbnails,
  overflow,
  reduceMotion,
  puffs,
  onPuffDone,
}: {
  thumbnails: readonly ThumbnailEntry[];
  /** Unique products that do not fit in the three discs. 0 hides the chip. */
  overflow: number;
  reduceMotion: boolean;
  /** Products that just left the basket, still playing their puff. */
  puffs: readonly ThumbnailEntry[];
  onPuffDone: (productId: string) => void;
}): React.ReactElement | null {
  /*
   * Each slot owns its own enter animation. Keyed by product id, so:
   *   - a *new* product mounts a fresh row (and therefore animates in),
   *   - an existing product that merely changed position is the same element
   *     and only its transform moves — no flicker, no second entrance.
   *
   * This is the whole reason the list is keyed by id and never by index: with
   * index keys adding a product would re-key the entire row and every thumbnail
   * would replay its entrance.
   */
  if (thumbnails.length === 0 && puffs.length === 0) return null;

  return (
    <View style={styles.thumbRow} pointerEvents="none">
      {thumbnails.map((entry, index) => (
        <Thumbnail
          key={entry.productId}
          entry={entry}
          index={index}
          total={thumbnails.length}
          reduceMotion={reduceMotion}
        />
      ))}

      {/*
        The overflow chip. It sits at the *end* of the stack, behind the newest
        discs, because it is the "and the rest" note rather than a product in its
        own right. Counted in unique products, never quantity (see
        `resolveThumbnailTrack`): three discs and a "+4" must mean seven different
        things, or the chip contradicts the discs beside it.
      */}
      {overflow > 0 ? (
        <View
          style={[
            styles.overflowChip,
            { marginLeft: thumbnails.length > 0 ? -THUMB_OVERLAP : 0 },
          ]}
        >
          <Text style={styles.overflowText} allowFontScaling={false}>
            +{overflow > 99 ? '99' : overflow}
          </Text>
        </View>
      ) : null}

      {/*
        Ghosts for products that just left. They are *not* in the row's flow —
        each is absolutely positioned over the slot it used to occupy, so the
        remaining thumbnails close the gap immediately (that closing slash is what
        sells the removal) while the ghost puffs out on top of the new layout.
      */}
      {puffs.map((entry) => (
        <View key={`puff-${entry.productId}`} style={styles.puffSlot}>
          <ThumbnailPuff
            entry={entry}
            reduceMotion={reduceMotion}
            onDone={() => onPuffDone(entry.productId)}
          />
        </View>
      ))}
    </View>
  );
}

function Thumbnail({
  entry,
  index,
  total,
  reduceMotion,
}: {
  entry: ThumbnailEntry;
  index: number;
  total: number;
  reduceMotion: boolean;
}): React.ReactElement {
  const appear = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    Animated.spring(appear, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      useNativeDriver: true,
    }).start();
    return () => appear.stopAnimation();
  }, [appear, reduceMotion]);

  /*
   * A new thumbnail arrives from *under the CTA*: it scales up from 0.6 and
   * slides in from the right, which is the direction a token just flew. It is
   * not a fade alone — a fade would look like the pill re-rendering rather than
   * a product arriving.
   */
  const scale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const translateX = appear.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });

  /*
   * Fallback art. Most of the catalogue has no image, so the fallback is the
   * *same* emoji art the product card renders (`pickProductArt`) — the thumbnail
   * then matches the tile the user just tapped instead of showing a generic
   * placeholder, and one product can never look like two different things on the
   * same screen.
   */
  return (
    <Animated.View
      style={[
        styles.thumb,
        {
          marginLeft: index === 0 ? 0 : -THUMB_OVERLAP,
          // Newer slots sit above older ones, so the newest image is never
          // clipped by the stack — it is the one the eye should land on.
          zIndex: total - index,
          opacity: reduceMotion ? 1 : appear,
          transform: [{ scale }, { translateX }],
        },
      ]}
    >
      {entry.imageUrl ? (
        <Image source={{ uri: entry.imageUrl }} style={styles.thumbImage} resizeMode="cover" />
      ) : (
        <Text style={styles.thumbGlyph} allowFontScaling={false}>
          {pickProductArt(entry.name)}
        </Text>
      )}
    </Animated.View>
  );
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
  thumbnails = [],
  overflowCount = 0,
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

  /*
   * Landing response.
   *
   * When a token lands, the pill *compresses* and springs back — it is the thing
   * that was hit. That is why this is a squash (scale down) rather than a pop
   * (scale up): a pop reads as the pill celebrating, a compression reads as the
   * pill absorbing the item, which is the story the flight tells.
   *
   * Driven by `pulseKey`, which the navigator bumps on every basket mutation, so
   * the landing is simultaneous with the count change rather than queued behind
   * it. 180–250ms per the brief: `springSnappy` settles in ~200ms.
   *
   * The `pulseKey` guard matters: this effect also runs on the first render and
   * on every reduce-motion change, and neither should squash the pill.
   */
  useEffect(() => {
    if (previousPulseKey.current === pulseKey) return;
    previousPulseKey.current = pulseKey;
    if (reduceMotion) return;
    pulse.setValue(0.955);
    Animated.spring(pulse, {
      toValue: 1,
      damping: MOTION.springSnappy.damping,
      stiffness: MOTION.springSnappy.stiffness,
      mass: MOTION.springSnappy.mass,
      overshootClamping: true,
      useNativeDriver: true,
    }).start();
  }, [pulse, pulseKey, reduceMotion]);

  /*
   * The sheen: a soft diagonal highlight that travels across the pill's face.
   *
   * This is the "glass" cue on the pill itself — the pill is charcoal or emerald,
   * not glass, so it borrows the language from the bar: a band of light crossing a
   * surface reads as a reflective plane rather than as a flat fill.
   *
   * It runs *always*, not only while filling: unlike the progress shimmer (which
   * stops at the threshold because a finished bar has nothing to advertise), this
   * is what the surface is made of. It is slow — 4.2s a pass, with a long rest
   * between — because a highlight that crosses too often becomes a loading state.
   */
  const sheen = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      sheen.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sheen, {
          toValue: 1,
          duration: 4200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        // Rest well outside the pill before the next pass.
        Animated.timing(sheen, {
          toValue: 1,
          duration: 2600,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, sheen]);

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

  /*
   * Puff ghosts. A product that leaves the basket is remembered here for the
   * duration of its animation — it is no longer in `thumbnails`, because the
   * basket no longer has it, so the ghost needs its own copy of the data.
   *
   * Only removals *from the visible track* are recorded: a product that was
   * never shown (a fourth item, or a line removed from inside the basket screen)
   * has no thumbnail to puff, and inventing one would animate something the user
   * cannot see disappear.
   *
   * The rule from the brief is enforced here and nowhere else: a quantity change
   * that leaves the line in the basket does not remove it from `thumbnails`, so
   * nothing puffs. Only quantity 1 → 0 drops the id from the basket, which is the
   * only event that reaches this diff.
   */
  const [puffs, setPuffs] = React.useState<ThumbnailEntry[]>([]);
  const previousThumbnails = useRef(thumbnails);

  useEffect(() => {
    const before = previousThumbnails.current;
    previousThumbnails.current = thumbnails;

    const nowIds = new Set(thumbnails.map((entry) => entry.productId));
    const gone = before.filter((entry) => !nowIds.has(entry.productId));
    if (gone.length === 0) return;

    setPuffs((current) => {
      // Never stack two ghosts for the same product: a fast tap-tap on minus can
      // remove and re-add inside one frame budget.
      const deduped = current.filter((entry) => !gone.some((g) => g.productId === entry.productId));
      return [...deduped, ...gone];
    });
  }, [thumbnails]);

  const clearPuff = React.useCallback((productId: string) => {
    setPuffs((current) => current.filter((entry) => entry.productId !== productId));
  }, []);

  /*
   * Entrance and exit.
   *
   * The pill does not mount and unmount on an empty basket — it stays mounted so
   * it can animate *out*. A hard unmount is a pop: the basket empties and the
   * pill is simply gone between frames, with no story about where it went.
   *
   * `presence` runs 0 → 1 on the first product and back to 0 when the last one
   * leaves; only after the exit completes is the pill allowed to render nothing.
   * The slide is 24dp — enough to read as movement, short enough that the pill
   * never looks like it flew in from off-screen.
   */
  const [presence, setPresence] = React.useState(itemCount > 0 ? 1 : 0);
  const presenceAnim = useRef(new Animated.Value(itemCount > 0 ? 1 : 0)).current;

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

      {/*
        The sheen band. Drawn over the fill and under the content so it can never
        wash out the summary text or the CTA. It is a 40%-white band with
        transparent borders, i.e. a soft stripe with feathered edges rather than a
        hard one — a hard-edged highlight looks like a rendering artefact.
      */}
      {!reduceMotion ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sheen,
            {
              transform: [
                { translateX: sheen.interpolate({ inputRange: [0, 1], outputRange: [-220, 520] }) },
                // The tilt is what makes it read as a reflection rather than a
                // wipe: it leans the way light would fall across a curved sheet.
                { rotate: '-18deg' },
              ],
            },
          ]}
        />
      ) : null}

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
          {/*
            The unlocked state carries a check, matching the reference. It is a
            glyph rather than an icon component so it inherits the subline's own
            font metrics and baseline — an 11.5px Ionicons would sit visibly high
            next to this text.
          */}
          <Text
            style={[styles.subline, unlocked && styles.sublineUnlocked]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {unlocked ? <Text style={styles.check}>✓ </Text> : null}
            {unlocked ? deliveryUnlockedLabel : deliveryHint}
          </Text>
        </View>

        {/*
          Thumbnails sit to the RIGHT of the text and immediately before the CTA.
          Two reasons for that position and not the left edge:
            - the summary ("3 Items • ₹269") is the pill's primary read and must
              not move; the text column keeps the same start edge it always had.
            - the stack is a receipt of what is being added, so it belongs next to
              the button that does the adding — the same side the flying token
              arrives from.
          The row is `space-between`, so the stack simply takes its 3×21dp out of
          the middle; the text column shrinks instead of the stack overflowing.
        */}
        <ThumbnailStack
          thumbnails={thumbnails}
          overflow={overflowCount}
          reduceMotion={reduceMotion}
          puffs={puffs}
          onPuffDone={clearPuff}
        />
        <Pressable
          onPress={onPressCta}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          hitSlop={8}
          style={({ pressed }) => [
            styles.cta,
            Platform.OS === 'web' && styles.ctaWeb,
            pressed && styles.ctaPressed,
          ]}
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
        {
          bottom: barHeight + 10 + bottomOffset,
          /*
           * Two transforms, composed: `presence`'s entrance slide (owned here,
           * because only the pill knows whether it just appeared) and the bar's
           * `translateY` (owned by the bar, because it shares the dock's clock).
           * They cannot be merged into one value — the entrance happens once per
           * basket, the dock moves on every scroll — so the order is fixed:
           * park, then slide in.
           */
          opacity: presenceAnim,
          transform: [
            { translateY: presenceAnim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            ...(translateY ? [{ translateY }] : []),
          ],
        },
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
    /*
     * 12dp gutters, not 16.
     *
     * The pill now carries three 34dp discs plus a "+N" chip beside a 95dp CTA,
     * and at a 385dp screen the 16dp gutters left the summary only 112dp — two
     * glyphs short of "7 Items • ₹221". Eight dp of width comes straight back to
     * the text by trimming 4dp off each side, and at this size the pill still
     * reads as inset from the bar's own 16dp edge rather than as full-bleed.
     */
    left: 12,
    right: 12,
    // Below the disc in stacking order: the disc must overlap the pill, never
    // the other way round.
    zIndex: 5,
  },
  pill: {
    backgroundColor: SHELL,
    borderRadius: 20,
    paddingVertical: 10,
    // Trimmed from 16/10 to make room for the 34dp discs: the pill's width is the
    // screen minus the section gutter, and it is not a number this file can grow.
    // Every dp taken here is a dp the summary keeps.
    paddingLeft: 14,
    paddingRight: 8,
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
  /** Same reason, for the CTA's gold bloom. */
  ctaWeb: {
    boxShadow: '0 0 18px rgba(255,199,3,0.55)',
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
    /**
     * No `justifyContent` and no gaps: the three children are laid out in order
     * and the text column is the only flexible one, so it absorbs everything the
     * fixed-width children leave.
     *
     * The earlier `space-between` was the bug. It divided the row's *leftover*
     * space into the gaps between children — so the summary was sized from its
     * own basis and 108dp of empty gap sat beside it, which is why "7 Items •
     * ₹221" clipped to "7 Items • ₹2…" with room to spare on the same line.
     */
    justifyContent: 'flex-start',
  },
  /**
   * Wide enough to cross the pill on a diagonal without its ends appearing, and
   * taller than the pill so the tilt does not cut a corner off it.
   */
  sheen: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 120,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderLeftWidth: 40,
    borderRightWidth: 40,
    borderColor: 'transparent',
  },
  /*
   * The stack. Fixed height, no flex: three 34dp discs must not stretch the pill
   * past its 56dp min-height, and the row is centre-aligned so they sit on the
   * same optical line as the summary text.
   */
  thumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    // 8dp is enough separation from the CTA without costing the summary a glyph.
    marginRight: 8,
    // Fixed width: the discs never take space from the summary.
    flexShrink: 0,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    /*
     * A bright white ring, not a tint of the shell.
     *
     * The shell colour works while the pill is charcoal, but the pill's fill is
     * not always charcoal — it becomes emerald when free delivery unlocks. A ring
     * in the shell colour then draws a hard dark outline around every disc on a
     * green pill, which is what the first attempt did.
     *
     * Solid white is the reference's treatment and it is also the more robust
     * one: the pill's own fill is always dark enough (charcoal, or the darkened
     * progress bands) that a white ring reads as an edge on every background the
     * pill can take, and it makes the discs pop the way evidence should.
     */
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  thumbImage: {
    width: THUMB,
    height: THUMB,
  },
  thumbGlyph: {
    // Big enough to read at 34dp; the emoji carries no padding of its own.
    fontSize: 18,
    lineHeight: 22,
  },
  /**
   * "+4". Shell-coloured rather than white: it is a *count*, not a product, and
   * making it look like another disc would invite a tap that does nothing. The
   * white ring it inherits from `thumb` keeps it inside the stack's language.
   */
  overflowChip: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2F38',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  overflowText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  /*
   * Zero-width slot for a puff ghost. It occupies no layout at all — the row is
   * already re-laid out without the removed product — but gives the absolutely
   * positioned ghost an origin at the stack's end, which is where the removed
   * item always was (removals can only come from the visible stack).
   */
  puffSlot: {
    position: 'absolute',
    right: 0,
    width: 0,
    height: THUMB,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: THUMBNAIL_LIMIT + 2,
  },
  textCol: {
    /**
     * The summary is the primary read: it takes the row's leftover width and
     * nothing else does. The disc stack beside it is a fixed size, so the two can
     * never compete for the same pixels.
     */
    /**
     * `flexBasis: 'auto'` is the load-bearing part.
     *
     * RN's `flex: 1` expands to `flex-basis: 0%`, which sizes the child from zero
     * and then distributes leftover space — so the column was allocated a share of
     * the row, not of the text. With `auto` it claims its content width first and
     * `flexGrow` tops it up, which is what lets it use the whole run up to the
     * discs.
     */
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    // Must be 0 or flexbox refuses to shrink the column below its content width.
    minWidth: 0,
    paddingRight: 10,
  },
  summary: {
    color: TEXT_PRIMARY,
    // 13.5 rather than 14: the line is "N Items • ₹X" and it has to fit beside
    // three 34dp discs and a 150dp CTA at 385dp of width. At 14 the total clipped
    // on the reference's own figures ("7 Items • ₹530"); 13.5 fits it whole,
    // which is the only thing that matters for a number the user is reading.
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.05,
    fontVariant: ['tabular-nums'],
  },
  subline: {
    color: TEXT_MUTED,
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
  },
  sublineUnlocked: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  /** The tick on the unlocked line. Bright emerald — the app's success colour. */
  check: {
    color: '#3DDC84',
    fontWeight: '900',
  },
  cta: {
    backgroundColor: ACCENT,
    borderRadius: RADII.full,
    /**
     * 11dp, down from 18 in the original design.
     *
     * The CTA's box is the last place in this row that is pure padding rather than
     * information. On a 385dp screen every dp spent here is a dp the delivery
     * subline loses, and the subline is the line that tells the customer how much
     * more to add. The label keeps its own 44dp touch height, so nothing about
     * targetability changes.
     */
    paddingHorizontal: 11,
    height: 40,
    // Fixed: the CTA's width must not be negotiated with the text beside it.
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    /*
     * The gold bloom. The reference's CTA does not sit flat on the pill — it
     * throws its own colour, which is what makes it read as the one lit control
     * on an otherwise matte surface. Same-hue shadow, not black: a dark shadow
     * would drop it into the pill, a gold one lifts it off.
     */
    shadowColor: ACCENT,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 12,
    elevation: 8,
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
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
});

export default StickyCartPill;
