import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { BRAND_COLORS, RADII } from '@zaff-it/shared/tokens';

import { usePaymentTone } from './usePaymentTone';

export interface InfinityZSliderAssets {
  track: ImageSourcePropType;
  trackLeft: ImageSourcePropType;
  trackMid: ImageSourcePropType;
  trackRight: ImageSourcePropType;
  thumbRing: ImageSourcePropType;
  leftHalf: ImageSourcePropType;
  rightHalf: ImageSourcePropType;
  chevrons: ImageSourcePropType;
  trail: ImageSourcePropType;
  lockedLogo: ImageSourcePropType;
}

/**
 * The founder's seven marks, already in the bundle, as the default asset set. Passing
 * `assets` overrides any of them; nothing here is redrawn.
 */
const DEFAULT_ASSETS: InfinityZSliderAssets = {
  track: require('../../../../assets/slider/z-track.webp'),
  trackLeft: require('../../../../assets/slider/z-track-left.webp'),
  trackMid: require('../../../../assets/slider/z-track-mid.webp'),
  trackRight: require('../../../../assets/slider/z-track-right.webp'),
  thumbRing: require('../../../../assets/slider/z-thumb-ring.webp'),
  leftHalf: require('../../../../assets/slider/z-left-half.webp'),
  rightHalf: require('../../../../assets/slider/z-right-half.webp'),
  chevrons: require('../../../../assets/slider/z-chevrons.webp'),
  trail: require('../../../../assets/slider/z-trail.webp'),
  lockedLogo: require('../../../../assets/slider/z-locked-logo.webp'),
};

export interface InfinityZSplitLoopSliderProps {
  /** The amount, already formatted by the screen's own formatter. */
  amountLabel: string;
  /** Text before the ∞, e.g. "Complete ∞". */
  promptLabel: string;
  /** Text after the amount, e.g. "to Pay". */
  promptSuffix: string;
  /** Confirmed row's lead, e.g. "Order Confirmed". */
  confirmedLabel: string;
  a11yLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
  /** The screen owns payment; when it says paid, the control locks. */
  paid?: boolean;
  height?: number;
  assets?: Partial<InfinityZSliderAssets>;
  testID?: string;
}

const SNAP_THRESHOLD = 0.85;
const PADDING = 5;
/** Cap width as a share of the plate's height — the art's own proportion (60 of 111). */
const CAP_RATIO = 60 / 111;
/** Plate height as a share of its width; small, because the art is 644x111. */
const PLATE_ASPECT = 644 / 111;

