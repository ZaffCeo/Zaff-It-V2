/**
 * The sticky basket pill — a crescent-saddle capsule docked over the ZAFF button.
 *
 * ```text
 *        ╭──────────────────────────────────────────╮   espresso + gold rim
 *        │ ⬤⬤⬤  3 Items        ₹324         ▐Basket→▌│
 *        ╰────────────╮                  ╭──────────╯
 *                     ╰────╭──────────╮──╯              ← the saddle
 *                          │ ∞  ZAFF  │                  (see saddleGeometry)
 *   ───────────────────────┴──────────┴───────────────  ← the dock
 * ```
 *
 * ## What this is, and what it deliberately is not
 *
 * It is a **48dp espresso capsule** carrying three things and nothing else:
 * evidence of what is in the basket (up to three 26dp thumbnails and a count), the
 * money (total, plus the free-delivery state), and the one Gold CTA that opens
 * the basket. Every earlier decoration — a progress panel that turned the pill
 * green at the free-delivery threshold, a travelling sheen, a shimmer — is gone.
 * None of them is in the approved spec, and the green fill in particular made the
 * pill merge with the green promo card above it.
 *
 * ## Why the surface is an SVG path and not a styled View
 *
 * The bottom edge is notched, and React Native has no way to express that on a
 * View: `borderRadius` rounds corners, `clipPath` does not exist, and a punched
 * hole would leave a seam under the rim. So the shell is one `Path` — fill and
 * rim stroke from the same `d` — which means the 1.5dp gold line runs unbroken
 * around the saddle and the capsule ends, exactly like the dock's own rim.
 *
 * The disc paints *over* this pill (it is rendered later in the tree), so the
 * saddle only has to be geometrically right; it does not have to hide anything.
 *
 * ## Propagation of presses
 *
 * The pill sits in a transparent layer that spans the full width. That layer must
 * not swallow taps meant for the bar underneath, so it is `pointerEvents="box-none"`
 * and only the pill's own box accepts touches.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  AccessibilityInfo,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  type ViewInstance,
  View,
} from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { useWindowDimensions } from 'react-native';
import Svg, { LinearGradient as SvgLinearGradient, Path, Stop as SvgStop } from 'react-native-svg';
import { notchGeometry } from '@/core/navigation/notchGeometry';
import {
  FREE_GREEN,
  GOLD_RIM_LOCATIONS,
  GOLD_RIM_STOPS,
  GOLD_SHADOW,
  GOLD_SOLID,
  ESPRESSO,
  ESPRESSO_RAISED,
  ESPRESSO_TOP,
  INK_ON_DARK,
  INK_ON_GOLD,
  PEARL_RING,
} from '@/core/navigation/docks/dockTheme';
import {
  SADDLE_GAP,
  SADDLE_HEIGHT,
  SADDLE_MARGIN,
  buildSaddlePath,
  saddleGeometry,
} from '@/core/navigation/docks/saddleGeometry';
import { Text } from '@/components/LocalizedText';
import { MOTION, RADII, pickProductArt } from '@zaff-it/shared/tokens';
import { THUMBNAIL_LIMIT, type ThumbnailEntry } from '../cartThumbnails';
import { ThumbnailPuff } from './ThumbnailPuff';

/* ─────────────────────────────── palette ─────────────────────────────── */

/**
 * The pill's shell: deep warm espresso, per the approved spec.
 *
 * `#1C1917`, not a navy and not pure black. It has to sit between the pearl dock
 * above it and the gold disc through it without either reading as dirty, and a
 * warm near-black is the only value that does both.
 */
const SHELL = ESPRESSO;
/** The very slightly lifted top edge, so the capsule reads as a solid object. */
const SHELL_TOP = ESPRESSO_TOP;

/** The CTA's warm gold, matched to the disc so the two read as one material. */
const ACCENT = GOLD_SOLID;
/** Ink on the accent. The same espresso as the shell, not black. */
const ACCENT_INK = INK_ON_GOLD;

const TEXT_PRIMARY = INK_ON_DARK;
const TEXT_MUTED = 'rgba(255,255,255,0.62)';
/** The free-delivery tick and its line. Emerald, the app's success colour. */
/* ─────────────────────────────── props ─────────────────────────────── */

