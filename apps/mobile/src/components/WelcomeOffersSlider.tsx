import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type AppStateStatus,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BRAND_COLORS, RADII, SPACING } from '@zaff-it/shared/tokens';
import {
  WELCOME_AUTOSLIDE_MS,
  WELCOME_BANNER_SIZE,
  WELCOME_OFFERS,
  type WelcomeOfferId,
} from './welcomeOffersConfig';

/**
 * Welcome offer slider.
 *
 * Three first-order offers, one visible at a time, auto-advancing every 4s and
 * swiping horizontally. Exactly one offer can be selected; selecting does not
 * apply a discount — it only sets the code that checkout will send to
 * `cart-preview` / `checkout-create-order`, which stay the authority on
 * eligibility, minimums, and duplicate redemption.
 *
 * ## Why it is built on a paging ScrollView rather than a timer-driven animation
 *
 * A hand-driven `Animated.timing` that translates one absolutely-positioned
 * slide can look identical when it works, but it fights the user: a drag has to
 * be synthesised into the animation's next keyframe, and any dropped frame puts
 * the visible card and the logical index out of sync.
 *
 * A horizontal `ScrollView` with `pagingEnabled` gives real momentum scrolling
 * and native snapping for free. The auto-advance is then just
 * `scrollTo({ x: nextIndex * width, animated: true })`, which the platform
 * animates at its own frame rate. `onMomentumScrollEnd` is the single place
 * that decides what the active index is, so a swipe and a timer tick converge
 * on the same code path.
 *
 * ## Pausing
 *
 * Auto-advance stops when:
 *   - the user is touching or dragging (`onScrollBeginDrag` → resumes after a
 *     short idle delay rather than instantly, so a slow read is not interrupted),
 *   - the app is not `active` (backgrounded screens should not queue up
 *     animations that fire on resume),
 *   - the OS asks for reduced motion — in that case the slider still works, it
 *     simply never moves on its own and transitions are cut to instant.
 */

interface WelcomeOffersSliderProps {
  /** Currently selected code, or null. */
  selectedCode: string | null;
  /** Called with the offer when the user taps a slide. */
  onSelect: (offer: WelcomeOfferId, code: string) => void;
  /** Set false to hide entirely (e.g. not a first-time customer). */
  visible?: boolean;
}

/** How long to wait after the user stops dragging before auto-slide resumes. */
const RESUME_AFTER_TOUCH_MS = 6000;

/** Selection border width. Also subtracts from the artwork's available width. */
const CARD_BORDER_WIDTH = 2;

/**
 * Horizontal gutter between a slide's edge and the screen edge.
 *
 * Smaller than the screen padding used elsewhere on purpose: this element
 * replaced a full-width hero banner and should keep that visual weight. 12dp is
 * enough to show that the carousel continues without shrinking the artwork.
 */
const SLIDE_GUTTER = 12;

