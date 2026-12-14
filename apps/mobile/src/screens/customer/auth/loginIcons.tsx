/**
 * The login screen's inline SVG icons.
 *
 * Extracted because the screen was 1119 lines against a 1118 budget, and the
 * icons were 170 of them — nine identical-shaped components that no reader of
 * the screen ever needs to see. Inline SVG rather than a font icon because font
 * icons fail to load on the web export, which is a real target here.
 */
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

import { BRAND_FAMILY } from '@zaff-it/shared/tokens';

import { GOLD_DEEP, GREEN, INK } from './authPalette';

/** Ink that reads on a filled disc — the brand's measured `onBrand`, not `#fff`. */
const WHITE = BRAND_FAMILY.onBrand;

export type IconProps = { size?: number; color?: string };

// Inline SVG icons (font icons can fail to load on web builds).
export const PhoneIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7 2.5h10a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z"
      stroke={color}
      strokeWidth={1.7}
    />
    <Path d="M10.5 18h3" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
  </Svg>
);

export const MailIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M3 6.5h18v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11Z" stroke={color} strokeWidth={1.7} />
    <Path d="m3.5 7.5 8.5 6 8.5-6" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
  </Svg>
);

export const GlobeIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.7} fill="none" />
    <Path
      d="M3 12h18M12 3c3 3.6 3 14.4 0 18M12 3c-3 3.6-3 14.4 0 18"
      stroke={color}
      strokeWidth={1.5}
      fill="none"
    />
  </Svg>
);

export const ChevronDownIcon = ({ size = 13, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M5 9l7 7 7-7"
      stroke={color}
      strokeWidth={2.6}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChevronRightIcon = ({ size = 20, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M9 5l7 7-7 7"
      stroke={color}
      strokeWidth={2.4}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChevronLeftIcon = ({ size = 16, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M15 5l-7 7 7 7"
      stroke={color}
      strokeWidth={2.4}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const CheckIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M5 13l4.5 4.5L19 7"
      stroke={color}
      strokeWidth={2.6}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChatIcon = ({ size = 26, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M4 4.5h16v11H10l-6 4.2V4.5z"
      stroke={color}
      strokeWidth={1.9}
      fill="none"
      strokeLinejoin="round"
    />
    <Path d="M8 8.6h8M8 12h5" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
  </Svg>
);

export const FingerprintIcon = ({ size = 28, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M12 20c-1.5 0-2.6-.7-3.6-1.7M12 3.2c4.8 0 8.6 3.4 8.6 8"
      stroke={color}
      strokeWidth={1.7}
      fill="none"
      strokeLinecap="round"
    />
    <Path
      d="M3.4 11.2C3.4 6.7 7.2 3.2 12 3.2s8.6 3.5 8.6 8c0 3.2-.7 6.4-2.3 8.8"
      stroke={color}
      strokeWidth={1.7}
      fill="none"
      strokeLinecap="round"
    />
    <Path
      d="M6.6 11.6c0-3 2.4-5.4 5.4-5.4s5.4 2.4 5.4 5.4c0 3-.7 5.9-1.9 7.9"
      stroke={color}
      strokeWidth={1.7}
      fill="none"
      strokeLinecap="round"
    />
    <Path
      d="M9.4 11.8c0-1.5 1.2-2.7 2.6-2.7s2.6 1.2 2.6 2.7c0 2.7-.5 4.9-1.3 6.6"
      stroke={color}
      strokeWidth={1.7}
      fill="none"
      strokeLinecap="round"
    />
    <Path
      d="M3.6 15.4c.6 2 1.8 3.6 3.4 4.6"
      stroke={color}
      strokeWidth={1.7}
      fill="none"
      strokeLinecap="round"
    />
  </Svg>
);

export const RefreshIcon = ({ size = 15, color = GOLD_DEEP }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M20 12a8 8 0 1 1-2.4-5.7"
      stroke={color}
      strokeWidth={2}
      fill="none"
      strokeLinecap="round"
    />
    <Path
      d="M20 4.5V9h-4.6"
      stroke={color}
      strokeWidth={2}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const CheckCircleIcon = ({ size = 20, color = GREEN }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9.2} fill={color} />
    <Path
      d="M7.8 12.3l2.9 2.9 5.5-6"
      stroke={WHITE}
      strokeWidth={2.1}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

/**
 * Passkey errors surface raw GoTrue strings ("passkey_disabled",
 * "webauthn_disabled", "WebAuthn is not supported"). Map the ones we know to
 * an actionable line; anything else keeps the server text so support can debug.
 */
