import React from 'react';
import { Defs, LinearGradient, Stop } from 'react-native-svg';

import { INFINITY_GOLD_STOPS } from '../InfinitySplitLoopSlider.theme';

export const GoldGradientDefs: React.FC<{ id?: string }> = ({ id = 'zaffGold' }) => (
  <Defs>
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      {INFINITY_GOLD_STOPS.map((stop) => (
        <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
      ))}
    </LinearGradient>
  </Defs>
);