export interface StickyCartPillProps {
  /** Sum of quantities, e.g. 2. */
  itemCount: number;
  /** Basket grand total in integer paise. */
  totalPaise: number;
  /** Amount still needed for free delivery, in integer paise. 0 = unlocked. */
  remainingForFreePaise: number;
  /** Basket subtotal in integer paise. Drives the fill. */
  /**
   * Basket subtotal. No longer paints anything — the progress fill it used to
   * size was removed (see the file header). Kept in the contract so the
   * navigator's summary object keeps one shape, and so a future progress
   * treatment has the number it needs without a prop-drilling change.
   */
  subtotalPaise: number;
  /** Free-delivery threshold in integer paise. */
  /** The zone's free-delivery threshold. See `subtotalPaise`. */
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
  reduceMotion?: boolean;
  /**
   * Pop the summary when the item count changes. Driven by the same store value
   * that fires the flight, so the pill and the token land together.
   */
  pulseKey?: number;
  /** Forwarded so the flight layer can measure where the pill actually is. */
  containerRef?: React.RefObject<ViewInstance | null>;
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
const THUMB = 26;

/**
 * Overlap between stacked thumbnails.
 *
 * 13dp, not 10: the stack is the one thing in the row whose width is pure style
 * rather than content, so it is the right place to buy back space. Three discs at
 * 13dp of overlap are 21dp narrower than at 10 — enough for the delivery subline
 * to stop truncating — and they still read as a tucked-in stack rather than as a
 * pile, because 21dp of each 34dp disc stays visible.
 */
const THUMB_OVERLAP = 8;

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
          style={[styles.overflowChip, { marginLeft: thumbnails.length > 0 ? -THUMB_OVERLAP : 0 }]}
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
  const appear = useAnimatedValue(reduceMotion ? 1 : 0);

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

  /*
   * The pill's width is the window minus the dock's own gutters, so the two
   * pieces of chrome share an edge. `useWindowDimensions` rather than `onLayout`
   * because the SVG path is derived from the width: measuring would paint the
   * pill one frame late at the wrong shape, which is visible as a flash on mount
   * and on rotation.
   */
  const { width: windowWidth } = useWindowDimensions();
  const pillWidth = Math.max(0, windowWidth - SADDLE_MARGIN * 2);
  /*
   * Narrow phones get two discs instead of three.
   *
   * Measured, not guessed: at 320dp the pill is 296dp wide, and three 26dp discs
   * plus the count, the total and a 34dp-tall CTA need 274dp of the 272dp inside
   * the side padding — so the count was the thing that got clipped ("3 It…") and
   * the money ran under the ZAFF disc. Dropping the third disc buys back 18dp,
   * and the hidden item is folded into the "+N" chip so the pill still accounts
   * for every product in the basket.
   */
  const compact = pillWidth < 340;
  const maxDiscs = compact ? 2 : 3;
  const visibleThumbnails = thumbnails.slice(0, maxDiscs);
  const hiddenThumbnails = thumbnails.length - visibleThumbnails.length;
  /* How far the disc rises above the dock's top edge — the saddle is cut for it. */
  const discRise = useMemo(() => notchGeometry(1, 0).discRise, []);

  /*
   * The shell.
   *
   * One path: espresso fill plus the 1.5dp metallic rim, both from the same `d`,
   * so the gold line follows the saddle and the capsule ends without a seam. The
   * path is rebuilt only when the pill's width changes — it is a pure function of
   * three numbers.
   *
   * Declared here, above the early return below, because hooks may not run
   * conditionally: the empty-basket return would otherwise skip a `useMemo` on
   * some renders and change the hook order.
   */
  const shellPath = useMemo(
    () => buildSaddlePath(saddleGeometry(pillWidth, SADDLE_HEIGHT, discRise)),
    [pillWidth, discRise],
  );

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

