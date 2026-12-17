/**
 * "Complete ∞ to pay" — the swipe slider that places the order.
 *
 * ```
 *   ready        │  mid-swipe            │  paid
 *   ╭──────────╮ │  ╭▓▓▓▓▓▓▓▓▓░░░░░░░╮   │  ╭───────────────╮
 *   │ C→  »»  ←Z│ │  │ C════════►      │   │ ✓ Order …  ∞  │
 *   ╰──────────╯ │  ╰─────────────────╯   │  ╰───────────────╯
 * ```
 *
 * ## Why a slider instead of a button
 *
 * Paying is the one irreversible thing on this screen, and a thumb that has to travel
 * 85 % of the track cannot happen by accident while scrolling. The number is on the
 * track the whole way, so the amount is read *while* the commitment is made — not
 * before it, in a total the eye has already passed.
 *
 * ## Why the halves are two images and not one animation
 *
 * The Z is one mark split across the dragging half and the static half: they meet
 * visually when the thumb reaches the end, and the locked logo takes over. That is
 * three states of one idea, drawn once each, rather than a morph nothing can verify.
 *
 * ## Rules this obeys
 *
 * - **No `runOnJS` inside the render path** — only in gesture callbacks, where it
 *   belongs; every animation is a worklet on the UI thread.
 * - **`locked` is a shared value, not React state**, so the end of the swipe never waits
 *   on a re-render. `isConfirmed` exists only to disable the gesture afterwards.
 * - **Haptics are optional** — `.catch(() => {})` on both, because a device without a
 *   taptic engine must still be able to pay.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Image, type ImageSourcePropType, type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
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
import Ionicons from '@expo/vector-icons/Ionicons';

import { BRAND_COLORS } from '@zaff-it/shared/tokens';

export interface InfinityZSliderAssets {
  track: ImageSourcePropType;
  thumbRing: ImageSourcePropType;
  leftHalf: ImageSourcePropType;
  rightHalf: ImageSourcePropType;
  chevrons: ImageSourcePropType;
  trail: ImageSourcePropType;
  lockedLogo: ImageSourcePropType;
}

/** The bundled set. Callers pass their own only if a theme ever needs to. */
export const INFINITY_Z_ASSETS: InfinityZSliderAssets = {
  track: require('../../../../assets/slider/z-track.webp'),
  thumbRing: require('../../../../assets/slider/z-thumb-ring.webp'),
  leftHalf: require('../../../../assets/slider/z-left-half.webp'),
  rightHalf: require('../../../../assets/slider/z-right-half.webp'),
  chevrons: require('../../../../assets/slider/z-chevrons.webp'),
  trail: require('../../../../assets/slider/z-trail.webp'),
  lockedLogo: require('../../../../assets/slider/z-locked-logo.webp'),
};

export interface InfinityZSplitLoopSliderProps {
  amount: number;
  assets?: InfinityZSliderAssets;
  onConfirm: () => void;
  disabled?: boolean;
  height?: number;
  currencySymbol?: string;
  /** Labels are the caller's job — four locales live there, not here. */
  promptPrefix?: string;
  promptSuffix?: string;
  confirmedLabel?: string;
}

const SNAP_THRESHOLD = 0.85;
const PADDING = 5;

