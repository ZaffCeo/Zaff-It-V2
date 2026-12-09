/**
 * The ZAFF mark on the centre disc: a clean infinity loop.
 *
 * ## Why this is a path and not an <Image>
 *
 * The brand ships `assets/zaff-logo-mark.webp` — a gold infinity-Z. Placing that
 * artwork on the gold disc puts two low-contrast neighbours together, and at
 * 26dp its Z closes up into a smudge. A path fixes contrast (carbon ink on gold,
 * the same as the "ZAFF" wordmark below it), follows the theme, and stays crisp
 * at every density instead of being a 506px bitmap crushed into a thumbnail.
 *
 * ## Why the Z is not drawn separately
 *
 * It was tried, four ways: recoloured on the band, knocked out with a mask,
 * rebuilt as a bold glyph between two open lobes, and as a thinner band with a
 * heavy Z. At 26dp the first two turned the crossing into grey mush, and the
 * last two both collapsed to a blob — the Z's interior counters are smaller
 * than two device pixels on a 1x screen. The loop alone stays unmistakable at
 * this size, and the bold "ZAFF" directly underneath already spells the name.
 * Legibility wins over literalism: this is what the mark looks like when it has
 * to survive being 26dp wide.
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export interface ZaffDiscMarkProps {
  /** Outer width in dp. Height follows the mark's 2:1 aspect ratio. */
  size?: number;
  color: string;
}

/**
 * Authored in a 48 × 24 box — the source artwork's own 2:1 aspect — so one
 * uniform scale keeps every curve proportionally identical to it.
 *
 * The glyph is one filled band with an even-odd hole, not two stroked circles:
 * a stroke would need `strokeLinecap` tricks where the lobes meet and would
 * thicken unevenly on the tight inner curves at small sizes.
 */
const VIEW_W = 48;
const VIEW_H = 24;

const LOOP =
  // Outer contour: left lobe up and over, across the crossing, right lobe, back.
  'M 14.9 3.4 ' +
  'C 10.2 3.4 6.4 7.2 6.4 12 C 6.4 16.8 10.2 20.6 14.9 20.6 ' +
  'C 18.4 20.6 20.4 18.1 22.9 15.2 C 25.4 18.1 27.4 20.6 30.9 20.6 ' +
  'C 35.6 20.6 39.4 16.8 39.4 12 C 39.4 7.2 35.6 3.4 30.9 3.4 ' +
  'C 27.4 3.4 25.4 5.9 22.9 8.8 C 20.4 5.9 18.4 3.4 14.9 3.4 Z ' +
  // Inner contour, drawn in the same direction; `evenodd` punches it out.
  'M 14.9 6.6 ' +
  'C 17.9 6.6 19.7 8.9 22.9 12.9 C 26.1 8.9 27.9 6.6 30.9 6.6 ' +
  'C 34.1 6.6 36.4 9.1 36.4 12 C 36.4 14.9 34.1 17.4 30.9 17.4 ' +
  'C 27.9 17.4 26.1 15.1 22.9 11.1 C 19.7 15.1 17.9 17.4 14.9 17.4 ' +
  'C 11.7 17.4 9.4 14.9 9.4 12 C 9.4 9.1 11.7 6.6 14.9 6.6 Z';

export function ZaffDiscMark({ size = 26, color }: ZaffDiscMarkProps): React.ReactElement {
  return (
    <Svg
      width={size}
      height={(size * VIEW_H) / VIEW_W}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      // Decorative: the disc itself is the button and already carries the
      // route's accessible label, so the glyph is hidden from assistive tech to
      // avoid "ZAFF, image, ZAFF" on one tap target.
      //
      // `accessible={false}` is the only one of the hiding props that react-native-svg
      // forwards safely on every platform. `accessibilityElementsHidden` (iOS-only),
      // `importantForAccessibility` and `aria-hidden` are not part of SvgProps; on web
      // they reach the DOM as unknown attributes and React logs a hard error for each
      // one, which is what this component was doing on every mount.
      accessible={false}
    >
      <Path d={LOOP} fill={color} fillRule="evenodd" />
    </Svg>
  );
}

export default ZaffDiscMark;
