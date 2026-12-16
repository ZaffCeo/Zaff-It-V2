import React from 'react';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { BrandEmblemHalf } from './BrandEmblemHalf';

interface RightInfinityDockProps {
  locked: boolean;
  /** Dissolves once the halves are one object; see the note in the hook. */
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
}

/**
 * The waiting half of the mark, in its dock.
 *
 * Unchanged in role, changed in substance: this used to be a hand-drawn loop in
 * brushed gold, and it is now the right half of the founder's own artwork, cut
 * from the logo file and registered to the dock's left edge. When the thumb
 * arrives, its half and this one are flush — the dock keeps ringing, so the two
 * pieces read as one emblem sitting in a gold socket rather than two pictures on
 * a track.
 *
 * Once the halves have met, `UnifiedEmblem` is drawn over this exact rectangle
 * (same width, same offset), so nothing has to be hidden here: the two layers are
 * pixel-identical and the crossfade between them is invisible.
 */
export const RightInfinityDock: React.FC<RightInfinityDockProps> = ({ locked, animatedStyle }) => (
  <Animated.View
    pointerEvents="none"
    style={[sliderStyles.rightDock, locked && sliderStyles.rightDockLocked, animatedStyle]}
  >
    <BrandEmblemHalf side="right" />
  </Animated.View>
);
