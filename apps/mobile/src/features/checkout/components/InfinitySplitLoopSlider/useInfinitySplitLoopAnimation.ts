import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture } from 'react-native-gesture-handler';
import {
  Extrapolation,
  interpolate,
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
import { usePaymentTone } from './usePaymentTone';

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
 *
 * What the halves do at the join is a single `unified` value rather than three
 * separate animations, because they must be one gesture: the puck dissolves
 * exactly as fast as the whole mark appears in the same box, and the halo is a
 * function of the same number. Three `withTiming`s that merely started together
 * would drift apart on a slow frame, and the customer would see a puck and a logo
 * at the same time.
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
  /* 0 = two pieces, 1 = one emblem, glowing. See the note in the docstring. */
  const unified = useSharedValue(0);
  const maxSlide = sliderTravel(trackWidth);
  const isConfirmed = paid || snapped;

  const triggerHaptic = useCallback((type: 'start' | 'success') => {
    if (type === 'start') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, []);

  const playTone = usePaymentTone();

  const handleConfirm = useCallback(async () => {
    setSnapped(true);
    /* The tone is the commit's, not the drag's: it plays here, once, with the
       haptic that already fires — the two are one event. */
    playTone();
    try {
      await onComplete();
    } catch {
      /* The screen owns the error surface (it has the banner and the retry); all
         this hook must not do is die here and leave the emblem locked. */
    }
  }, [onComplete, playTone]);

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

  /*
   * The join, and the un-join.
   
   * `isConfirmed` is `paid || snapped`, so the document order is: halves touch at
   * the snap, the emblem blooms, and — if the server refuses — everything unwinds
   * when the screen drops `isLoading` and the hook clears `snapped`. Nothing here
   * decides whether the order succeeded; it only follows.
   */
  useEffect(() => {
    unified.value = withTiming(isConfirmed ? 1 : 0, { duration: isConfirmed ? 240 : 180 });
  }, [isConfirmed, unified]);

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

  /* Travel, and the hand-over: the puck leaves as the emblem arrives, in one
     style so the two can never be applied a frame apart. */
  const thumbAnimatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - unified.value,
    transform: [{ translateX: translateX.value }],
  }));

  /*
   * Only the width is animated now. The colour moved into a gradient inside the
   * trail (`TrackProgressTrail`): a flat tint across the whole drag computed to
   * `rgb(51,42,32)` over the near-black capsule, which the eye reads as brown
   * rather than as light. Mint is still reserved for an order the server has
   * actually taken, and that decision now travels to the trail as a boolean.
   */
  const fillAnimatedStyle = useAnimatedStyle(() => ({
    /* Distance travelled, not thumb position: the trail is the *light* behind the
       thumb, so an un-dragged control has almost none. Adding a thumb-width here
       (as the first version did) painted a gold block over a thumb that had not
       moved, which read as a permanently armed control. */
    width: translateX.value + SLIDER_CONSTANTS.PADDING,
    /* The trail is the thumb's light. Once the thumb leaves, its hard right edge
       would be left standing against the capsule, so most of it goes with it —
       the emblem brings its own glow. */
    opacity: 1 - unified.value * 0.7,
  }));

  const labelAnimatedStyle = useAnimatedStyle(() => {
    const progress = maxSlide > 0 ? translateX.value / maxSlide : 0;
    return {
      opacity: interpolate(progress, [0, 0.55], [1, 0], Extrapolation.CLAMP),
    };
  });

  /* Anticipation on the moving half: it leans in a few percent over the last
     fifth of the travel, so the join is not the first thing that moves. */
  /* The socket is scaffolding: once the two halves are one object it has nothing
     left to hold, so it dissolves with the puck and the emblem stands in the
     capsule on its own light. */
  const dockAnimatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - unified.value,
  }));

  const halfAnimatedStyle = useAnimatedStyle(() => {
    const progress = maxSlide > 0 ? translateX.value / maxSlide : 0;
    return {
      transform: [{ scale: interpolate(progress, [0.75, 1], [1, 1.06], Extrapolation.CLAMP) }],
    };
  });

  /*
   * The whole mark: struck-bell entry — small, past its size, settled — and the
   * light it throws. `1.06` of overshoot is deliberate and tiny; anything more
   * reads as a cartoon, anything less reads as a fade.
   */
  const emblemAnimatedStyle = useAnimatedStyle(() => ({
    opacity: unified.value,
    transform: [{ scale: interpolate(unified.value, [0, 0.6, 1], [0.82, 1.06, 1]) }],
  }));

  /* Two halos, same value, different curves: the wide one blooms softly and keeps
     a little light, the core flares and is gone. Separate styles rather than a
     multiplier inside the component, because a second `opacity` in the same array
     would be the property that wins — silently, and only for one layer. */
  const haloAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(unified.value, [0, 0.45, 1], [0, 0.8, 0.3], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(unified.value, [0, 0.5, 1], [0.6, 1.18, 1]) }],
  }));

  const haloWideAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(unified.value, [0, 0.45, 1], [0, 0.38, 0.14], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(unified.value, [0, 0.5, 1], [0.55, 1.14, 1]) }],
  }));

  return {
    isConfirmed,
    onTrackLayout,
    panGesture,
    thumbAnimatedStyle,
    dockAnimatedStyle,
    halfAnimatedStyle,
    fillAnimatedStyle,
    labelAnimatedStyle,
    emblemAnimatedStyle,
    haloAnimatedStyle,
    haloWideAnimatedStyle,
  };
};
