/**
 * Ask Zaffy Banner — the "you have not found it, so ask" card.
 *
 * ## Why it exists
 *
 * The home feed is a grid of products. A user who scrolls a few rows without
 * tapping anything is telling us they did not find what they wanted. This card
 * arrives exactly there, with one job: hand the search to Zaffy.
 *
 * ## Where it sits
 *
 * Not in the list header (that is above the fold — the wrong moment to offer
 * help) and not in the footer (nobody reaches it). The home list injects it
 * into the product grid after the first few rows, full-bleed across both
 * columns, so it lands at reading depth ~4–5 screenfuls while the grid keeps
 * its rhythm.
 *
 * ## Motion budget (60fps contract)
 *
 * Every effect below animates `transform` + `opacity` only, on the native
 * driver, and no loop runs faster than ~2Hz:
 *
 *  - two drifting gold orbs behind the surface (slow, out of phase)
 *  - a sheen sweep crossing the card — one 1.1s pass per 4.8s
 *  - a 2.4s halo breathing behind the mascot
 *  - the mascot's lean + the signal bars flashing with it
 *
 * Nothing animates layout, colour or shadow. Under reduce-motion every loop is
 * skipped and the card renders in its final resting frame — full content, zero
 * movement.
 *
 * ## Assets
 *
 * Mascot (listening pose), the Zaffy mark and the Ask Zaffy pill are the
 * founder's own files, cut to transparent PNGs:
 *
 *  - `assets/ask-zaffy/zaffy-listening.png`   — headset on, listening
 *  - `assets/ask-zaffy/ask-zaffy-mark.png`    — the Zaffy face, brand gold
 *  - `assets/ask-zaffy/ask-zaffy-button.png`  — the dark pill with its arrow
 *
 * The pill already carries the "Ask Zaffy" lettering and a gold arrow disc, so
 * the CTA lives in the artwork and the headline carries the founder's line
 * instead of repeating the button label.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  ImageSourcePropType,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/LocalizedText';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
} from '@zaff-it/shared/tokens';

/* ------------------------------------------------------------------ */
/* Copy — pinned by the founder, word for word.                       */
/* ------------------------------------------------------------------ */

export const ASK_ZAFFY_HEADLINE = 'Dhoondhna chhodo. Zaffy se poochho!';
export const ASK_ZAFFY_DESCRIPTION =
  'Jo chahiye, Jab chahiye — products, best prices aur nearby shops. Sab ek hi jagah.';
export const ASK_ZAFFY_CTA = 'Ask Zaffy →';

/* ------------------------------------------------------------------ */
/* Assets                                                             */
/* ------------------------------------------------------------------ */

const MASCOT: ImageSourcePropType = require('../../assets/ask-zaffy/zaffy-listening.png');
const MARK: ImageSourcePropType = require('../../assets/ask-zaffy/ask-zaffy-mark.png');
const BUTTON: ImageSourcePropType = require('../../assets/ask-zaffy/ask-zaffy-button.png');

/* ------------------------------------------------------------------ */
/* Geometry — measured so the pill always fits the copy column.       */
/* ------------------------------------------------------------------ */

/**
 * The card is laid out at a phone width and scaled up for wide viewports.
 *
 * On a 385dp phone the mascot column is 108dp and the pill 200dp — measured so
 * the pill never outruns the copy column. On a 4K desktop the home screen is a
 * full-width web page, so those numbers would leave the mascot marooned in a
 * 3.6-metre-wide card with a phone-sized headline. Keeping the *card* at the
 * phone's proportions and centring it is what keeps the design intact: the
 * composition scales as one piece instead of stretching.
 */
const BASE_W = 353;
const MAX_CARD_W = 460;
/** Mascot column width; the art inside is drawn at the same width. */
const BASE_MASCOT_COL = 108;
/** The pill asset is 900×337 — keep the ratio. */
const PILL_RATIO = 337 / 900;
const BASE_PILL_W = 200;
/** Halo behind the mascot. */
const BASE_HALO = 88;

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */

