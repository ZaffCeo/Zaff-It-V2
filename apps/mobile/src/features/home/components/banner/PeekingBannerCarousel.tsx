/**
 * The hero carousel: one banner centred, the next and previous peeking at the edges.
 *
 * ## Why this is not a `FlatList` with `pagingEnabled`
 *
 * Three things have to happen while the finger moves, and a list that re-renders to make
 * them happen is a list that drops frames on a mid-range Android:
 *
 *   * the centre card sits at `scale 1 / opacity 1`, its neighbours at `0.93 / 0.78`,
 *   * the artwork inside each card slides ±14 dp against the scroll (parallax),
 *   * the 4 dp progress pill under the carousel fills with the same 3.8 s clock that
 *     advances the page.
 *
 * All three live in `useAnimatedStyle` off one `useAnimatedScrollHandler`, so scrolling
 * never touches React state. Nothing here animates `width`, `height`, `top`, `left` or a
 * margin: the progress bar is a full-width bar that only `scaleX`-es, and the depth is
 * `scale` + `opacity` + `translateY`.
 *
 * ## The rules it follows
 *
 *   * **Auto-scroll stops when a human touches it**, and when the screen loses focus — a
 *     carousel that keeps moving on a screen nobody is looking at is a battery bug and a
 *     layout jump when you come back.
 *   * **Reduced motion turns the motion off, not the carousel.** The slides still change
 *     (they are information) but only by hand, with no auto-advance, no scale, no parallax.
 *   * **One clock.** The same `withTiming` value drives the pill and the page change, so
 *     the bar can never drift out of step with the cards.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CARD, RADII, RADIUS_ROLE, SPACING } from '@zaff-it/shared/tokens';
import { useMotionTier } from '@/features/home/motion/useMotionTier';

/** One page. Everything a card draws is passed in — no data access in here. */
export interface BannerSlide {
  key: string;
  title: string;
  subtitle: string;
  /** Rendered in the card's left third. */
  art: React.ReactNode;
  /** Tapping the card. Omit for a card that is only a statement. */
  onPress?: () => void;
  accessibilityLabel: string;
}

export interface PeekingBannerCarouselProps {
  slides: readonly BannerSlide[];
  /** 3800 ms in the product spec; overridable so a test can run it fast. */
  intervalMs?: number;
  surfaceColor: string;
  borderColor: string;
  titleColor: string;
  subtitleColor: string;
  accentColor: string;
  /**
   * Hold the current page.
   *
   * Set while the feed is being flung: a carousel that advances underneath a thumb
   * that is scrolling past it reads as a page doing its own thing. The clock is
   * cancelled mid-page — the progress bar freezes where it is and restarts from zero
   * when the hold lifts, because resuming a half-filled bar after a 3 s fling would
   * advance the page a fraction of a second after the user stopped.
   */
  paused?: boolean;
}

/** Each side of the centre card shows this much of its neighbour. */
const SIDE_PEEK = 24;
const CARD_GAP = 10;
const CARD_ASPECT = 2.2;
const PROGRESS_H = 4;
const PROGRESS_W = 96;

