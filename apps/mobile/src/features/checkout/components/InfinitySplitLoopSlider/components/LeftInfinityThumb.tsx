import React from 'react';
import { GestureDetector, GestureType } from 'react-native-gesture-handler';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { BrandEmblemHalf } from './BrandEmblemHalf';

interface LeftInfinityThumbProps {
  gesture: GestureType;
  /** Translation, and the fade that hands the box over to the whole emblem. */
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
  /** Fades the half out as the whole emblem takes over at the other end. */
  halfAnimatedStyle: AnimatedStyle<Record<string, unknown>>;
}

/**
 * The moving half of the mark, riding a gold puck.
 *
 * The puck is still the thing the thumb grabs — a 25 dp half-emblem would be a
 * miserable target — but the *picture* on it is the founder's real artwork, pinned
 * to the puck's right edge. That edge is what meets the dock: at the end of the
 * travel the puck sits exactly where the dock's right half begins, so the two
 * pictures touch and the mark becomes one object before a single pixel of the
 * glow layer is drawn.
 */
export const LeftInfinityThumb: React.FC<LeftInfinityThumbProps> = ({
  gesture,
  animatedStyle,
  halfAnimatedStyle,
}) => (
  <GestureDetector gesture={gesture}>
    <Animated.View style={[sliderStyles.thumb, animatedStyle]}>
      <Animated.View style={[sliderStyles.thumbHalf, halfAnimatedStyle]}>
        <BrandEmblemHalf side="left" />
      </Animated.View>
    </Animated.View>
  </GestureDetector>
);
