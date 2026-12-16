import React from 'react';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';

interface TrackProgressTrailProps {
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
}

/** The warm wash that follows the thumb: gold while dragging, mint when armed. */
export const TrackProgressTrail: React.FC<TrackProgressTrailProps> = ({ animatedStyle }) => (
  <Animated.View pointerEvents="none" style={[sliderStyles.fillOverlay, animatedStyle]} />
);