  const pulse = useAnimatedValue(1);
  const previousPulseKey = useRef(pulseKey);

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
    <>
      <Svg
        width={pillWidth}
        height={SADDLE_HEIGHT}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        {/* A very shallow vertical fall: enough to read as a solid object, not
            enough to be a gradient. */}
        <SvgLinearGradient id="pillShell" x1="0" y1="0" x2="0" y2="1">
          <SvgStop offset="0" stopColor={SHELL_TOP} stopOpacity={1} />
          <SvgStop offset="0.55" stopColor={SHELL} stopOpacity={1} />
          <SvgStop offset="1" stopColor={SHELL} stopOpacity={1} />
        </SvgLinearGradient>
        {/* The metallic rim, left → right, exactly as the dock's own trim. */}
        <SvgLinearGradient id="pillRim" x1="0" y1="0" x2="1" y2="0">
          {GOLD_RIM_STOPS.map((color, index) => (
            <SvgStop
              key={color}
              offset={GOLD_RIM_LOCATIONS[index]}
              stopColor={color}
              stopOpacity={1}
            />
          ))}
        </SvgLinearGradient>
        <Path d={shellPath} fill="url(#pillShell)" />
        <Path
          d={shellPath}
          fill="none"
          stroke="url(#pillRim)"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </Svg>

