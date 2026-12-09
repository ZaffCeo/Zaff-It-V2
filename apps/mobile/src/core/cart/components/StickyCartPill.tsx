/**
 * The sticky cart pill that floats above the navigation bar.
 *
 * ```
 *   ┌────────────────────────────────────────────────┐
 *   │ 2 Items • ₹240      ⬤⬤⬤  +4  ┌───────────────┐│
 *   │ Add ₹59 for Free Delivery    │  Basket →     ││
 *   │                              └───────────────┘│
 *   └────────────────────────────────────────────────┘
 * ```
 *
 * ## What this is, and what it deliberately is not
 *
 * It is a **solid navy capsule** carrying the basket summary, the last few
 * thumbnails, and the Basket CTA. That is the whole of it.
 *
 * An earlier revision treated the pill as a progress bar: a panel slid in from
 * the left as the basket neared the free-delivery threshold, moving through
 * emerald → amber → gold and carrying a shimmer, a travelling sheen and a
 * progress head. Every one of those is gone. None of them is in the reference,
 * and the fill in particular was actively harmful: at full progress the pill's
 * whole body turned green, and because the home screen's promo card above it is
 * also green the two merged into one slab that read as *two stacked pills*. The
 * free-delivery state is now carried by the subline's tick and wording alone,
 * which is what the reference does.
 *
 * The thresholds still exist — `unlocked` is computed from `remainingForFreePaise`
 * and swaps the subline copy. Only the painting is gone.
 *
 * ## Why the row is `flex-start` and the text column is `flexBasis: 'auto'`
 *
 * Two layout bugs, both fixed here and both worth remembering:
 *   - `space-between` distributes *leftover* space into the gaps between
 *     children, so the summary was given 112dp while 108dp sat empty beside it.
 *   - React Native's `flex: 1` is `flex-basis: 0%`, which sizes a column from its
 *     available space rather than from its content, so it truncated instead of
 *     asking for the width it needed. `flexBasis: 'auto'` + `minWidth: 0` sizes
 *     it from the content and lets it shrink only when the row truly runs out.
 *
 * ## Propagation of presses
 *
 * The pill sits in a transparent container that spans the full width. That
 * container must not swallow taps meant for the bar underneath, so it is
 * `pointerEvents="box-none"` and only the pill itself accepts touches. Without
 * that, the 10dp gap above the bar becomes a dead strip.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  AccessibilityInfo,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  type ViewInstance,
  View,
} from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/LocalizedText';
import { MOTION, RADII, pickProductArt } from '@zaff-it/shared/tokens';
import { THUMBNAIL_LIMIT, type ThumbnailEntry } from '../cartThumbnails';
import { ThumbnailPuff } from './ThumbnailPuff';

/* ─────────────────────────────── palette ─────────────────────────────── */

/**
 * Pill shell, sampled from the reference: `rgb(38, 40, 52)`.
 *
 * A deep blue-shifted navy rather than pure black. Pure black on a cream app
 * reads as a hole. The reference's navy also picks up the bar's frosted cool
 * tint, which is what makes the two chrome elements look like one family.
 */
const SHELL = '#262834';
/** The capsule's top edge — a hair lifted, as the reference's fall is. */
const SHELL_TOP = '#2F3140';
/** The foot of the capsule, deeper than the body. */
const SHELL_BOTTOM = '#1F2129';

/**
 * Vertical gap between the pill's bottom edge and the bar's top edge.
 *
 * The reference separates the two capsules by a visible band of page; at 10dp
 * they visually merged. See the `layer` style for the measurement.
 */
const PILL_GAP = 26;

/** The CTA. Brand gold — the only saturated element in the bar's neighbourhood. */
const ACCENT = '#FFC703';
/** Ink on the accent. Warm near-black, never pure black on gold. */
const ACCENT_INK = '#1A1200';

const TEXT_PRIMARY = '#FFFFFF';
const TEXT_MUTED = 'rgba(255,255,255,0.60)';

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
const THUMB = 36;

/**
 * Overlap between stacked thumbnails.
 *
 * 13dp, not 10: the stack is the one thing in the row whose width is pure style
 * rather than content, so it is the right place to buy back space. Three discs at
 * 13dp of overlap are 21dp narrower than at 10 — enough for the delivery subline
 * to stop truncating — and they still read as a tucked-in stack rather than as a
 * pile, because 21dp of each 34dp disc stays visible.
 */