export interface AskZaffyBannerProps {
  /** Opens Zaffy chat (the caller owns navigation). */
  onPress: () => void;
  /** Optional: fired once, shortly after the card mounts. */
  onVisible?: () => void;
}

export function AskZaffyBanner({ onPress, onVisible }: AskZaffyBannerProps): React.JSX.Element {
  const reduced = usePrefersReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  /** Scale factor for the fixed composition. Never below 1 — small phones keep base type. */
  const uiScale = Math.max(1, Math.min(MAX_CARD_W, windowWidth - 32) / BASE_W);

  /* One value per independent motion; every style reads transforms only. */
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const drift = useRef(new Animated.Value(0.5)).current;
  const sheen = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0.5)).current;
  const lean = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (typeof onVisible !== 'function') return undefined;
    // One beat late on purpose: callers record a view, not a render.
    const t = setTimeout(onVisible, 600);
    return () => clearTimeout(t);
  }, [onVisible]);

  useEffect(() => {
    if (reduced) {
      // Resting frame: attract state, no loops, nothing to clean up.
      enter.setValue(1);
      drift.setValue(0.5);
      sheen.setValue(1);
      breath.setValue(0.5);
      lean.setValue(0);
      return undefined;
    }

    Animated.spring(enter, {
      toValue: 1,
      damping: 18,
      stiffness: 160,
      mass: 0.9,
      useNativeDriver: true,
    }).start();

    const loops = [
      /* Aurora: two orbs, 14s round trip. */
      Animated.loop(
        Animated.sequence([
          Animated.timing(drift, {
            toValue: 1,
            duration: 7000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(drift, {
            toValue: 0,
            duration: 7000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ),
      /* Sheen: 1.1s pass, 3.7s pause — ~0.2 passes per second. */
      Animated.loop(
        Animated.sequence([
          Animated.timing(sheen, {
            toValue: 1,
            duration: 1100,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(3700),
          Animated.timing(sheen, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      ),
      /* Halo breathing: 2.4s round trip. */
      Animated.loop(
        Animated.sequence([
          Animated.timing(breath, {
            toValue: 1,
            duration: 1200,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(breath, {
            toValue: 0,
            duration: 1200,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ),
      /* Mascot lean: a still beat, a small lean, a longer still beat. */
      Animated.loop(
        Animated.sequence([
          Animated.delay(2600),
          Animated.timing(lean, {
            toValue: 1,
            duration: 240,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(lean, {
            toValue: 0,
            duration: 380,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(3400),
        ]),
      ),
    ];

    for (const loop of loops) loop.start();
    return () => {
      for (const loop of loops) loop.stop();
    };
  }, [reduced, enter, drift, sheen, breath, lean]);

  const handlePressIn = useCallback(() => {
    Animated.spring(press, {
      toValue: 0.975,
      damping: 20,
      stiffness: 320,
      useNativeDriver: true,
    }).start();
  }, [press]);

  const handlePressOut = useCallback(() => {
    Animated.spring(press, {
      toValue: 1,
      damping: 16,
      stiffness: 240,
      useNativeDriver: true,
    }).start();
  }, [press]);

  const handlePress = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }
    onPress();
  }, [onPress]);

  /* ---- animated styles: transform + opacity only ---- */

  const cardIn = {
    opacity: enter,
    transform: [
      { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) },
      { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  };

  const orbA = {
    opacity: 0.55,
    transform: [
      { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-16, 14] }) },
      { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [10, -12] }) },
      { scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
    ],
  };

  const orbB = {
    opacity: 0.3,
    transform: [
      { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [16, -12] }) },
      { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [-8, 12] }) },
      { scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) },
    ],
  };

  const sheenStyle = {
    opacity: sheen.interpolate({
      inputRange: [0, 0.12, 0.85, 1],
      outputRange: [0, 0.85, 0.85, 0],
    }),
    transform: [
      { translateX: sheen.interpolate({ inputRange: [0, 1], outputRange: [-120, 400] }) },
      { rotate: '16deg' },
    ],
  };

  const haloStyle = {
    opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.42, 0.78] }),
    transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }],
  };

  const mascotStyle = {
    transform: [
      { translateY: breath.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) },
      { rotate: lean.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-2.4deg'] }) },
      { scale: lean.interpolate({ inputRange: [0, 1], outputRange: [1, 1.015] }) },
    ],
  };

  const waveStyle = {
    opacity: lean.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
    transform: [{ translateY: lean.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }],
  };

  const pressStyle = { transform: [{ scale: press }] };

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={`${ASK_ZAFFY_HEADLINE} ${ASK_ZAFFY_DESCRIPTION} ${ASK_ZAFFY_CTA}`}
      accessibilityHint="Opens Zaffy, your shopping assistant"
      style={[styles.pressWrap, uiScale > 1 ? styles.pressWrapWide : null]}
    >
      <Animated.View style={[styles.card, cardIn, pressStyle]}>
        <LinearGradient
          colors={['#17191D', '#0E1013', '#090A0C']}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Aurora — two gold orbs drifting out of phase. The cheapest possible
            "surface is alive": two discs, transforms only. */}
        <Animated.View style={[styles.orb, styles.orbA, orbA]} pointerEvents="none" />
        <Animated.View style={[styles.orb, styles.orbB, orbB]} pointerEvents="none" />

        {/* Sheen — a soft skewed band crossing the card once per ~5s. Drawn as a
            gradient rather than a flat bar so the edge never reads as a stripe. */}
        <Animated.View style={[styles.sheen, sheenStyle]} pointerEvents="none">
          <LinearGradient
            colors={['transparent', 'rgba(255,255,255,0.10)', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        {/* Hairline brand border, as an overlay so overflow:hidden keeps it. */}
        <View style={styles.border} pointerEvents="none" />

        <View
          style={[
            styles.body,
            uiScale > 1
              ? {
                  paddingLeft: SPACING.lg * uiScale,
                  paddingRight: SPACING.sm * uiScale,
                  paddingVertical: SPACING.lg * uiScale,
                }
              : null,
          ]}
        >
          {/* ---- left: the founder's copy ---- */}
          <View style={styles.copyCol}>
            <View style={styles.eyebrowRow}>
              <Image source={MARK} style={styles.mark} resizeMode="contain" />
              <Text style={[styles.eyebrow, { fontSize: 9.5 * uiScale, letterSpacing: 1.1 * uiScale }]}>
                ZAFFY AI
              </Text>
              <View style={styles.liveDot} />
              <Text style={[styles.liveText, { fontSize: 9.5 * uiScale }]}>Online now</Text>
            </View>

            <Text
              style={[
                styles.headline,
                { fontSize: 19 * uiScale, lineHeight: 23 * uiScale },
              ]}
            >
              {ASK_ZAFFY_HEADLINE}
            </Text>
            <Text
              style={[
                styles.description,
                { fontSize: 11 * uiScale, lineHeight: 15.5 * uiScale },
              ]}
            >
              {ASK_ZAFFY_DESCRIPTION}
            </Text>

            <Image
              source={BUTTON}
              style={[
                styles.ctaPill,
                { width: BASE_PILL_W * uiScale, height: Math.round(BASE_PILL_W * PILL_RATIO) * uiScale },
              ]}
              resizeMode="contain"
            />
          </View>

          {/* ---- right: the mascot, mid-conversation ---- */}
          <View
            style={[styles.mascotCol, { width: BASE_MASCOT_COL * uiScale }]}
            pointerEvents="none"
          >
            <Animated.View
              style={[
                styles.halo,
                {
                  width: BASE_HALO * uiScale,
                  height: BASE_HALO * uiScale,
                  borderRadius: (BASE_HALO * uiScale) / 2,
                },
                haloStyle,
              ]}
            />
            <Animated.View style={[styles.wave, waveStyle]}>
              <View style={[styles.waveBar, { height: 7 }]} />
              <View style={[styles.waveBar, { height: 12 }]} />
              <View style={[styles.waveBar, { height: 6 }]} />
            </Animated.View>
            <Animated.Image
              source={MASCOT}
              style={[
                styles.mascot,
                { width: BASE_MASCOT_COL * uiScale, height: 118 * uiScale },
                mascotStyle,
              ]}
              resizeMode="contain"
            />
          </View>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Styles                                                             */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  pressWrap: {
    width: '100%',
    marginVertical: SPACING.md,
    minHeight: TOUCH_TARGETS.minSize,
  },
  /** On a wide viewport the card keeps its phone proportions and centres. */
  pressWrapWide: {
    maxWidth: MAX_CARD_W,
    alignSelf: 'center',
  },
  card: {
    borderRadius: RADII.xl,
    overflow: 'hidden',
    /*
     * A soft gold-tinted lift rather than a black drop shadow: the card already
     * sits on a warm cream page, and a grey shadow under a gold-on-charcoal card
     * reads as dirt. Static — nothing here animates it.
     */
    shadowColor: BRAND_COLORS.goldenYellow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 8,
  },
  border: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.28)',
  },
  orb: {
    position: 'absolute',
    borderRadius: 999,
  },
  orbA: {
    width: 190,
    height: 190,
    right: -46,
    top: -84,
    backgroundColor: 'rgba(255,199,3,0.30)',
  },
  orbB: {
    width: 150,
    height: 150,
    left: -56,
    bottom: -66,
    backgroundColor: 'rgba(255,215,90,0.16)',
  },
  sheen: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 76,
    overflow: 'hidden',
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: SPACING.lg,
    paddingRight: SPACING.sm,
    paddingVertical: SPACING.lg,
  },
  /** Same paddings, multiplied by the card scale on wide viewports. */
  bodyWide: {
    paddingLeft: SPACING.lg * 1.0,
    paddingRight: SPACING.sm * 1.0,
    paddingVertical: SPACING.lg * 1.0,
  },
  copyCol: {
    flex: 1,
    gap: 5,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 1,
  },
  mark: {
    width: 12,
    height: 13,
  },
  eyebrow: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  liveDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: BRAND_COLORS.electricGreenLight,
    marginLeft: 1,
  },
  liveText: {
    color: 'rgba(255,255,255,0.52)',
    fontSize: 9.5,
    fontWeight: '700',
  },
  headline: {
    color: SURFACE_DARK.textPrimary,
    fontSize: 19,
    lineHeight: 23,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  description: {
    color: 'rgba(255,255,255,0.64)',
    fontSize: 11,
    lineHeight: 15.5,
    fontWeight: '600',
    marginBottom: 4,
  },
  /* Sizes below are the phone baseline; call sites multiply by `uiScale`. */
  ctaPill: {
    width: BASE_PILL_W,
    height: Math.round(BASE_PILL_W * PILL_RATIO),
    marginTop: 2,
  },
  mascotCol: {
    width: BASE_MASCOT_COL,
    alignItems: 'center',
    justifyContent: 'flex-end',
    alignSelf: 'stretch',
  },
  halo: {
    position: 'absolute',
    bottom: 12,
    width: BASE_HALO,
    height: BASE_HALO,
    borderRadius: BASE_HALO / 2,
    backgroundColor: 'rgba(255,199,3,0.22)',
  },
  wave: {
    position: 'absolute',
    top: 30,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  waveBar: {
    width: 2.5,
    borderRadius: 2,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  mascot: {
    width: BASE_MASCOT_COL,
    height: 118,
  },
});

export default AskZaffyBanner;