export const InfinityZSplitLoopSlider: React.FC<InfinityZSplitLoopSliderProps> = ({
  amount,
  assets = INFINITY_Z_ASSETS,
  onConfirm,
  disabled = false,
  height = 68,
  currencySymbol = '₹',
  promptPrefix = 'Slide to pay',
  promptSuffix = '',
  confirmedLabel = 'Order confirmed',
}) => {
  const [trackWidth, setTrackWidth] = useState(320);
  const [isConfirmed, setIsConfirmed] = useState(false);

  const thumbSize = height - PADDING * 2;
  const maxTranslate = Math.max(trackWidth - thumbSize - PADDING * 2, 1);

  const translateX = useSharedValue(0);
  const locked = useSharedValue(0);
  const chevronPulse = useSharedValue(0);

  useEffect(() => {
    chevronPulse.value = withRepeat(
      withSequence(withTiming(1, { duration: 750 }), withTiming(0.35, { duration: 750 })),
      -1,
      true,
    );
  }, [chevronPulse]);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  }, []);

  const triggerConfirm = useCallback(() => {
    setIsConfirmed(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onConfirm();
  }, [onConfirm]);

  const triggerStartHaptic = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const panGesture = Gesture.Pan()
    .enabled(!disabled && !isConfirmed)
    .onBegin(() => {
      runOnJS(triggerStartHaptic)();
    })
    .onUpdate((e) => {
      if (locked.value === 1) return;
      translateX.value = Math.min(Math.max(e.translationX, 0), maxTranslate);
    })
    .onEnd(() => {
      if (locked.value === 1) return;
      const progress = translateX.value / maxTranslate;
      if (progress >= SNAP_THRESHOLD) {
        translateX.value = withSpring(maxTranslate, { damping: 16, stiffness: 180 });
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
        interpolate(progress, [0, 0.08, 0.9, 1], [0, 1, 1, 0], Extrapolation.CLAMP) * (1 - locked.value),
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
        scale: interpolate(translateX.value / maxTranslate, [0.7, 1], [1, 1.06], Extrapolation.CLAMP),
      },
    ],
  }));

  const promptStyle = useAnimatedStyle(() => {
    const progress = translateX.value / maxTranslate;
    return { opacity: interpolate(progress, [0, 0.45], [1, 0], Extrapolation.CLAMP) * (1 - locked.value) };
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
    <View style={[styles.container, { height }]} onLayout={handleLayout}>
      <Image source={assets.track} style={StyleSheet.absoluteFill} resizeMode="stretch" />

      <Animated.View style={[styles.trailWrap, { top: PADDING, bottom: PADDING, left: PADDING }, trailStyle]}>
        <Image source={assets.trail} style={styles.trailImage} resizeMode="stretch" />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.centerRow, { paddingLeft: thumbSize + 10, paddingRight: thumbSize + 10 }, promptStyle]}
      >
        <Animated.Image source={assets.chevrons} style={[styles.chevrons, chevronsAnimStyle]} resizeMode="contain" />
        <Text style={styles.promptText} numberOfLines={1}>
          {promptPrefix}{' '}
          <Text style={styles.goldAccent}>
            {currencySymbol}
            {amount}
          </Text>
          {promptSuffix ? ` ${promptSuffix}` : ''}
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.rightThumb, { width: thumbSize, height: thumbSize, right: PADDING, top: PADDING }, rightThumbStyle]}
      >
        <Image source={assets.thumbRing} style={StyleSheet.absoluteFill} resizeMode="contain" />
        <Image source={assets.rightHalf} style={styles.halfLoop} resizeMode="contain" />
      </Animated.View>

      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[styles.leftThumb, { width: thumbSize, height: thumbSize, left: PADDING, top: PADDING }, leftThumbStyle]}
        >
          <Image source={assets.thumbRing} style={StyleSheet.absoluteFill} resizeMode="contain" />
          <Image source={assets.leftHalf} style={styles.halfLoop} resizeMode="contain" />
        </Animated.View>
      </GestureDetector>

      <Animated.View pointerEvents="none" style={[styles.confirmedRow, confirmedLabelStyle]}>
        <View style={styles.checkCircle}>
          <Ionicons name="checkmark" size={16} color={BRAND_COLORS.charcoalBlack} />
        </View>
        <Text style={styles.confirmedText}>
          {confirmedLabel} ·{' '}
          <Text style={styles.confirmedAmount}>
            {currencySymbol}
            {amount}
          </Text>
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.lockedLogoWrap, { right: PADDING + 4, height: thumbSize }, lockedLogoStyle]}
      >
        <Image source={assets.lockedLogo} style={styles.lockedLogo} resizeMode="contain" />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', justifyContent: 'center', overflow: 'hidden', borderRadius: 999 },
  trailWrap: { position: 'absolute', overflow: 'hidden', borderRadius: 999 },
  trailImage: { width: '100%', height: '100%' },
  centerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  chevrons: { width: 34, height: 18 },
  promptText: { color: BRAND_COLORS.cream, fontSize: 14, fontWeight: '600', letterSpacing: 0.2 },
  goldAccent: { color: BRAND_COLORS.goldenYellowPressed, fontWeight: '700' },
  leftThumb: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  rightThumb: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  halfLoop: { width: '72%', height: '72%' },
  confirmedRow: { position: 'absolute', left: 16, flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 6 },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.successGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmedText: { color: BRAND_COLORS.cream, fontSize: 14, fontWeight: '700' },
  confirmedAmount: { fontWeight: '700' },
  lockedLogoWrap: { position: 'absolute', justifyContent: 'center', zIndex: 6 },
  lockedLogo: { width: 96, height: 52 },
});

export default InfinityZSplitLoopSlider;