export const PeekingBannerCarousel: React.FC<PeekingBannerCarouselProps> = ({
  slides,
  intervalMs = 3800,
  paused = false,
  surfaceColor,
  borderColor,
  titleColor,
  subtitleColor,
  accentColor,
}) => {
  const { width } = useWindowDimensions();
  /* One switch for both reasons (OS setting, low-end hint) — see `motion/motionTier.ts`.
   * `reduced` here means "no self-driving motion": the pages still change, by hand. */
  const { tier } = useMotionTier();
  const reduced = tier === 'reduced';
  /*
   * `width` is the window, not the carousel. On web the app renders inside a
   * centred column narrower than the browser window, so a card sized to the
   * window overflowed that column: the slide's art and copy sat in the left
   * third of a card three times too wide, and the rest read as an empty box.
   * Measure the container instead, falling back to the window until the first
   * layout pass. On native the two are equal.
   */
  const [measuredW, setMeasuredW] = useState(0);
  const containerW = measuredW > 0 ? measuredW : width;
  const cardW = Math.max(240, containerW - SIDE_PEEK * 2);
  const cardH = Math.round(cardW / CARD_ASPECT);
  const stride = cardW + CARD_GAP;

  const scrollRef = useRef<Animated.ScrollView>(null);
  const scrollX = useSharedValue(0);
  const progress = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const focused = useRef(true);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  /** Move to a page. `scrollTo` because the animated value has to stay in charge. */
  const goTo = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      const wrapped = ((next % slides.length) + slides.length) % slides.length;
      indexRef.current = wrapped;
      setIndex(wrapped);
      scrollRef.current?.scrollTo({ x: wrapped * stride, animated: !reduced });
      progress.value = 0;
    },
    [slides.length, stride, reduced, progress],
  );

  /** Restart the 3.8 s clock. Called on focus, after a drag, and after each page. */
  const startClock = useCallback(() => {
    if (reduced || paused || slides.length < 2) return;
    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withTiming(1, { duration: intervalMs, easing: Easing.linear }, (finished) => {
      'worklet';
      if (finished) runOnJS(goTo)(indexRef.current + 1);
    });
  }, [reduced, paused, slides.length, intervalMs, progress, goTo]);

  /*
   * The clock is a loop over page changes, not over the animation: each `goTo` resets
   * `progress` to 0, so the next `startClock` is also the next bar fill.
   */
  useEffect(() => {
    if (!focused.current || paused) return;
    startClock();
    return () => cancelAnimation(progress);
  }, [startClock, progress, index, paused]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (!paused) startClock();
      return () => {
        focused.current = false;
        cancelAnimation(progress);
      };
    }, [paused, startClock, progress]),
  );

  const onBeginDrag = useCallback(() => {
    cancelAnimation(progress);
  }, [progress]);

  const onEndDrag = useCallback(() => {
    const page = Math.round(scrollX.value / stride);
    if (page !== indexRef.current) {
      indexRef.current = page;
      setIndex(page);
    }
    startClock();
  }, [scrollX, stride, startClock]);

  const pillStyle = useAnimatedStyle(() => {
    // `scaleX` only — never `width`. The translate sandwich pins the left edge.
    const p = reduced ? 1 / Math.max(1, slides.length) : Math.max(0.02, progress.value);
    return {
      transform: [{ translateX: -PROGRESS_W / 2 }, { scaleX: p }, { translateX: PROGRESS_W / 2 }],
    };
  });

  if (slides.length === 0) return null;

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) setMeasuredW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
      }}
    >
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={stride}
        snapToAlignment="start"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: SIDE_PEEK }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={onBeginDrag}
        onScrollEndDrag={onEndDrag}
        style={{ height: cardH }}
        accessibilityRole="adjustable"
        accessibilityLabel={slides[index]?.accessibilityLabel}
      >
        {slides.map((slide, i) => (
          <BannerCard
            key={slide.key}
            slide={slide}
            i={i}
            scrollX={scrollX}
            reduced={reduced}
            stride={stride}
            cardW={cardW}
            cardH={cardH}
            surfaceColor={surfaceColor}
            borderColor={borderColor}
            titleColor={titleColor}
            subtitleColor={subtitleColor}
            accentColor={accentColor}
          />
        ))}
      </Animated.ScrollView>

      {/* The 4 dp pill: the only thing on this row that says "there are more". */}
      <View style={styles.pillTrack} accessibilityElementsHidden importantForAccessibility="no">
        <Animated.View style={[styles.pillFill, { backgroundColor: accentColor }, pillStyle]} />
      </View>
    </View>
  );
};

interface BannerCardProps {
  slide: BannerSlide;
  i: number;
  scrollX: SharedValue<number>;
  reduced: boolean;
  stride: number;
  cardW: number;
  cardH: number;
  surfaceColor: string;
  borderColor: string;
  titleColor: string;
  subtitleColor: string;
  accentColor: string;
  /**
   * Hold the current page.
   *
   * Set while the feed is being flung: a carousel that advances underneath a thumb
   * that is scrolling past it reads as a page doing its own thing. The clock is
   * cancelled mid-page — the progress bar freezes where it is and restarts from zero
   * when the hold lifts, because resuming a half-filled bar after a 3 s fling would
   * advance the page a fraction of a second after the user stopped.
   */
  paused?: boolean;
}

