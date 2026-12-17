/**
 * Slide to pay — the Infinity-Z, rebuilt from the founder's own marks.
 *
 * ```
 *  ready   ╭───────────────────────────────────────────────╮
 *          │ (Z  »»   Complete ∞ to Pay ₹420           Z)   │
 *          ╰───────────────────────────────────────────────╯
 *  paid    │ ✓ Order confirmed · ₹420        (gold ∞ glow)  │
 *          ╰───────────────────────────────────────────────╯
 * ```
 *
 * ## Why every pixel is an asset
 *
 * The track, the ring, the two halves of the mark, the chevrons, the trail and the
 * locked lockup are seven images the founder drew. Re-drawing any of them in SVG would
 * be a second logo, subtly different from the one on the poster, so this component only
 * positions art: each image is stretched to a box whose ratio comes from the file.
 *
 * ## Why it is smooth at 60 fps
 *
 * - One shared value drives everything: `x`. Text fade, trail width, thumb position and
 *   the locked reveal are all `useAnimatedStyle` off it — no React state during the
 *   drag, so no re-render per frame.
 * - Only `transform` and `opacity` animate in the common path. The trail is the one
 *   animated width, and it is a single small image, never the track.
 * - The gesture runs on the UI thread; `runOnJS` fires once per completed gesture
 *   (the confirm), not per frame.
 *
 * ## Why a slide and not a button
 *
 * Paying is irreversible. A thumb that must cross 86 % of the track cannot happen while
 * scrolling, and a thumb that stops short springs back — so the customer gets a second
 * look at the number before it is spent.
 */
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

import { usePaymentTone } from './usePaymentTone';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

export interface InfinityZPaySliderProps {
  amountLabel: string;
  promptLabel: string;
  promptSuffix: string;
  confirmedLabel: string;
  accessibilityLabel: string;
  onComplete: () => void;
  isLoading?: boolean;
  paid?: boolean;
  disabled?: boolean;
  height?: number;
  testID?: string;
}

const TRACK_HEIGHT = 64;
const PADDING = 5;
/*
 * The plate art is 658x111. On web, RN renders an Image into an absoluteFill box with
 * object-fit cover unless the box already has the art's own aspect — and cover crops the
 * pill's rounded ends, which is exactly what the founder saw: a dark band with the caps
 * sliced off and gold showing only in the corners. Deriving the height from the measured
 * width makes the box and the art the same shape, so no resize mode can crop it.
 */
const TRACK_ASPECT = 658 / 111;
const SNAP_THRESHOLD = 0.86;

const ART = {
  track: require('../../../../assets/slider/z-track.webp') as ImageSourcePropType,
  ring: require('../../../../assets/slider/z-thumb-ring.webp') as ImageSourcePropType,
  leftHalf: require('../../../../assets/slider/z-left-half.webp') as ImageSourcePropType,
  rightHalf: require('../../../../assets/slider/z-right-half.webp') as ImageSourcePropType,
  chevrons: require('../../../../assets/slider/z-chevrons.webp') as ImageSourcePropType,
  trail: require('../../../../assets/slider/z-trail.webp') as ImageSourcePropType,
  locked: require('../../../../assets/slider/z-locked-logo.webp') as ImageSourcePropType,
};

