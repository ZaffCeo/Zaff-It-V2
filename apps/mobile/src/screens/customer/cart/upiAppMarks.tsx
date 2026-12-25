import React from 'react';
import Svg, { Path } from 'react-native-svg';

export type UpiApp = 'paytm' | 'googlepay' | 'other';

/**
 * Neutral "any UPI app" mark: a card slot with an arrow leaving it. Ours, not borrowed,
 * so no external payment brand logo appears in the UI.
 */
export function AnyUpiMark({ size = 26, color }: { size?: number; color: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path
        d="M3.5 7.5h11a1.5 1.5 0 0 1 1.5 1.5v2.2M3.5 7.5A1.5 1.5 0 0 0 2 9v6a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 16 15v-1.7"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M14.2 4.6h5.3m0 0-2.1-2.1m2.1 2.1-2.1 2.1"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