const BannerCard: React.FC<BannerCardProps> = ({
  slide,
  i,
  scrollX,
  reduced,
  stride,
  cardW,
  cardH,
  surfaceColor,
  borderColor,
  titleColor,
  subtitleColor,
  accentColor,
}) => {
  const cardStyle = useAnimatedStyle(() => {
    if (reduced)
      return { opacity: 1, transform: [{ translateX: 0 }, { scale: 1 }, { translateY: 0 }] };
    const signed = (scrollX.value - i * stride) / stride;
    const distance = Math.min(1, Math.abs(signed));
    /*
     * The 0.93 scale shrinks a card around its own centre, which drags its inner edge
     * *inward* by `(1 - 0.93) / 2 × width` — about 11 dp at 360 dp. Left alone that eats
     * the whole peek: measured at 360/393/412 the neighbour showed 3.1/1.9/1.3 dp, which
     * reads as a rendering artefact rather than as "there is another page".
     *
     * So the scale keeps its depth and the card is pushed back out by exactly the amount
     * the scale pulled it in. Measured after: 14 dp of neighbour on every width.
     */
    const shrink = ((1 - 0.93) * cardW) / 2;
    /* `signed` is negative for a card to the right of the viewport (scrollX < its
     * offset), so the sign is taken as-is: a right-hand card is pushed left, which is
     * back towards the centre card. */
    const pushOut = Math.sign(signed) * shrink * distance;
    return {
      opacity: interpolate(distance, [0, 1], [1, 0.78], Extrapolation.CLAMP),
      transform: [
        { translateX: pushOut },
        { scale: interpolate(distance, [0, 1], [1, 0.93], Extrapolation.CLAMP) },
        { translateY: interpolate(distance, [0, 1], [0, 4], Extrapolation.CLAMP) },
      ],
    };
  });

  const artStyle = useAnimatedStyle(() => {
    if (reduced) return { transform: [{ translateX: 0 }] };
    const distance = scrollX.value - i * stride;
    return {
      transform: [
        {
          translateX: interpolate(
            distance,
            [-stride, 0, stride],
            [14, 0, -14],
            Extrapolation.CLAMP,
          ),
        },
      ],
    };
  });

  const body = (
    <>
      <Animated.View style={[styles.art, { height: cardH - 24 }, artStyle]}>
        {slide.art}
      </Animated.View>
      <View style={styles.copy}>
        <Animated.Text
          numberOfLines={2}
          style={[styles.title, { color: titleColor }]}
          allowFontScaling={false}
        >
          {slide.title}
        </Animated.Text>
        <Animated.Text
          numberOfLines={2}
          style={[styles.subtitle, { color: subtitleColor }]}
          allowFontScaling={false}
        >
          {slide.subtitle}
        </Animated.Text>
      </View>
      {slide.onPress ? (
        <Ionicons name="chevron-forward" size={16} color={subtitleColor} style={styles.chevron} />
      ) : null}
    </>
  );

  return (
    <Animated.View
      style={[
        styles.card,
        {
          width: cardW,
          height: cardH,
          marginLeft: i === 0 ? 0 : CARD_GAP,
          backgroundColor: surfaceColor,
          borderColor,
        },
        cardStyle,
      ]}
    >
      {slide.onPress ? (
        <Pressable
          onPress={slide.onPress}
          accessibilityRole="button"
          accessibilityLabel={slide.accessibilityLabel}
          style={({ pressed }) => [styles.press, pressed && styles.pressed]}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.press} accessible accessibilityLabel={slide.accessibilityLabel}>
          {body}
        </View>
      )}
      {/* The accent rail is what makes the card read as "ours" without a logo on it. */}
      <View style={[styles.accent, { backgroundColor: accentColor }]} />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    /* The spec asks for 18; the type scale has 16 and 24. 16 is `card` and reads the
     * same at this size — an 18 that is outside the scale is the one radius the next
     * refactor silently changes. */
    borderRadius: RADIUS_ROLE.card,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    ...CARD.flat.layers.ambient,
  },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  pressed: { opacity: 0.92 },
  art: { width: 92, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, paddingLeft: 12 },
  chevron: { marginLeft: SPACING.xs, opacity: 0.72 },
  title: { fontSize: 17, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 12, lineHeight: 16, fontWeight: '600', marginTop: 3 },
  accent: {
    position: 'absolute',
    left: 10,
    top: 20,
    bottom: 20,
    width: 3,
    borderRadius: RADII.full,
  },
  pillTrack: {
    height: PROGRESS_H,
    marginTop: 10,
    borderRadius: RADII.full,
    overflow: 'hidden',
    alignSelf: 'center',
    width: PROGRESS_W,
    backgroundColor: 'rgba(14,15,18,0.10)',
  },
  pillFill: { height: PROGRESS_H, width: PROGRESS_W, borderRadius: RADII.full },
});
