/**
 * The launch splash — the founder's own artwork, played rather than frozen.
 *
 * ## What this file is responsible for
 *
 * One picture (`assets/splash-art.webp`, built by `scripts/build-launch-splash.mjs`
 * from the Drive file `New splash screen`) and one moving part: the progress bar
 * with the word beneath it. Everything else — the cheetah, the bag, the wordmark,
 * the cream ground — is the artwork, untouched, at 3.3× a phone's width so it stays
 * sharp on every density we ship.
 *
 * ## Why the bar is drawn here and not in the picture
 *
 * The source PNG had the bar and "Loading…" *painted into it*, frozen at 72 %.
 * A painted bar cannot move, cannot finish, and says "Loading" in English only. So
 * `scripts/build-launch-splash.mjs` erases it and this file redraws it in the exact
 * place, in the exact colours, in the customer's language — and it animates on the
 * UI thread, so the bar never competes with the JavaScript that is booting the app
 * underneath it.
 *
 * ## Geometry
 *
 * `launchSplash.constants.ts` holds every number in the artwork's own 1530×2720
 * space. Here they are multiplied by a single factor — how many dp one artwork
 * pixel is worth at the current window size — so the bar lands on the artwork's
 * bar on a 360 dp phone, a 430 dp phone and a tablet alike. The picture is drawn
 * `cover`, so on a tall phone its sides are cropped: the crop is symmetric, which
 * is why the bar stays dead centre for free.
 */
import React, { useMemo } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

import {
  SPLASH_ART,
  SPLASH_BAR,
  SPLASH_FADE_MS,
  SPLASH_FINISH_MS,
  SPLASH_HOLD_PROGRESS,
  SPLASH_LABEL,
  SPLASH_MIN_VISIBLE_MS,
} from './launchSplash.constants';
import { LAUNCH_SPLASH_COLOURS as C } from './launchSplash.theme';

const ART = require('../../../assets/splash-art.webp');

/**
 * The box the artwork is drawn into, plus the dp-per-artwork-pixel factor that
 * every drawn part scales by.
 *
 * The height is always the window's, which gets both cases right at once:
 *
 * - **A phone** (aspect ~0.46, narrower than the artwork's 0.5625) gets a box
 *   ~475 dp wide in a 390 dp window, so the picture is drawn *cover* — full bleed,
 *   sides cropped symmetrically, bar dead centre. Nothing is ever cropped
 *   vertically, which matters: the bar sits 91 % of the way down the picture.
 * - **A tablet or a desktop browser** (wider than the artwork) gets a box *narrower*
 *   than the window, so the whole plate is visible with the brand's own green-to-
 *   cream backdrop either side of it. Fitting by width instead — the usual `cover`
 *   formula — would have cropped 65 % of the picture's height on a 1440 px browser
 *   and taken the bar off the bottom of the screen entirely.
 */
function useSplashStage() {
  const { height } = useWindowDimensions();
  return useMemo(() => {
    const boxHeight = height;
    const boxWidth = (boxHeight * SPLASH_ART.width) / SPLASH_ART.height;
    return {
      width: boxWidth,
      height: boxHeight,
      scale: boxHeight / SPLASH_ART.height,
    };
  }, [height]);
}

/**
 * The artwork itself, filling its box. No chrome.
 *
 * The box is *constructed* with the artwork's own aspect ratio (see
 * `useSplashStage`), so filling it is exact by arithmetic — which is why this can
 * be a plain 100 %×100 % fill instead of a crop. That matters on the web build:
 * React Native Web renders the image element at its natural 1290×2293 pixels and
 * ignores both `absoluteFill`'s insets and `resizeMode`, so a phone shot on the web
 * export showed the top-left corner of the picture at 1:1 and neither mascot nor
 * bar. Sized explicitly, the same picture lands the same way in a browser and on a
 * device.
 */
const Artwork: React.FC = () => (
  <Image
    source={ART}
    style={{ width: '100%', height: '100%' }}
    resizeMode="cover"
    accessibilityIgnoresInvertColors
  />
);

/**
 * The progress bar: a gradient hairline with a cream gap inside it, and a fill
 * that grows to the left of the gap.
 *
 * Three nested views rather than one bordered view, because React Native has no
 * gradient border — the hairline *is* a gradient, it runs green to gold across
 * the whole bar in the artwork, and a flat border would break the one detail that
 * makes the bar look drawn rather than assembled.
 */