const THUMB_OVERLAP = 12;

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

  /*
   * The sheen.
   *
   * A single light band that crosses the capsule once, from left to right, at the
   * moment a token lands. It is the pill acknowledging the hit — the squash says
   * "I felt that", the sheen says "and it went in". Without it the compression is
   * the only feedback on a 30dp target and reads as a rendering stutter.
   *
   * Runs on the UI thread as a `translateX` on a fixed-width band, so it costs one
   * transform and no layout. It is *not* a repeating animation: a shine that loops
   * is an advertisement, and this pill lives above every product feed in the app.
   *
   * `pulseKey` drives it for the same reason it drives the squash — so the sweep
   * and the landing are one event, not two queued behind each other.
   */
  const sheen = useAnimatedValue(0);
  const previousSheenKey = useRef(pulseKey);
  useEffect(() => {
    if (previousSheenKey.current === pulseKey) return;
    previousSheenKey.current = pulseKey;
    if (reduceMotion) return;
    sheen.setValue(0);
    const anim = Animated.timing(sheen, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    /*
     * Reset to 0 rather than leaving it at 1: the value is reused for the next
     * token, and a sheen parked at the right edge is a permanent highlight on the
     * CTA — which is where it ends up if the animation is interrupted.
     */
    return () => {
      anim.stop();
    };
  }, [pulseKey, reduceMotion, sheen]);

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
      {/*
        The shell's own shading: a subtle top-to-bottom fall from a lifted navy to
        a deeper one, plus a very soft dark at the foot so the capsule reads as a
        solid object rather than a flat rectangle. This is the only decoration on
        the pill and it is *shading*, not an animation — the reference's capsule
        has exactly this kind of vertical fall and nothing else moving on it.
      */}
      <LinearGradient
        pointerEvents="none"
        colors={[SHELL_TOP, SHELL, SHELL_BOTTOM]}
        locations={[0, 0.55, 1]}
        style={[StyleSheet.absoluteFill, { borderRadius: 24 }]}
      />

      {/*
        The sheen band. Above the shell gradient and below the content, so the text
        and CTA stay legible while the light passes under them.

        `pointerEvents="none"` is not optional: the band spans the capsule and would
        otherwise swallow the CTA tap for the 620ms it is on screen — a bug that
        only reproduces when someone taps fast, which is exactly how people add to
        a basket.
      */}
      {!reduceMotion ? (
        <View pointerEvents="none" style={styles.sheenClip}>
          <Animated.View
            style={[
              styles.sheenBand,
              {
                opacity: sheen.interpolate({
                  inputRange: [0, 0.15, 0.85, 1],
                  outputRange: [0, 0.55, 0.55, 0],
                }),
                transform: [
                  {
                    translateX: sheen.interpolate({ inputRange: [0, 1], outputRange: [-140, 420] }),
                  },
                  { rotate: '18deg' },
                ],
              },
            ]}
          />
        </View>
      ) : null}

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
        {
          /*
           * 26, not 10.
           *
           * The reference leaves a clear band of page between the pill's bottom
           * edge and the bar's top edge — measured at 153px of a 1618px tall frame,
           * i.e. ~9.5% of the screen, which is ~29dp on a 385x850 phone. At 10dp
           * the two capsules touched, and since both are pale-on-cream rounded
           * forms the gap read as a seam *inside one doubled object* rather than as
           * space between two. That is what made the dock look duplicated.
           */
          bottom: barHeight + PILL_GAP + bottomOffset,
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
    /*
     * 12dp gutters, not 16.
     *
     * The pill now carries three 34dp discs plus a "+N" chip beside a 95dp CTA,
     * and at a 385dp screen the 16dp gutters left the summary only 112dp — two
     * glyphs short of "7 Items • ₹221". Eight dp of width comes straight back to
     * the text by trimming 4dp off each side, and at this size the pill still
     * reads as inset from the bar's own 16dp edge rather than as full-bleed.
     */
    left: 10,
    right: 10,
    // Below the disc in stacking order: the disc must overlap the pill, never
    // the other way round.
    zIndex: 5,
  },
  pill: {
    backgroundColor: SHELL,
    /*
     * 24, not 20: the reference's pill is a soft capsule rather than a rounded
     * rectangle, and at its 56dp min-height a 24dp radius is what makes the ends
     * read as semicircles. Below ~22 the corners flatten into a card shape and the
     * pill stops looking like a floating object.
     */
    borderRadius: 24,
    paddingVertical: 10,
    // Trimmed from 16/10 to make room for the 34dp discs: the pill's width is the
    // screen minus the section gutter, and it is not a number this file can grow.
    // Every dp taken here is a dp the summary keeps.
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 72,
    justifyContent: 'center',
    // Clips the shell gradient to the pill's own rounded shape.
    // Without this the panel is a rectangle poking past the corners.
    overflow: 'hidden',
  },
  /**
   * Wide enough to cross the pill on a diagonal without its ends appearing, and
   * taller than the pill so the tilt does not cut a corner off it.
   */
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
    fontSize: 11,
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
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.05,
    fontVariant: ['tabular-nums'],
  },
  subline: {
    color: TEXT_MUTED,
    /*
     * 11, sized from the hard measurement rather than by eye.
     *
     * On a 385dp screen the pill is 365dp wide; the disc takes 84dp of the row
     * and the CTA 90dp, which leaves the text column 163dp. "✓ Free delivery
     * unlocked" at the previous 12px needs 167.8dp — an 14.8dp deficit that
     * truncated the line to "Free delivery unloc…". At 11px the same string needs
     * ~154dp and fits with room to spare.
     *
     * Shrinking the type is the honest fix here: the alternatives were dropping
     * the ✓ (loses the state cue), shortening the copy (the founder's copy is
     * fixed), or clipping a thumbnail (loses an item from the receipt).
     */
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
    paddingHorizontal: 10,
    height: 50,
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
    letterSpacing: 0.1,
  },
  /*
   * Sheen. The clip is the capsule's own rounded box, so the band may travel
   * further than the pill and still never paint outside it.
   */
  sheenClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: 24,
    overflow: 'hidden',
  },
  sheenBand: {
    position: 'absolute',
    top: -24,
    bottom: -24,
    width: 64,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
});

export default StickyCartPill;