export const InfinityZSplitLoopSlider: React.FC<InfinityZSplitLoopSliderProps> = ({
  amountLabel,
  promptLabel,
  promptSuffix,
  confirmedLabel,
  a11yLabel,
  onConfirm,
  disabled = false,
  paid = false,
  height = 68,
  assets,
  testID = 'infinity-z-split-loop-slider',
}) => {
  const art = { ...DEFAULT_ASSETS, ...assets };
  const [trackWidth, setTrackWidth] = useState(320);

  /*
   * Height follows the plate art unless the caller asked for less. A single stretched image
   * in a box of a different shape is drawn by the browser with object-fit: cover, and cover
   * crops the rounded ends — the bug the founder photographed twice. The plate is therefore
   * drawn in three pieces below, and this keeps them all at the art's proportion.
   */
  const plateHeight = Math.max(48, Math.min(height, Math.round(trackWidth / PLATE_ASPECT)));
  const capWidth = Math.round(plateHeight * CAP_RATIO);
  const thumbSize = plateHeight - PADDING * 2;
  const maxTranslate = Math.max(trackWidth - thumbSize - PADDING * 2, 1);

  const translateX = useSharedValue(0);
  const locked = useSharedValue(0);
  const chevronPulse = useSharedValue(0);

  const playTone = usePaymentTone();

  useEffect(() => {
    chevronPulse.value = withRepeat(
      withSequence(withTiming(1, { duration: 750 }), withTiming(0.35, { duration: 750 })),
      -1,
      true,
    );
  }, [chevronPulse]);

  useEffect(() => {
    if (paid) locked.value = withTiming(1, { duration: 280 });
  }, [paid, locked]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  }, []);

  const triggerConfirm = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    playTone();
    onConfirm();
  }, [onConfirm, playTone]);

  const triggerStartHaptic = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const panGesture = Gesture.Pan()
    /*
     * This capsule lives inside the checkout's ScrollView, so the pan has to say which
     * drags are its own — exactly the pair the sibling Infinity-Split slider already
     * carries (`useInfinitySplitLoopAnimation.ts`).
     *
     * Without them the parent scroll view competes for the touch: a vertical flick that
     * starts on the plate gets half-claimed and the page stops moving, and a horizontal
     * drag can be cancelled mid-travel so the thumb springs back — both of which read to
     * the customer as "slider kaam nahi kar raha", with no error anywhere.
     *
     * `activeOffsetX` keeps a tap-sized wobble from arming the drag; `failOffsetY` hands
     * the gesture back to the page the moment the finger travels further vertically than
     * horizontally.
     */
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    /* And it waits for a plate that has actually been measured.
     *
     * `maxTranslate` is clamped to at least 1, so a width of 0 does not divide by zero —
     * it does something worse: 1 becomes the whole travel, so a one-pixel twitch during
     * the first frame would read as 100 % and confirm the payment. A control that pays on
     * a twitch must not exist, so the gesture stays off until the plate is wide enough to
     * have a real travel. */
    .enabled(!disabled && !paid && trackWidth > thumbSize + PADDING * 2)
    .onBegin(() => {
      runOnJS(triggerStartHaptic)();
    })
    .onUpdate((event) => {
      if (locked.value === 1) return;
      translateX.value = Math.min(Math.max(event.translationX, 0), maxTranslate);
    })
    .onEnd(() => {
      if (locked.value === 1) return;
      const progress = translateX.value / maxTranslate;
      if (progress >= SNAP_THRESHOLD) {
        translateX.value = withSpring(maxTranslate, { damping: 16, stiffness: 180 });
        /*
         * eslint reads `locked` as a value an effect already depended on and refuses the
         * write. It is a shared value, not React state; the effect that mentions it exists
         * to drive it from `paid`, and the gesture can only run while `paid` is false, so
         * the two writers cannot race.
         */
        // eslint-disable-next-line react-hooks/immutability
        locked.value = withTiming(1, { duration: 280 });
        runOnJS(triggerConfirm)();
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 200 });
      }
    });

  const trailStyle = useAnimatedStyle(() => {
    const progress = translateX.value / maxTranslate;
    return {
      width: translateX.value + thumbSize * 0.55,
      opacity:
        interpolate(progress, [0, 0.08, 0.9, 1], [0, 1, 1, 0], Extrapolation.CLAMP) *
        (1 - locked.value),
    };
  });

  const leftThumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
    opacity: 1 - locked.value,
  }));

  const rightThumbStyle = useAnimatedStyle(() => ({
    opacity: 1 - locked.value,
    transform: [
      {
        scale: interpolate(
          translateX.value / maxTranslate,
          [0.7, 1],
          [1, 1.06],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const promptStyle = useAnimatedStyle(() => {
    const progress = translateX.value / maxTranslate;
    return {
      opacity: interpolate(progress, [0, 0.45], [1, 0], Extrapolation.CLAMP) * (1 - locked.value),
    };
  });

  const chevronsAnimStyle = useAnimatedStyle(() => ({
    opacity: chevronPulse.value,
    transform: [{ translateX: interpolate(chevronPulse.value, [0.35, 1], [-2, 4]) }],
  }));

  const lockedLogoStyle = useAnimatedStyle(() => ({
    opacity: locked.value,
    transform: [{ scale: interpolate(locked.value, [0, 1], [0.85, 1]) }],
  }));

  const confirmedLabelStyle = useAnimatedStyle(() => ({
    opacity: locked.value,
    transform: [{ translateX: interpolate(locked.value, [0, 1], [-12, 0]) }],
  }));

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ disabled }}
      style={[styles.container, { height: plateHeight }]}
      onLayout={handleLayout}
    >
      {trackWidth > capWidth * 2 ? (
        <View pointerEvents="none" style={styles.plate}>
          <Image
            source={art.trackLeft}
            style={{ width: capWidth, height: plateHeight }}
            resizeMode="stretch"
          />
          <Image
            source={art.trackMid}
            style={[styles.plateMid, { height: plateHeight }]}
            resizeMode="stretch"
          />
          <Image
            source={art.trackRight}
            style={{ width: capWidth, height: plateHeight }}
            resizeMode="stretch"
          />
        </View>
      ) : (
        <Image source={art.track} style={StyleSheet.absoluteFill} resizeMode="stretch" />
      )}

      <Animated.View
        pointerEvents="none"
        style={[styles.trailWrap, { top: PADDING, bottom: PADDING, left: PADDING }, trailStyle]}
      >
        <Image source={art.trail} style={styles.trailImage} resizeMode="stretch" />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.centerRow,
          { paddingLeft: thumbSize + 10, paddingRight: thumbSize + 10 },
          promptStyle,
        ]}
      >
        <Animated.Image
          source={art.chevrons}
          style={[styles.chevrons, chevronsAnimStyle]}
          resizeMode="contain"
        />
        <Text style={styles.promptText} numberOfLines={1}>
          {promptLabel} <Text style={styles.goldAccent}>{amountLabel}</Text>
          {promptSuffix ? ` ${promptSuffix}` : ''}
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.rightThumb,
          { width: thumbSize, height: thumbSize, right: PADDING, top: PADDING },
          rightThumbStyle,
        ]}
      >
        <Image source={art.thumbRing} style={StyleSheet.absoluteFill} resizeMode="contain" />
        <Image source={art.rightHalf} style={styles.halfLoop} resizeMode="contain" />
      </Animated.View>

      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[
            styles.leftThumb,
            { width: thumbSize, height: thumbSize, left: PADDING, top: PADDING },
            leftThumbStyle,
          ]}
        >
          <Image source={art.thumbRing} style={StyleSheet.absoluteFill} resizeMode="contain" />
          <Image source={art.leftHalf} style={styles.halfLoop} resizeMode="contain" />
        </Animated.View>
      </GestureDetector>

      <Animated.View pointerEvents="none" style={[styles.confirmedRow, confirmedLabelStyle]}>
        <View style={styles.checkCircle}>
          {/* A glyph, not an icon font: the repo forbids importing the vector-icons barrel
              (one import pulls every family into the bundle), and a check mark is a
              character. */}
          <Text style={styles.checkGlyph}>✓</Text>
        </View>
        <Text style={styles.confirmedText} numberOfLines={1}>
          {confirmedLabel} · <Text style={styles.confirmedAmount}>{amountLabel}</Text>
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.lockedLogoWrap, { right: PADDING + 4, height: thumbSize }, lockedLogoStyle]}
      >
        <Image source={art.lockedLogo} style={styles.lockedLogo} resizeMode="contain" />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: RADII.full,
  },
  plate: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  plateMid: { flex: 1 },
  trailWrap: { position: 'absolute', overflow: 'hidden', borderRadius: RADII.full },
  trailImage: { width: '100%', height: '100%' },
  centerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  chevrons: { width: 34, height: 18 },
  promptText: {
    color: BRAND_COLORS.cream,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  goldAccent: {
    color: BRAND_COLORS.goldenYellow,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  leftThumb: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  rightThumb: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  halfLoop: { width: '72%', height: '72%' },
  confirmedRow: {
    position: 'absolute',
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 6,
    right: 110,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.successGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkGlyph: { color: BRAND_COLORS.charcoalBlack, fontSize: 14, fontWeight: '900' },
  confirmedText: { color: BRAND_COLORS.cream, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  confirmedAmount: {
    color: BRAND_COLORS.successGreen,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  lockedLogoWrap: { position: 'absolute', justifyContent: 'center', zIndex: 6 },
  lockedLogo: { width: 96, height: 52 },
});
