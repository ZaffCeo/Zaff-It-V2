import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type AppStateStatus,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { LocalLottie } from '@/components/LocalLottie';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  WELCOME_AUTOSLIDE_MS,
  WELCOME_BANNER_SIZE,
  WELCOME_OFFERS,
  meetsWelcomeThreshold,
  type WelcomeOfferId,
  type WelcomeOfferSlide,
} from './welcomeOffersConfig';
import { formatPaise } from '@zaff-it/shared/money';
import { hitSlopFor } from '@zaff-it/shared/premium';

/** The dots' row is 22dp tall (6dp dot + 8dp padding either side). */
const DOT_SLOP = hitSlopFor(22);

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
  /** Live offers to show. Defaults to the three shipped offers. */
  offers?: readonly WelcomeOfferSlide[];
  /** Set false to hide entirely (e.g. not a first-time customer). */
  visible?: boolean;
  /**
   * Current goods subtotal, in paise.
   *
   * Used only by the terms sheet, to say which of the three offers the basket
   * currently clears. Display only — the server decides at checkout.
   */
  subtotalPaise?: number;
}

/** How long to wait after the user stops dragging before auto-slide resumes. */
const RESUME_AFTER_TOUCH_MS = 6000;

/** Selection border width. Also subtracts from the artwork's available width. */
const CARD_BORDER_WIDTH = 2;

/**
 * Horizontal inset of the card from the screen edge: 16dp, the feed's own gutter.
 *
 * It used to be 0, argued from the fact that the ZAFFFIRST hero banner this carousel
 * replaced was edge-to-edge. Measured against the rest of the screen, that argument
 * lost: the header, the search capsule, the filter row, every rail heading and every
 * product card are inset 16dp, so a card that touched both edges was the only object
 * on the page on a different grid — it read as a banner *sliding under* the content
 * rather than as part of it. 16dp also gives the artwork a visible margin against the
 * warmer page, which is what makes the card look placed rather than pasted.
 *
 * The card's height is derived from the artwork's ratio further down, so insetting it
 * shrinks the card proportionally and cannot stretch the poster.
 */
const SLIDE_GUTTER = 16;

/**
 * Render paise as the figure the offer posters print.
 *
 * This used to be `Math.round(paise / 100)`, justified by a comment claiming the
 * slider only ever receives round rupee amounts (3000 / 49900). It was one of the
 * five divergent formatters, and the assumption was load-bearing in the worst
 * way: a ₹99.50 offer rendered as ₹100, so the chip promised a rupee more than
 * the backend would apply. `formatPaise` never rounds — ₹99.50 stays ₹99.50, and
 * ₹49,900 still shows as ₹499 with grouping.
 */
function formatShort(paise: number): string {
  return formatPaise(paise);
}

/**
 * The six rules, in the customer's language.
 *
 * Written as a function of the dictionary rather than indexing with a template
 * literal key so the compiler still checks every string is a real entry — a
 * `woRule${i}` lookup is invisible to TypeScript and would ship `undefined` as
 * the rule text if a key were ever renamed.
 */
function WELCOME_RULES(t: ReturnType<typeof getTranslation>): string[] {
  return [t.woRule1, t.woRule2, t.woRule3, t.woRule4, t.woRule5, t.woRule6];
}

