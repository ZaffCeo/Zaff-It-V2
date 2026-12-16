import React from 'react';
import { GestureDetector, GestureType } from 'react-native-gesture-handler';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { GoldGradientDefs } from './GoldGradientDefs';

interface LeftInfinityThumbProps {
  gesture: GestureType;
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
}

/** The moving half: the left loop of the Infinity-Z emblem, in brushed gold. */
export const LeftInfinityThumb: React.FC<LeftInfinityThumbProps> = ({ gesture, animatedStyle }) => (
  <GestureDetector gesture={gesture}>
    <Animated.View style={[sliderStyles.thumb, animatedStyle]}>
      <Svg width={36} height={36} viewBox="0 0 36 36" fill="none">
        <GoldGradientDefs id="zaffGoldLeft" />
        <Path
          d="M22 10.5C18.5 7 11.5 7 8 11.2C4.8 15 4.8 21 8 24.8C11.5 29 18.5 29 22 25.5L28 19.5H21.5"
          stroke="url(#zaffGoldLeft)"
          strokeWidth={4.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M19 14H28L20 22"
          stroke="url(#zaffGoldLeft)"
          strokeWidth={3.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  </GestureDetector>
);
