import React, { useCallback } from 'react';
import { View } from 'react-native';

import { sliderStyles } from './InfinitySplitLoopSlider.styles';
import type { InfinitySplitLoopSliderProps } from './InfinitySplitLoopSlider.types';
import { LeftInfinityThumb } from './components/LeftInfinityThumb';
import { RightInfinityDock } from './components/RightInfinityDock';
import { TrackCenterPrompt } from './components/TrackCenterPrompt';
import { TrackProgressTrail } from './components/TrackProgressTrail';
import { useInfinitySplitLoopAnimation } from './useInfinitySplitLoopAnimation';

/**
 * Infinity-Z split-loop slider — the last control before money leaves.
 *
 * Two halves of one emblem sit apart: the left loop rides the thumb, the right
 * loop waits in its dock. Drag the left across and at 88 % they snap together —
 * the emblem completes, the track turns mint, and the row reads "Order Confirmed".
 * Until then nothing is charged, and a drag that falls short springs back without
 * saying anything about it.
 *
 * Kept as the designer wrote it. The differences are all invisible to the eye and
 * each has a reason:
 *
 *   - Colours come from `InfinitySplitLoopSlider.theme.ts`, because a literal in a
 *     stylesheet is a colour the next palette change cannot reach.
 *   - Copy comes in as props, because the app ships four languages and this
 *     control would otherwise be the one piece of English left on the screen.
 *   - An `activate` accessibility action runs the same commit as a full swipe: a
 *     customer using VoiceOver has the same right to pay in one action.
 *   - `paid` comes from the screen, so a failed payment cannot leave a slider that
 *     says it was paid.
 */
export const InfinitySplitLoopSlider: React.FC<InfinitySplitLoopSliderProps> = ({
  amountLabel,
  promptLabel,
  promptSuffix,
  confirmedLabel,
  accessibilityLabel,
  onComplete,
  disabled = false,
  isLoading = false,
  paid = false,
  testID,
}) => {
  const {
    isConfirmed,
    onTrackLayout,
    panGesture,
    thumbAnimatedStyle,
    fillAnimatedStyle,
    labelAnimatedStyle,
  } = useInfinitySplitLoopAnimation({ disabled, isLoading, paid, onComplete });

  /* The gesture and the accessibility action must commit the same way; this is
     that one way. `handleConfirm` is called by the worklet's release handler. */
  const commitFromAccessibility = useCallback(() => {
    if (disabled || isLoading || isConfirmed) return;
    void onComplete();
  }, [disabled, isLoading, isConfirmed, onComplete]);

  return (
    <View
      testID={testID}
      onLayout={onTrackLayout}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || isLoading || isConfirmed, busy: isLoading }}
      accessibilityActions={[{ name: 'activate', label: accessibilityLabel }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') commitFromAccessibility();
      }}
      style={[
        sliderStyles.track,
        isConfirmed && sliderStyles.trackConfirmed,
        (disabled || isLoading) && sliderStyles.trackDisabled,
      ]}
    >
      <TrackProgressTrail animatedStyle={fillAnimatedStyle} />
      <TrackCenterPrompt
        amountLabel={amountLabel}
        isLoading={isLoading}
        isPaid={paid}
        promptLabel={promptLabel}
        promptSuffix={promptSuffix}
        confirmedLabel={confirmedLabel}
        animatedStyle={labelAnimatedStyle}
      />
      <RightInfinityDock locked={isConfirmed} />
      <LeftInfinityThumb gesture={panGesture} animatedStyle={thumbAnimatedStyle} />
    </View>
  );
};