export function WelcomeOffersSlider({
  selectedCode,
  onSelect,
  offers,
  visible = true,
  subtotalPaise = 0,
}: WelcomeOffersSliderProps): React.ReactElement | null {
  const slides = offers && offers.length > 0 ? offers : WELCOME_OFFERS;
  const { width: windowWidth } = useWindowDimensions();
  /* Every word in this slider is customer copy — rules, status tags, the lot. */
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [index, setIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  /** The shared preference, distinct from this component's own OS listener. */
  const reduced = usePrefersReducedMotion();
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');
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
  /*
   * Full-bleed card, inset artwork.
   *
   * The card used to be `window - 2 × SLIDE_GUTTER` and then carried that same
   * gutter as its own horizontal padding, so the artwork was inset twice — ~34dp
   * of dead cream down each edge on a 385dp phone, and the banner read as a small
   * picture floating in the page. The wrapper above is already full-bleed
   * (negative margins), so the card can be the window and the single
   * `SLIDE_GUTTER` on the card is the one and only gutter: artwork lands at
   * exactly `SPACING.screenPadding` (16dp) from each edge, matching every other
   * card on the screen.
   */
  const [measuredW, setMeasuredW] = useState(0);
  const cardWidth = Platform.OS === 'web' && measuredW > 0 ? measuredW : Math.max(0, windowWidth);
  /**
   * Width the artwork actually occupies: the card's content box.
   *
   * That is the card width minus the card's own horizontal padding
   * (`SLIDE_GUTTER * 2`) minus the 2dp selection border on both sides.
   *
   * Subtracting the padding twice — once here and again because the card also
   * pads itself — is what previously shrank the artwork by an extra 24dp. The
   * two sides are now derived from the same constants so they cannot drift.
   *
   * The height comes from this width and the artwork's own ratio; deriving it
   * from the outer card width instead over-tallies the box by the padding and
   * stretches the banner off-ratio.
   */
  const artworkWidth = Math.max(0, cardWidth - SLIDE_GUTTER * 2 - CARD_BORDER_WIDTH * 2);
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
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled: boolean) =>
      setReduceMotion(enabled),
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

  const slideCount = slides.length;

  /* ── Index sync after a swipe ──────────────────────────────────────────── */
  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pageStep <= 0 || slideCount <= 0) return;
      const next = Math.round(e.nativeEvent.contentOffset.x / pageStep);
      const clamped = Math.min(Math.max(next, 0), slideCount - 1);
      setIndex(clamped);
    },
    [pageStep, slideCount],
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
      if (pageStep <= 0 || slideCount <= 0) return;
      const next = Math.round(e.nativeEvent.contentOffset.x / pageStep);
      const clamped = Math.min(Math.max(next, 0), slideCount - 1);
      setIndex((current) => (current === clamped ? current : clamped));
    },
    [pageStep, slideCount],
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
    if (pageStep <= 0 || slideCount <= 1) return;

    const tick = setInterval(() => {
      if (Date.now() - lastTouchAtRef.current < RESUME_AFTER_TOUCH_MS) return;
      setIndex((current) => {
        const next = (current + 1) % slideCount;
        /*
         * Wrapping from the last poster to the first used to be animated, so the strip
         * visibly rewound through every card at speed once per cycle — the thing that
         * reads as "the slider is broken" even though the index was right. A wrap is a
         * new cycle, not a move: it is placed, not slid.
         */
        scrollRef.current?.scrollTo({
          x: next * pageStep,
          animated: next !== 0 && !reduceMotion,
        });
        return next;
      });
    }, WELCOME_AUTOSLIDE_MS);

    return () => clearInterval(tick);
  }, [visible, reduceMotion, appActive, pageStep, slideCount]);

  /* ── Keep scroll position aligned if the viewport resizes (rotation) ───── */
  useEffect(() => {
    if (cardWidth <= 0) return;
    scrollRef.current?.scrollTo({ x: index * pageStep, animated: false });
    // Intentionally not depending on `index` — this only realigns on resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageStep]);

  const handlePress = useCallback(
    (offerIndex: number) => {
      const offer = slides[offerIndex];
      if (!offer) return;
      lastTouchAtRef.current = Date.now();
      onSelect(offer.id, offer.code);
    },
    [onSelect, slides],
  );

  if (!visible || cardWidth <= 0) return null;

  return (
    <View
      style={styles.wrap}
      onLayout={
        Platform.OS === 'web'
          ? (e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0) setMeasuredW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
            }
          : undefined
      }
    >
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
        {slides.map((offer, i) => {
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
              /* `terms` already ends in a full stop — appending another one read as
                 "Delivery charges apply.. Code WELCOME50." to a screen reader. */
              accessibilityLabel={`${offer.eyebrow}. ${offer.headline}. ${offer.terms.replace(
                /\.$/,
                '',
              )}. Code ${offer.code}.${selected ? ' Selected.' : ''}`}
              style={[styles.card, { width: cardWidth }]}
            >
              <View
                style={[
                  styles.cardInner,
                  { height: cardHeight },
                  selected && styles.cardInnerSelected,
                ]}
              >
                {/* Subtle twinkle behind the recommended slide's badge. */}
                {i === 0 && !reduced ? (
                  <View pointerEvents="none" style={styles.sparkle}>
                    <LocalLottie
                      source={require('../assets/lottie/zaff-sparkle.json')}
                      autoPlay
                      loop
                      style={StyleSheet.absoluteFill}
                    />
                  </View>
                ) : null}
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
                    <Ionicons name="checkmark" size={16} color={BRAND_COLORS.charcoalBlack} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Pagination dots — synced to the same `index` used by auto-advance. */}
      <View style={styles.footerRow}>
        {/*
          The dots are controls, not decoration.
          
          They were a `View` row hidden from accessibility, and on the web export that
          left *no* way to change poster at all: a desktop pointer cannot drag a
          horizontal ScrollView, there is no momentum event, and the only mover was the
          timer. Each dot is now a 32pt target that scrolls to its card, which works with
          a mouse, a screen reader and a thumb.
        */}
        <View style={styles.dots}>
          {slides.map((offer, i) => (
            <Pressable
              key={offer.id}
              onPress={() => {
                lastTouchAtRef.current = Date.now();
                setIndex(i);
                scrollRef.current?.scrollTo({ x: i * pageStep, animated: !reduceMotion });
              }}
              accessibilityRole="button"
              accessibilityLabel={`${i + 1} / ${slides.length}`}

              accessibilityState={{ selected: i === index }}
              /*
               * The dot is 6dp because it is an indicator, not a button — so the touch
               * area is the whole 22dp row plus whatever takes it to the 48dp floor.
               * Guessed by hand that is 8dp a side and a 38dp target; asked of the
               * helper it is 13.
               */
              hitSlop={DOT_SLOP}
              style={styles.dotTarget}
            >
              <View style={[styles.dot, i === index ? styles.dotActive : null]} />
            </Pressable>
          ))}
        </View>

        {/*
          One tap to the rules.

          Each poster prints its own headline and threshold, but none of them can
          say the thing that actually stops a customer: these three offers are
          one offer, and taking any one of them ends the campaign for that
          customer permanently. That rule is invisible until it is broken, which
          is the worst time to learn it — so it is one tap away from every slide
          rather than buried at checkout.
        */}
        <Pressable
          onPress={() => {
            lastTouchAtRef.current = Date.now();
            setTermsOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={t.woRulesA11y}
          hitSlop={DOT_SLOP}
          style={styles.termsLink}
        >
          <Text style={styles.termsLinkText}>{t.woRules}</Text>
        </Pressable>
      </View>

      <Modal
        visible={termsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setTermsOpen(false)}
      >
        <View style={styles.termsBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setTermsOpen(false)}
            accessibilityLabel={t.woCloseRules}
            accessibilityRole="button"
          />
          <View style={styles.termsCard}>
            <View style={styles.termsHeader}>
              <Text style={styles.termsTitle}>{t.woSheetTitle}</Text>
              <Pressable
                onPress={() => setTermsOpen(false)}
                accessibilityRole="button"
                accessibilityLabel={t.woClose}
                hitSlop={12}
                style={styles.termsClose}
              >
                <Ionicons name="close" size={18} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
            </View>

            {/*
              Which of the three this basket actually clears, right now.

              Without this the sheet is a wall of rules; with it, the customer
              knows in one line whether the ₹30 offer is even available to them
              yet. The three thresholds are different, so "yes/no" alone would be
              wrong for two of them.
            */}
            <View style={styles.termsStatusBox}>
              <Text style={styles.termsStatusTitle}>
                {t.woBasket}
                {formatShort(subtotalPaise)}
              </Text>
              {slides.map((offer) => {
                const ok = meetsWelcomeThreshold(offer, subtotalPaise);
                return (
                  <View key={offer.id} style={styles.termsStatusRow}>
                    <Ionicons
                      name={ok ? 'checkmark-circle' : 'ellipse-outline'}
                      size={14}
                      color={ok ? '#0E7A1F' : 'rgba(18,20,22,0.35)'}
                    />
                    <Text style={styles.termsStatusText}>
                      {`${formatShort(offer.minOrderPaise)} — ${offer.headline}`}
                    </Text>
                    <Text
                      style={[
                        styles.termsStatusTag,
                        ok ? styles.termsStatusTagOk : styles.termsStatusTagNo,
                      ]}
                    >
                      {ok ? t.woAvailable : t.woAddMore}
                    </Text>
                  </View>
                );
              })}
            </View>

            <ScrollView style={styles.termsList} showsVerticalScrollIndicator={false}>
              {WELCOME_RULES(t).map((rule, i) => (
                <View key={rule} style={styles.termsRuleRow}>
                  <Text style={styles.termsRuleNum}>{i + 1}</Text>
                  <Text style={styles.termsRuleText}>{WELCOME_RULES(t)[i]}</Text>
                </View>
              ))}
            </ScrollView>

            <Pressable
              onPress={() => setTermsOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={t.woGotIt}
              style={styles.termsDone}
            >
              <Text style={styles.termsDoneText}>{t.woGotIt}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  /**
   * Sits over the artwork's own "MOST POPULAR" badge, top-left. Sized to the
   * badge, not the card — the twinkle is meant to be noticed at the corner of
   * the eye, not to compete with the offer copy.
   */
  sparkle: {
    position: 'absolute',
    left: SPACING.sm,
    top: SPACING.sm,
    width: 46,
    height: 46,
    zIndex: 2,
  },
  checkBadge: {
    position: 'absolute',
    top: SPACING.sm,
    right: SPACING.sm,
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    /* 8dp above, 4dp below: the dots belong to the banner, and the section heading
       that follows already carries its own top margin. 24 → 28dp so the row has the
       height to centre both children on the same optical line. */
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
    paddingHorizontal: SPACING.screenPadding,
    minHeight: 28,
  },
  dotTarget: {
    paddingHorizontal: 4,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  /**
   * Sits to the right of the dots, the way a carousel's "see all" does. Absolute
   * so the dots stay optically centred on the screen rather than being pushed
   * left by the link's width.
   */
  termsLink: {
    position: 'absolute',
    right: SPACING.screenPadding,
    /*
     * Stretched to the row and centred inside it, rather than nudged down by 2dp.
     *
     * The link is absolute so the dots stay optically centred on the screen; the
     * side effect was that its baseline was the *row's top* plus 2dp of padding while
     * the dots were centred on a 24dp box, so "Rules" sat ~2dp low and 4dp short of a
     * 44dp target. Stretching it makes the alignment a property of the layout instead
     * of an offset someone has to remember.
     */
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  termsLinkText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    // 0.62, not 0.55: at this size the muted ink measured 4.08:1 on white, and
    // 0.62 is the first step that clears 4.5 (4.88:1) without reading as body text.
    color: 'rgba(18,20,22,0.62)',
    textDecorationLine: 'underline',
  },
  termsBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  termsCard: {
    backgroundColor: BRAND_COLORS.pureWhite,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    maxHeight: '80%',
    gap: SPACING.md,
  },
  termsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  termsTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    color: BRAND_COLORS.charcoalBlack,
    flexShrink: 1,
  },
  termsClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18,20,22,0.06)',
  },
  termsStatusBox: {
    backgroundColor: 'rgba(18,20,22,0.04)',
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 8,
  },
  termsStatusTitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    color: BRAND_COLORS.charcoalBlack,
    marginBottom: 2,
  },
  termsStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  termsStatusText: {
    flex: 1,
    minWidth: 0,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    color: 'rgba(18,20,22,0.75)',
    fontWeight: '600',
  },
  termsStatusTag: {
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  termsStatusTagOk: {
    backgroundColor: 'rgba(14,122,31,0.12)',
    color: '#0B6B19',
  },
  termsStatusTagNo: {
    backgroundColor: 'rgba(18,20,22,0.07)',
    color: 'rgba(18,20,22,0.55)',
  },
  termsList: {
    flexGrow: 0,
  },
  termsRuleRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 7,
  },
  termsRuleNum: {
    width: 18,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    color: 'rgba(18,20,22,0.35)',
    fontVariant: ['tabular-nums'],
  },
  termsRuleText: {
    flex: 1,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    lineHeight: TYPOGRAPHY.captionMin.fontSize * 1.45,
    color: 'rgba(18,20,22,0.75)',
  },
  termsDone: {
    height: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  termsDoneText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(18,20,22,0.20)',
  },
  dotActive: {
    width: 18,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
});

export default WelcomeOffersSlider;
