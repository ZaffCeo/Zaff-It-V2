import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { sliderStyles } from '../InfinitySplitLoopSlider.styles';
import { INFINITY_SLIDER_COLOURS as C } from '../InfinitySplitLoopSlider.theme';
import { GoldGradientDefs } from './GoldGradientDefs';

interface RightInfinityDockProps {
  locked: boolean;
}

/** The waiting half: the right loop, mint once the order is placed. */
export const RightInfinityDock: React.FC<RightInfinityDockProps> = ({ locked }) => (
  <View
    pointerEvents="none"
    style={[sliderStyles.rightDock, locked && sliderStyles.rightDockLocked]}
  >
    <Svg width={36} height={36} viewBox="0 0 36 36" fill="none">
      <GoldGradientDefs id="zaffGoldRight" />
      <Path
        d="M14 25.5C17.5 29 24.5 29 28 24.8C31.2 21 31.2 15 28 11.2C24.5 7 17.5 7 14 10.5L8 16.5H14.5"
        stroke={locked ? C.dockLockedBorder : 'url(#zaffGoldRight)'}
        strokeWidth={4.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  </View>
);