export function WelcomeOffersSlider({
  selectedCode,
  onSelect,
  visible = true,
}: WelcomeOffersSliderProps): React.ReactElement | null {
  const { width: windowWidth } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);

  const [index, setIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [appActive, setAppActive] = useState(
    () => AppState.currentState === 'active',
  );
  /**
   * Timestamp of the last user interaction. Auto-advance is suppressed while
   * `Date.now() - lastTouchAt < RESUME_AFTER_TOUCH_MS`. A timestamp rather than
   * a boolean so a touch that happens mid-tick cannot leave the slider paused
   * forever if its "resume" callback is dropped.
   */
  const lastTouchAtRef = useRef(0);

  // Card width: full width of the padded content area. Computed from the window
  // so the paging maths cannot drift from what is actually laid out.
  /**
   * Width of one slide, gutter included — this is the paging step.
   *
   * The slider replaced the ZAFFFIRST hero banner, which was full-width. An
   * inset card in that slot reads as a secondary element, so the slide now
   * takes almost the whole screen: `windowWidth - edgeGutter * 2` with a small
   * 12dp gutter, leaving a sliver of the next card visible as the swipe hint.
   */
  const cardWidth = Math.max(0, windowWidth - SLIDE_GUTTER * 2);
  /**
   * Width the artwork actually occupies: the card's content box.
   *
   * `cardWidth` minus the horizontal gutter (the card pads itself so the next
   * slide can peek) minus the 2dp selection border on both sides. Deriving the
   * height from the outer width instead over-tallies the box by ~16dp and the
   * banner gets stretched off its 16:9 ratio.
   */
  const artworkWidth = Math.max(
    0,
    cardWidth - SLIDE_GUTTER * 2 - CARD_BORDER_WIDTH * 2,
  );
  const cardHeight =
    artworkWidth > 0
      ? Math.round((artworkWidth * WELCOME_BANNER_SIZE.height) / WELCOME_BANNER_SIZE.width)
      : 0;
  /**
   * Distance between two card origins — exactly one card width.
   *
   * The card uses `paddingHorizontal` for its gutter rather than an outer
   * margin, so its padding is *inside* its layout box: the origin-to-origin
   * distance is `cardWidth`, not `cardWidth + gutter`. (Getting that wrong
   * accumulates a 16dp error per page, which on the first card shows up as a
   * fully off-screen negative offset.)
   */
  const pageStep = cardWidth;

  /**
   * Trailing space so the LAST card can reach the left edge.
   *
   * The scroll view is full-bleed (`windowWidth`, 360dp) while each card is
   * `windowWidth - 2*gutter` (328dp). Content is therefore `3 * 328 = 984dp`,
   * and the furthest the view can scroll is `984 - 360 = 624dp` — 32dp short of
   * the 656dp needed to put card 3 at the left edge. Snapping then never
   * converges: measured scroll positions on a 360dp screen were 0, 547, 624
   * instead of 0, 328, 656.
   *
   * Adding one gutter-pair of trailing padding extends the scrollable range by
   * exactly the missing amount.
   */
  const trailingPad = Math.max(0, windowWidth - cardWidth);

  /* ── Reduce motion ─────────────────────────────────────────────────────── */
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {
        // Not every platform implements this; default to motion.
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

  /* ── AppState ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  /* ── Index sync after a swipe ──────────────────────────────────────────── */
  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pageStep <= 0) return;
      const next = Math.round(e.nativeEvent.contentOffset.x / pageStep);
      const clamped = Math.min(Math.max(next, 0), WELCOME_OFFERS.length - 1);
      setIndex(clamped);
    },
    [pageStep],
  );

  /**
   * Keep `index` in step with the actual scroll offset.
   *
   * `onMomentumScrollEnd` is not fired for programmatic `scrollTo` on every
   * platform, and not at all for a drag released without momentum. Relying on it
   * alone left the dots one slide behind the visible card. Deriving the index
   * from the offset covers every path — timer, swipe, or keyboard.
   */
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pageStep <= 0) return;
      const next = Math.round(e.nativeEvent.contentOffset.x / pageStep);
      const clamped = Math.min(Math.max(next, 0), WELCOME_OFFERS.length - 1);
      setIndex((current) => (current === clamped ? current : clamped));
    },
    [pageStep],
  );

  const handleScrollBeginDrag = useCallback(() => {
    lastTouchAtRef.current = Date.now();
  }, []);

  const handleScrollEndDrag = useCallback(() => {
    lastTouchAtRef.current = Date.now();
  }, []);

  /* ── Auto-advance ──────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!visible) return;
    // Reduced motion means the user has asked the OS to stop things moving on
    // their own. Respect it fully rather than merely shortening the animation.
    if (reduceMotion) return;
    if (!appActive) return;
    if (pageStep <= 0) return;

    const tick = setInterval(() => {
      if (Date.now() - lastTouchAtRef.current < RESUME_AFTER_TOUCH_MS) return;
      setIndex((current) => {
        const next = (current + 1) % WELCOME_OFFERS.length;
        scrollRef.current?.scrollTo({
          x: next * pageStep,
          animated: !reduceMotion,
        });
        return next;
      });
    }, WELCOME_AUTOSLIDE_MS);

    return () => clearInterval(tick);
  }, [visible, reduceMotion, appActive, pageStep]);

  /* ── Keep scroll position aligned if the viewport resizes (rotation) ───── */
  useEffect(() => {
    if (cardWidth <= 0) return;
    scrollRef.current?.scrollTo({ x: index * pageStep, animated: false });
    // Intentionally not depending on `index` — this only realigns on resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageStep]);

  const handlePress = useCallback(
    (offerIndex: number) => {
      const offer = WELCOME_OFFERS[offerIndex];
      if (!offer) return;
      lastTouchAtRef.current = Date.now();
      onSelect(offer.id, offer.code);
    },
    [onSelect],
  );

  if (!visible || cardWidth <= 0) return null;

  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={pageStep}
        snapToAlignment="start"
        disableIntervalMomentum
        scrollEventThrottle={16}
        contentContainerStyle={[styles.scrollContent, { paddingRight: trailingPad }]}
        onScroll={handleScroll}
        onMomentumScrollEnd={handleMomentumEnd}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        style={styles.scroll}
      >
        {WELCOME_OFFERS.map((offer, i) => {
          const selected = selectedCode === offer.code;
          return (
            <Pressable
              key={offer.id}
              onPress={() => handlePress(i)}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              // RNW does not emit `aria-checked` from `accessibilityState` for
              // every role; `radio` is one where it silently omits it, so the
              // control announced as "radio button" with no state. Both props
              // are set — native reads accessibilityState, web reads this.
              {...(Platform.OS === 'web' ? { 'aria-checked': selected } : {})}
              accessibilityLabel={`${offer.eyebrow}. ${offer.headline}. ${offer.terms}. Code ${offer.code}.${
                selected ? ' Selected.' : ''
              }`}
              style={[styles.card, { width: cardWidth }]}
            >
              <View
                style={[
                  styles.cardInner,
                  { height: cardHeight },
                  selected && styles.cardInnerSelected,
                ]}
              >
                <Image
                  source={offer.bannerImage}
                  style={styles.banner}
                  // Container height is computed from the artwork's own ratio, so
                  // `cover` and `contain` are identical here — `cover` avoids the
                  // faint letterboxing a rounding error can produce.
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                />

                {/*
                  Selection is indicated by a border + a check badge, never by a
                  button drawn over the artwork — the banner already has its own
                  "Select Offer" graphic baked in, and drawing a second button on
                  top of it would read as two competing actions.
                */}
                {selected ? (
                  <View style={styles.checkBadge} pointerEvents="none">
                    <Ionicons
                      name="checkmark"
                      size={16}
                      color={BRAND_COLORS.charcoalBlack}
                    />
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Pagination dots — synced to the same `index` used by auto-advance. */}
      <View
        style={styles.dots}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {WELCOME_OFFERS.map((offer, i) => (
          <View
            key={offer.id}
            style={[styles.dot, i === index ? styles.dotActive : null]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    // No horizontal padding here: the ScrollView is full-bleed and each card
    // pads itself, otherwise the next card peeks in at the screen edge.
    width: '100%',
  },
  scroll: {
    // The wrapper is full-bleed (negative margins on the parent) so the scroll
    // view is wider than one card and the next card peeks in at the edge.
  },
  scrollContent: {
    // Each card carries its own horizontal padding, so the first and last card
    // are inset by exactly the screen gutter with no extra container padding.
    alignItems: 'stretch',
  },
  card: {
    paddingHorizontal: SLIDE_GUTTER,
  },
  cardInner: {
    borderRadius: RADII.lg,
    overflow: 'hidden',
    borderWidth: CARD_BORDER_WIDTH,
    // Hairline by default, charcoal when selected (see cardInnerSelected).
    //
    // The artwork carries its own pale-mint background; against the cream page
    // that reads as a soft green glow with no defined edge. The hairline gives
    // it a card boundary. `transparent` is avoided so selecting does not change
    // the layout box by a pixel.
    borderColor: 'rgba(18,20,22,0.08)',
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  cardInnerSelected: {
    borderColor: BRAND_COLORS.charcoalBlack,
  },
  banner: {
    width: '100%',
    height: '100%',
  },
  checkBadge: {
    position: 'absolute',
    top: SPACING.sm,
    right: SPACING.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: SPACING.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(18,20,22,0.20)',
  },
  dotActive: {
    width: 18,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
});

export default WelcomeOffersSlider;