export const InfinityZPaySlider: React.FC<InfinityZPaySliderProps> = ({
  amountLabel,
  promptLabel,
  promptSuffix,
  confirmedLabel,
  accessibilityLabel,
  onComplete,
  isLoading = false,
  paid = false,
  disabled = false,
  height = TRACK_HEIGHT,
  testID = 'infinity-z-pay-slider',
}) => {
  const [trackWidth, setTrackWidth] = useState(320);
  /*
   * Never taller than the caller asked, never taller than the art's own proportion. On a
   * 360 pt screen that is ~58 pt instead of 64 — small enough to keep the row compact,
   * exact enough that the rim is the same thickness all the way round.
   */
  const barHeight = Math.max(44, Math.min(height, Math.round(trackWidth / TRACK_ASPECT)));
  const thumb = barHeight - PADDING * 2;
  const travel = Math.max(trackWidth - thumb - PADDING * 2, 1);

  const x = useSharedValue(0);
  const locked = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    /*
     * The chevrons breathe until the thumb moves. It is the only long animation on the
     * control and it stops mattering the moment the gesture starts.
     */
    pulse.value = withRepeat(
      withSequence(withTiming(1, { duration: 800 }), withTiming(0.4, { duration: 800 })),
      -1,
      true,
    );
  }, [pulse]);

  useEffect(() => {
    /* The screen owns the payment; when it says paid, the control locks. */
    if (paid) locked.value = withTiming(1, { duration: 260 });
  }, [paid, locked]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  }, []);

  /*
   * One gold tone, at the commit and nowhere else. It is the same file the previous slider
   * played — the sound was never the problem, it simply did not survive the rewrite.
   */
  const playTone = usePaymentTone();
  const finish = useCallback(() => {
    playTone();
    onComplete();
  }, [playTone, onComplete]);

  const pan = Gesture.Pan()
    .enabled(!disabled && !isLoading && !paid)
    .onUpdate((event) => {
      if (locked.value === 1) return;
      x.value = Math.min(Math.max(event.translationX, 0), travel);
    })
    .onEnd(() => {
      if (locked.value === 1) return;
      if (x.value / travel >= SNAP_THRESHOLD) {
        x.value = withSpring(travel, { damping: 18, stiffness: 190 });
        /*
         * eslint reads `locked` as "a value an effect already depended on" and refuses
         * the write. It is not React state — it is a shared value, and the effect that
         * mentions it exists precisely to drive it from `paid`. The gesture is the only
         * other writer, and only reachable while `paid` is false, so the two cannot race.
         */
        // eslint-disable-next-line react-hooks/immutability
        locked.value = withTiming(1, { duration: 260 });
        runOnJS(finish)();
      } else {
        x.value = withSpring(0, { damping: 20, stiffness: 210 });
      }
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    opacity: 1 - locked.value,
  }));

  const dockStyle = useAnimatedStyle(() => ({
    opacity: 1 - locked.value,
    transform: [{ scale: interpolate(x.value / travel, [0.7, 1], [1, 1.05], Extrapolation.CLAMP) }],
  }));

  const trailStyle = useAnimatedStyle(() => ({
    width: x.value + thumb * 0.5,
    opacity:
      interpolate(x.value / travel, [0, 0.1, 0.88, 1], [0, 1, 1, 0], Extrapolation.CLAMP) *
      (1 - locked.value),
  }));

  const promptStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value / travel, [0, 0.4], [1, 0], Extrapolation.CLAMP) * (1 - locked.value),
  }));

  const chevronStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ translateX: interpolate(pulse.value, [0.4, 1], [-2, 3]) }],
  }));

  const lockedStyle = useAnimatedStyle(() => ({
    opacity: locked.value,
    transform: [{ scale: interpolate(locked.value, [0, 1], [0.88, 1]) }],
  }));

  const doneStyle = useAnimatedStyle(() => ({
    opacity: locked.value,
    transform: [{ translateX: interpolate(locked.value, [0, 1], [-10, 0]) }],
  }));

  return (
    <View
      testID={testID}
      onLayout={onLayout}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || isLoading }}
      style={[styles.track, { height: barHeight }]}
    >
      <Image source={ART.track} style={StyleSheet.absoluteFill} resizeMode="stretch" />

      <Animated.View
        pointerEvents="none"
        style={[styles.trail, { top: PADDING, bottom: PADDING, left: PADDING }, trailStyle]}
      >
        <Image source={ART.trail} style={styles.fill} resizeMode="stretch" />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.promptRow, { paddingLeft: thumb + 4, paddingRight: thumb + 4 }, promptStyle]}
      >
        <Animated.Image source={ART.chevrons} style={[styles.chevrons, chevronStyle]} resizeMode="contain" />
        <Text style={styles.prompt} numberOfLines={1}>
          {promptLabel}{' '}
          {/* The amount is the largest thing on the control: it is the number being spent. */}
          <Text style={styles.amount}>{amountLabel}</Text>
          {promptSuffix ? <Text style={styles.prompt}> {promptSuffix}</Text> : null}
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.dock, { width: thumb, height: thumb, right: PADDING, top: PADDING }, dockStyle]}
      >
        <Image source={ART.ring} style={StyleSheet.absoluteFill} resizeMode="contain" />
        <Image source={ART.rightHalf} style={styles.half} resizeMode="contain" />
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View
          style={[styles.thumb, { width: thumb, height: thumb, left: PADDING, top: PADDING }, thumbStyle]}
        >
          <Image source={ART.ring} style={StyleSheet.absoluteFill} resizeMode="contain" />
          <Image source={ART.leftHalf} style={styles.half} resizeMode="contain" />
        </Animated.View>
      </GestureDetector>

      <Animated.View pointerEvents="none" style={[styles.doneRow, doneStyle]}>
        <View style={styles.check}>
          <Text style={styles.checkGlyph}>✓</Text>
        </View>
        <Text style={styles.done} numberOfLines={1}>
          {confirmedLabel} · <Text style={styles.doneAmount}>{amountLabel}</Text>
        </Text>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.lockedWrap, { right: PADDING + 2, height: thumb }, lockedStyle]}
      >
        <Image source={ART.locked} style={styles.lockedLogo} resizeMode="contain" />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  track: { width: '100%', overflow: 'hidden', borderRadius: 999, justifyContent: 'center' },
  fill: { width: '100%', height: '100%' },
  trail: { position: 'absolute', overflow: 'hidden', borderRadius: 999 },
  promptRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  chevrons: { width: 30, height: 16 },
  prompt: { color: BRAND_COLORS.cream, fontSize: 12.5, fontWeight: '600', flexShrink: 1 },
  amount: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 16,
    fontWeight: '800',
    /* Tabular so the number does not twitch as the trail slides under it. */
    fontVariant: ['tabular-nums'],
  },
  thumb: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  dock: { position: 'absolute', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  /*
   * 62 % of the puck: the founder's half-mark is drawn with air around it, so filling
   * the circle exactly would clip its outer glow.
   */
  half: { width: '62%', height: '62%' },
  doneRow: { position: 'absolute', left: 18, flexDirection: 'row', alignItems: 'center', gap: 9, zIndex: 6 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.successGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkGlyph: { color: BRAND_COLORS.charcoalBlack, fontSize: 13, fontWeight: '900' },
  done: { color: BRAND_COLORS.cream, fontSize: 14, fontWeight: '700' },
  doneAmount: {
    color: BRAND_COLORS.successGreen,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  lockedWrap: { position: 'absolute', justifyContent: 'center', zIndex: 6 },
  lockedLogo: { width: 112, height: 60 },
});

export default InfinityZPaySlider;
