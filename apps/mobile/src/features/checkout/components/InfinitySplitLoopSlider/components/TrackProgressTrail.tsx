import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { INFINITY_SLIDER_COLOURS as C } from '../InfinitySplitLoopSlider.theme';

interface TrackProgressTrailProps {
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
  /** The server has the order, so the light behind the thumb turns mint. */
  paid: boolean;
}

/**
 * The warm light that follows the thumb: transparent at the far end, bright at the
 * thumb, mint once the order is placed.
 *
 * The gradient is anchored to the *right* edge of this view, and the view's width
 * is the drag distance, so the bright stop always sits under the thumb no matter
 * where the thumb is. A flat tint was the first version and it turned the whole
 * capsule brown at full drag — the difference between "light the thumb casts" and
 * "a darker capsule" is entirely this falloff.
 */
export const TrackProgressTrail: React.FC<TrackProgressTrailProps> = ({ animatedStyle, paid }) => (
  <Animated.View pointerEvents="none" style={[sliderStyles.fillOverlay, animatedStyle]}>
    <LinearGradient
      pointerEvents="none"
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      colors={['transparent', 'transparent', paid ? C.trailConfirmed : C.trailArmed]}
      locations={[0, 0.35, 1]}
      style={StyleSheet.absoluteFill}
    />
  </Animated.View>
);
