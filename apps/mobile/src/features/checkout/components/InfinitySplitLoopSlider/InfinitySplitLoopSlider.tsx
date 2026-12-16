import React, { useCallback } from 'react';
import { View } from 'react-native';

import { sliderStyles } from './InfinitySplitLoopSlider.styles';
import type { InfinitySplitLoopSliderProps } from './InfinitySplitLoopSlider.types';
import { LeftInfinityThumb } from './components/LeftInfinityThumb';
import { RightInfinityDock } from './components/RightInfinityDock';
import { TrackCenterPrompt } from './components/TrackCenterPrompt';
import { TrackProgressTrail } from './components/TrackProgressTrail';
import { UnifiedEmblem } from './components/UnifiedEmblem';
import { useInfinitySplitLoopAnimation } from './useInfinitySplitLoopAnimation';

/**
 * Infinity-Z split-loop slider — the last control before money leaves.
 *
 * Two halves of one emblem sit apart: the left half of the founder's mark rides the
 * thumb, the right half waits in its dock. Drag the left across and at 88 % the two
 * edges are flush — the mark is whole — then the puck dissolves, the whole emblem
 * blooms in its place with two halos of gold, one tone plays, and the track turns
 * mint as the row reads "Order Confirmed". Until then nothing is charged, and a
 * drag that falls short springs back without saying anything about it.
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
    dockAnimatedStyle,
    halfAnimatedStyle,
    fillAnimatedStyle,
    labelAnimatedStyle,
    emblemAnimatedStyle,
    haloAnimatedStyle,
    haloWideAnimatedStyle,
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
      <TrackProgressTrail animatedStyle={fillAnimatedStyle} paid={paid} />
      <TrackCenterPrompt
        amountLabel={amountLabel}
        isLoading={isLoading}
        isPaid={paid}
        reserveEmblemSpace={isConfirmed}
        promptLabel={promptLabel}
        promptSuffix={promptSuffix}
        confirmedLabel={confirmedLabel}
        animatedStyle={labelAnimatedStyle}
      />
      <RightInfinityDock locked={isConfirmed} animatedStyle={dockAnimatedStyle} />
      {/*
        Above the thumb on purpose: the puck fades out underneath it as this fades
        in, so the two are never both solid — and if a frame is late, the emblem is
        the one that is still visible.
      */}
      <UnifiedEmblem
        animatedStyle={emblemAnimatedStyle}
        haloAnimatedStyle={haloAnimatedStyle}
        haloWideAnimatedStyle={haloWideAnimatedStyle}
      />
      <LeftInfinityThumb
        gesture={panGesture}
        animatedStyle={thumbAnimatedStyle}
        halfAnimatedStyle={halfAnimatedStyle}
      />
    </View>
  );
};