      {/* ── the content ─────────────────────────────────────────────────────
          Two wings with the saddle between them. Nothing is drawn in the middle:
          the ZAFF disc lives there, and any glyph placed under its arc would be
          covered by the button the pill is cradling.
      */}
      <Animated.View style={[styles.row, { transform: [{ scale: pulse }] }]}>
        <View style={styles.wingLeft}>
          <ThumbnailStack
            thumbnails={visibleThumbnails}
            overflow={overflowCount + hiddenThumbnails}
            reduceMotion={reduceMotion}
            puffs={puffs}
            onPuffDone={clearPuff}
          />
          {/*
            Two short lines rather than one long summary.

            The pill is 48dp tall and the ZAFF disc eats the middle ~66dp of it,
            so a single "3 Items • ₹324 • Add ₹22 for free delivery" line cannot
            fit beside the CTA — that is what pushed the count out of the pill in
            the first build. Height is the one dimension this pill has spare: the
            count reads at 13dp, the free-delivery state at 10dp underneath it,
            and the money keeps its own column on the right.
          */}
          <View style={styles.summaryCol}>
            <Text
              style={[styles.count, compact && styles.countCompact]}
              numberOfLines={1}
              allowFontScaling={false}
            >
              {itemCount} {itemsLabel}
            </Text>
            {/*
              On a 320dp phone the pill has no room for a *hint* as well as the
              money: the line is 62dp wide and the thing beside it is a 34dp gold
              button. So the compact pill drops the "still to go" line and keeps
              only the reward — "✓ Free" is 30dp and is the state a customer is
              waiting to see. The remaining amount is still shown, once, in the
              basket sheet and at checkout.
            */}
            {!compact || unlocked ? (
              <Text
                style={[
                  styles.freeLine,
                  compact && styles.freeLineCompact,
                  unlocked && styles.freeLineUnlocked,
                ]}
                numberOfLines={1}
                allowFontScaling={false}
              >
                {unlocked ? `✓ ${deliveryUnlockedLabel}` : deliveryHint}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.wingRight}>
          <Text
            style={[styles.price, compact && styles.priceCompact]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {formatPaise(totalPaise)}
          </Text>

          <Pressable
            onPress={onPressCta}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            /*
             * 34dp of visible gold, 6dp of slop above and below: a 46dp touch
             * target on a 48dp pill. The spec asks for 44dp minimum and the pill
             * is deliberately too slim to give it in layout space, so it is given
             * in hit space instead — the tap never misses, and the pill never
             * grows.
             */
            hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
            style={({ pressed }) => [
              styles.cta,
              compact && styles.ctaCompact,
              pressed && styles.ctaPressed,
            ]}
          >
            <Text style={styles.ctaText} numberOfLines={1} allowFontScaling={false}>
              {ctaLabel}
            </Text>
          </Pressable>
        </View>
      </Animated.View>
    </>
  );

  return (
    <Animated.View
      ref={containerRef}
      style={[
        styles.layer,
        {
          /*
           * The pill floats `SADDLE_GAP` above the dock's top edge, not a clear
           * band above it: the saddle is what separates the two objects now, and
           * the ZAFF disc is what bridges them. See `saddleGeometry`.
           */
          bottom: barHeight + SADDLE_GAP + bottomOffset,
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
      // Full-width layer, but only the pill is touchable —
      // otherwise the gap above the bar is a dead strip.
      pointerEvents="box-none"
    >
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="summary"
          accessibilityLabel={`${summary}. ${unlocked ? deliveryUnlockedLabel : deliveryHint}`}
          style={styles.pill}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.pill}>{content}</View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    /* Shared with the dock: the pill and the bar line up edge to edge. */
    left: SADDLE_MARGIN,
    right: SADDLE_MARGIN,
    // Below the disc in stacking order: the disc must overlap the pill, never
    // the other way round.
    zIndex: 5,
  },
  /**
   * The pressable box. It carries no fill of its own — the SVG path behind it
   * *is* the surface — but it does carry the height, so the whole 48dp capsule
   * (including the ends the saddle does not reach) opens the basket.
   */
  pill: {
    height: SADDLE_HEIGHT,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: '100%',
    /*
     * The content sits in the pill's TOP band, not its middle.
     *
     * The ZAFF disc is cradled into the bottom ~13dp of the pill at its centre,
     * so the middle of the pill is the one place a 34dp CTA and a price cannot
     * both live without a piece of them landing on the button. Pushing the row up
     * by 7dp puts every glyph above the disc's arc — which is why, at 320dp, the
     * free-delivery line used to be sliced in half by the gold circle.
     */
    paddingTop: 2,
    paddingBottom: 12,
    /*
     * 12dp of side padding. The capsule's ends are semicircular, so anything
     * inside the first/last 12dp sits on a curve; this keeps the first thumbnail
     * and the CTA on the flat part of the shell.
     */
    paddingHorizontal: 12,
  },
  /** Left wing: the evidence (thumbnails) then the count. */
  wingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  countCompact: { fontSize: 11 },
  freeLineCompact: { fontSize: 9.5 },
  priceCompact: { fontSize: 12 },
  ctaCompact: { paddingHorizontal: 10 },
  /** The count and the free-delivery state, stacked. */
  summaryCol: {
    marginLeft: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  count: {
    color: TEXT_PRIMARY,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.1,
    // Digits change width as the basket grows; tabular figures stop the count
    // (and the thumbnails beside it) from jittering on every add.
    fontVariant: ['tabular-nums'],
  },
  /** Right wing: the money, then the one action. */
  wingRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    /*
     * A hard gap between the wings.
     *
     * `space-between` only separates them by whatever is left over, and on a
     * 320dp phone that is nearly nothing — the count and the total ended up
     * touching, which reads as one number: "3 Items₹202.00".
     */
    marginLeft: 10,
  },
  /** The total alone: the free-delivery state lives under the item count. */
  price: {
    color: TEXT_PRIMARY,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  freeLine: {
    color: TEXT_MUTED,
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  freeLineUnlocked: {
    color: FREE_GREEN,
  },
  /**
   * The Gold CTA: 34dp tall, capsule ends, warm gold gradient baked into the
   * fill colour (a gradient this small bands visibly on Android, so it is a flat
   * `#FFC700` with a lit top edge instead).
   */
  cta: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: RADII.full,
    backgroundColor: ACCENT,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.7)',
    shadowColor: GOLD_SHADOW,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  ctaPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.96 }],
  },
  ctaText: {
    color: ACCENT_INK,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  /* ── thumbnails ──────────────────────────────────────────────────────── */
  thumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    // The discs never take space from the count.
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
     * A pearl ring, 1.5dp per spec. It is the pill's own shell colour's exact
     * opposite (warm white), which is what makes three 26dp photographs read as
     * separate discs on a near-black capsule instead of as one blurry strip.
     */
    borderWidth: 1.5,
    borderColor: PEARL_RING,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  thumbImage: {
    width: THUMB,
    height: THUMB,
  },
  thumbGlyph: {
    fontSize: 14,
    lineHeight: 18,
  },
  /**
   * "+4". A lifted espresso disc rather than a white one: it is a *count*, not a
   * product, and making it look like another photograph would invite a tap that
   * does nothing.
   */
  overflowChip: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ESPRESSO_RAISED,
    borderWidth: 1.5,
    borderColor: PEARL_RING,
  },
  overflowText: {
    color: INK_ON_DARK,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  /*
   * Zero-width slot for a puff ghost: it occupies no layout, but gives the
   * absolutely positioned ghost an origin at the stack's end.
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
});

export default StickyCartPill;
