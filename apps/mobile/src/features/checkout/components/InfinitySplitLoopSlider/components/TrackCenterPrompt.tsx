import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { INFINITY_SLIDER_COLOURS as C } from '../InfinitySplitLoopSlider.theme';

interface TrackCenterPromptProps {
  amountLabel: string;
  isLoading: boolean;
  /**
   * The order actually landed. Deliberately *not* `snapped`: the halves meet at
   * 88 % of the drag, which happens a moment before the server has agreed, and a
   * control that says "Order Confirmed" during that moment is lying.
   */
  isPaid: boolean;
  promptLabel: string;
  promptSuffix: string;
  confirmedLabel: string;
  /**
   * The emblem is parked at the right end and glowing, so the row has to stay out
   * of its way. Set from the same `isConfirmed` the emblem uses, so the two cannot
   * disagree about whether the mark is there.
   */
  reserveEmblemSpace?: boolean;
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
}

export const TrackCenterPrompt: React.FC<TrackCenterPromptProps> = ({
  amountLabel,
  isLoading,
  isPaid,
  promptLabel,
  promptSuffix,
  confirmedLabel,
  reserveEmblemSpace = false,
  animatedStyle,
}) => {
  if (isPaid) {
    return (
      <View
        pointerEvents="none"
        style={[
          sliderStyles.labelWrapper,
          reserveEmblemSpace && sliderStyles.labelWrapperConfirmed,
        ]}
        testID="checkout-slider-confirmed"
        /*
         * A confirmation is an announcement, not a picture. On Android this makes
         * TalkBack read the row when it appears — the shop has the order, and the
         * customer should not have to go looking for that.
         */
        accessibilityLiveRegion="polite"
      >
        <View style={sliderStyles.confirmedRow}>
          <View style={sliderStyles.checkBadge}>
            <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
              <Path
                d="M5 13L9 17L19 7"
                stroke={C.confirmedTick}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
          <Text style={sliderStyles.confirmedText}>
            {confirmedLabel} • <Text style={sliderStyles.confirmedAmount}>{amountLabel}</Text>
          </Text>
        </View>
      </View>
    );
  }

  return (
    <Animated.View pointerEvents="none" style={[sliderStyles.labelWrapper, animatedStyle]}>
      {isLoading ? (
        <ActivityIndicator color={C.spinner} size="small" />
      ) : (
        <Text style={sliderStyles.labelText}>
          {promptLabel.replace('∞', '').trim()} <Text style={sliderStyles.infinityGlyph}>∞</Text>
          {promptSuffix ? ` ${promptSuffix}` : ''} {amountLabel}
        </Text>
      )}
    </Animated.View>
  );
};
