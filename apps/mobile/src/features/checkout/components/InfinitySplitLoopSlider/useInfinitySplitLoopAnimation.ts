import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture } from 'react-native-gesture-handler';
import {
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import {
  SLIDER_CONSTANTS,
  isSnapComplete,
  sliderTravel,
} from './InfinitySplitLoopSlider.constants';
import { INFINITY_SLIDER_COLOURS as C } from './InfinitySplitLoopSlider.theme';

interface UseInfinitySplitLoopParams {
  disabled: boolean;
  isLoading: boolean;
  paid: boolean;
  onComplete: () => Promise<void> | void;
}

/**
 * The slider's motion, exactly as the design specified it — with two behaviours
 * added, because a payment control has states a drawing does not:
 *
 *   1. **A finished order locks the control**, and it is `paid` from the screen
 *      that decides that, not a local flag. A local flag that says "confirmed"
 *      goes on saying it after a failed payment.
 *   2. **A failed attempt returns the thumb.** When the screen stops loading
 *      without the order having landed, the halves separate and the track stops
 *      claiming mint — otherwise the customer is looking at a paid slider for an
 *      order that does not exist.
 */
export const useInfinitySplitLoopAnimation = ({
  disabled,
  isLoading,
  paid,
  onComplete,
}: UseInfinitySplitLoopParams) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const [snapped, setSnapped] = useState(false);

  const translateX = useSharedValue(0);
  const maxSlide = sliderTravel(trackWidth);
  const isConfirmed = paid || snapped;

  const triggerHaptic = useCallback((type: 'start' | 'success') => {
    if (type === 'start') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, []);

  const handleConfirm = useCallback(async () => {
    setSnapped(true);
    try {
      await onComplete();
    } catch {
      /* The screen owns the error surface (it has the banner and the retry); all
         this hook must not do is die here and leave the emblem locked. */
    }
  }, [onComplete]);

  const onTrackLayout = useCallback((event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  }, []);

  /*
   * A declined payment has to visibly un-pay the slider. Watching the loading
   * edge is the only signal the slider needs: the screen says "in flight", then
   * it says "not in flight" — if the order had landed, `paid` is true by then.
   */
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !isLoading && !paid) {
      setSnapped(false);
      translateX.value = withTiming(0, { duration: 220 });
    }
    wasLoading.current = isLoading;
  }, [isLoading, paid, translateX]);

  const panGesture = Gesture.Pan()
    /*
     * The capsule lives inside the checkout's ScrollView, so the pan has to say
     * which drags are its own. `activeOffsetX` keeps a tap-sized wobble from
     * arming it; `failOffsetY` hands the gesture back to the page the moment the
     * finger travels further vertically than horizontally.
     *
     * Without these two lines a scroll that begins on the capsule is swallowed by
     * the thumb: the page stops for as long as the finger is on the control, and
     * the customer's answer is "the checkout is stuck". The design has no
     * ScrollView in the frame, so this is not in the drawing — it is the price of
     * putting a pan inside one.
     */
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .enabled(!disabled && !isLoading && !isConfirmed && maxSlide > 0)
    .onStart(() => {
      runOnJS(triggerHaptic)('start');
    })
    .onUpdate((event) => {
      translateX.value = Math.min(Math.max(0, event.translationX), maxSlide);
    })
    .onEnd(() => {
      const progress = maxSlide > 0 ? translateX.value / maxSlide : 0;
      if (isSnapComplete(progress)) {
        translateX.value = withSpring(maxSlide, { damping: 16, stiffness: 220 });
        runOnJS(triggerHaptic)('success');
        runOnJS(handleConfirm)();
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 180 });
      }
    });

  const thumbAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const fillAnimatedStyle = useAnimatedStyle(() => {
    const progress = maxSlide > 0 ? translateX.value / maxSlide : 0;
    return {
      width: translateX.value + SLIDER_CONSTANTS.THUMB_SIZE + SLIDER_CONSTANTS.PADDING,
      backgroundColor: interpolateColor(
        progress,
        [0, 0.85, 1],
        [C.trailIdle, C.trailArmed, C.trailConfirmed],
      ),
    };
  });

  const labelAnimatedStyle = useAnimatedStyle(() => {
    const progress = maxSlide > 0 ? translateX.value / maxSlide : 0;
    return {
      opacity: interpolate(progress, [0, 0.55], [1, 0], Extrapolation.CLAMP),
    };
  });

  return {
    isConfirmed,
    onTrackLayout,
    panGesture,
    thumbAnimatedStyle,
    fillAnimatedStyle,
    labelAnimatedStyle,
  };
};