const ProgressBar: React.FC<{ fill: SharedValue<number>; scale: number }> = ({ fill, scale }) => {
  const width = SPLASH_BAR.width * scale;
  const height = SPLASH_BAR.height * scale;
  const stroke = SPLASH_BAR.stroke * scale;
  const gap = SPLASH_BAR.gap * scale;
  const innerHeight = height - 2 * (stroke + gap);
  /** The widest the fill can be; the animation interpolates 0 → this. */
  const fillSpan = width - 2 * (stroke + gap);

  /*
   * Width, not scaleX.
   *
   * A scaled pill squashes its own caps: at 20 % progress the leading cap would be
   * a fifth as round as the trailing one, and the bar would look pinched exactly
   * while it is moving. Width on the UI thread costs the same and keeps both caps
   * perfect. Because the gradient lives *inside* the animated view, its gold head
   * rides the leading edge at every value — the detail the artwork has.
   */
  const fillStyle = useAnimatedStyle(() => ({ width: Math.max(0, fillSpan * fill.value) }));

  return (
    <View
      style={{
        position: 'absolute',
        left: ((SPLASH_ART.width - SPLASH_BAR.width) / 2) * scale,
        top: SPLASH_BAR.top * scale,
        width,
        height,
        borderRadius: height / 2,
      }}
    >
      <LinearGradient
        colors={[C.ringStart, C.ringEnd]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[StyleSheet.absoluteFill, { borderRadius: height / 2 }]}
      />
      <View
        style={{
          position: 'absolute',
          left: stroke,
          top: stroke,
          right: stroke,
          bottom: stroke,
          borderRadius: (height - 2 * stroke) / 2,
          backgroundColor: C.ground,
          padding: gap,
          alignItems: 'flex-start',
        }}
      >
        <Animated.View
          style={[
            { height: innerHeight, borderRadius: innerHeight / 2, overflow: 'hidden' },
            fillStyle,
          ]}
        >
          <LinearGradient
            colors={[C.fillStart, C.fillHead]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </View>
  );
};

/**
 * What sits *behind* the artwork, where the artwork does not reach.
 *
 * On a phone this view is entirely covered — the picture bleeds to both edges. On
 * a wide window it is the frame around the plate, and it is the artwork's own
 * vertical weather (green at the top, paper below) so the plate reads as a designed
 * card rather than a screenshot floating on a page.
 */
const Backdrop: React.FC = () => (
  <LinearGradient
    colors={[C.backdropTop, C.ground]}
    locations={[0, C.backdropFadeAt]}
    style={StyleSheet.absoluteFill}
  />
);

/** "Loading…" in the customer's language, at the artwork's own position and size. */
const Label: React.FC<{ scale: number }> = ({ scale }) => {
  const language = useAppStore((state) => state.language);
  const t = getTranslation(language);
  const fontSize = SPLASH_LABEL.fontSize * scale;
  const lineHeight = fontSize * 1.3;
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: SPLASH_LABEL.centreY * scale - lineHeight / 2,
        alignItems: 'center',
      }}
    >
      <Text
        style={{
          fontSize,
          lineHeight,
          letterSpacing: SPLASH_LABEL.letterSpacing * scale,
          fontWeight: '500',
          color: C.labelInk,
        }}
      >
        {t.loadingText}
      </Text>
    </View>
  );
};

/**
 * The splash as a still picture — no bar, no animation.
 *
 * Used as the boot plate: the frame the app shows between the native splash
 * disappearing and the first screen existing. It is the same artwork at the same
 * crop, so that gap is invisible instead of a cream flash.
 */
export const LaunchSplashPlate: React.FC = () => {
  const stage = useSplashStage();
  return (
    <View style={styles.wrap} pointerEvents="none">
      <Backdrop />
      <View style={{ width: stage.width, height: stage.height }}>
        <Artwork />
      </View>
    </View>
  );
};

/**
 * The full moment: artwork, live bar, and the loading word.
 *
 * `fill` is owned by the gate above so that "the work is done" can finish the bar
 * before the screen cross-fades — a bar that reaches its own end and *then* waits
 * for the app is the one thing that makes a splash feel broken.
 */
export const LaunchSplash: React.FC<{ fill: SharedValue<number> }> = ({ fill }) => {
  const stage = useSplashStage();
  const language = useAppStore((state) => state.language);
  return (
    <View
      style={styles.wrap}
      accessibilityRole="progressbar"
      accessibilityLabel={getTranslation(language).loadingText}
    >
      <Backdrop />
      <View style={{ width: stage.width, height: stage.height }}>
        <Artwork />
        <ProgressBar fill={fill} scale={stage.scale} />
        <Label scale={stage.scale} />
      </View>
    </View>
  );
};

/**
 * Holds the splash over the app while the shell boots, then gets out of the way.
 *
 * The app is *mounted underneath from the first frame* — this is an overlay, not a
 * gate on the tree — so the session restore, the language chunk and the first
 * screen all happen while the brand is on screen instead of after it.
 *
 * The choreography is three steps and one promise: the bar travels to the value
 * the artwork itself shows while the app works, finishes to 100 % once the minimum
 * moment has passed, and the whole thing cross-fades out. Nothing waits on a
 * network answer, so a bad connection cannot hold the customer here — the app's own
 * boot plate is underneath, and it is the same picture.
 */
export const LaunchSplashGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const fill = useSharedValue(0);
  const opacity = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  const [visible, setVisible] = React.useState(true);

  React.useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fadeOut = () => {
      opacity.value = reduceMotion
        ? 0
        : withTiming(0, { duration: SPLASH_FADE_MS, easing: Easing.in(Easing.quad) });
      timers.push(setTimeout(() => setVisible(false), reduceMotion ? 0 : SPLASH_FADE_MS + 40));
    };

    if (reduceMotion) {
      /* Reduced motion: no travel, no fade — the moment is a picture, then the app. */
      fill.value = SPLASH_HOLD_PROGRESS;
      timers.push(
        setTimeout(() => {
          fill.value = 1;
          fadeOut();
        }, SPLASH_MIN_VISIBLE_MS),
      );
    } else {
      fill.value = withTiming(SPLASH_HOLD_PROGRESS, {
        duration: SPLASH_MIN_VISIBLE_MS - 120,
        easing: Easing.out(Easing.cubic),
      });
      timers.push(
        setTimeout(() => {
          fill.value = withTiming(1, {
            duration: SPLASH_FINISH_MS,
            easing: Easing.out(Easing.quad),
          });
          timers.push(setTimeout(fadeOut, SPLASH_FINISH_MS));
        }, SPLASH_MIN_VISIBLE_MS),
      );
    }

    return () => timers.forEach(clearTimeout);
    // Mount-once choreography: the shared values are stable identities.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <View style={styles.root}>
      {children}
      {visible ? (
        <Animated.View style={[StyleSheet.absoluteFill, overlayStyle]}>
          <LaunchSplash fill={fill} />
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.ground },
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: C.ground,
  },
});

export default LaunchSplashGate;
