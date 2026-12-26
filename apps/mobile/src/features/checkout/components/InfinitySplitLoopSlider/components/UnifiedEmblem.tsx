import React from 'react';
import { Image } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { SLIDER_CONSTANTS } from '../InfinitySplitLoopSlider.constants';
import { INFINITY_SLIDER_COLOURS as C } from '../InfinitySplitLoopSlider.theme';
import { emblemSize } from './BrandEmblemHalf';

const MARK = require('../../../../../../assets/brand/zaff-infinity-mark.png');

/* Three concentric discs, all inside the 62 dp capsule so none of them is clipped
   into a band. Sized from the mark (84 wide, 40 tall). */
const HALO_WIDE = 58;
const HALO_MID = 44;
const HALO_CORE = 30;

interface UnifiedEmblemProps {
  /** Scale and opacity, driven by one value so the layers never separate. */
  animatedStyle: AnimatedStyle<Record<string, unknown>>;
  /** The two outer discs' bloom: softer, and it lingers a little. */
  haloWideAnimatedStyle: AnimatedStyle<Record<string, unknown>>;
  /** The hot core's flare; the colour is chosen here, the light there. */
  haloAnimatedStyle: AnimatedStyle<Record<string, unknown>>;
}

/**
 * The mark, whole, at the seam the two halves meet — and the light it throws.
 *
 * Paid is the one moment in the app that should feel like a *click*. The
 * choreography is deliberately short (about a third of a second) so it reads as a
 * confirmation rather than a cutscene:
 *
 *   1. the two halves arrive already flush, so this layer starts at the pixels
 *      they occupied and the swap itself is invisible — only the light changes;
 *   2. the mark settles from 0.82 to 1.06 and back to 1, the gesture a struck bell
 *      makes;
 *   3. three discs bloom behind it and decay — one wide and faint, one tighter,
 *      one hot — faded through the same value.
 *
 * Two things here were learned from a screenshot of the first export, not from
 * reasoning about styles:
 *
 *   - **No wash over the mark.** A mint disc behind the logo turned a gold emblem
 *     into a green sticker. Paid is said by the rim and the sentence; the artwork
 *     stays the founder's gold, because it is a photograph of gold, not a tint.
 *   - **Round discs, not ovals.** Width-relative discs were clipped by the 62 dp
 *     capsule into smears. Circles stay circles however the capsule clips them,
 *     and the falloff is faked with three opacities rather than a blur — because
 *     `shadowRadius` is iOS-only and a blur view is a dependency this control does
 *     not need.
 */
export const UnifiedEmblem: React.FC<UnifiedEmblemProps> = ({
  animatedStyle,
  haloAnimatedStyle,
  haloWideAnimatedStyle,
}) => {
  const { width, height } = emblemSize(SLIDER_CONSTANTS.EMBLEM_WIDTH);
  /* The light stays the founder's gold in every state. Mint belongs to the rim and
     the sentence — a green disc behind gold metal tints the artwork itself, because
     the mark's own pixels are translucent at its edges. `paid` therefore changes
     the capsule, not the light. */
  const halo = C.emblemHaloGold;
  const core = C.emblemCoreGold;

  return (
    <Animated.View pointerEvents="none" style={[sliderStyles.unifiedEmblem, animatedStyle]}>
      <Animated.View
        style={[
          sliderStyles.emblemHaloWide,
          /* Capped under the capsule's inner height: a disc taller than the track is
             clipped into a band, and a band reads as a washed rectangle rather than
             as light. */
          { width: HALO_WIDE, height: HALO_WIDE, borderRadius: HALO_WIDE, backgroundColor: halo },
          haloWideAnimatedStyle,
        ]}
      />
      <Animated.View
        style={[
          sliderStyles.emblemHaloWide,
          { width: HALO_MID, height: HALO_MID, borderRadius: HALO_MID, backgroundColor: halo },
          haloWideAnimatedStyle,
        ]}
      />
      <Animated.View
        style={[
          sliderStyles.emblemHaloCore,
          { width: HALO_CORE, height: HALO_CORE, borderRadius: HALO_CORE, backgroundColor: core },
          haloAnimatedStyle,
        ]}
      />
      <Image source={MARK} resizeMode="contain" style={{ width, height }} accessible={false} />
    </Animated.View>
  );
};
