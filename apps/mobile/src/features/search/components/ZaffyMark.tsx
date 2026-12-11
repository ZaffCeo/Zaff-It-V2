/**
 * The Zaffy mark: a cat-helmet silhouette — pointed ears, a broad visor, a
 * shield-curved jaw — drawn as two paths so it stays crisp at 18dp and at 200dp.
 *
 * ## Why a path and not the PNG
 *
 * The assistant's face already exists as `ask-zaffy-mark.png` (256×281, 3D-shaded,
 * with a highlight and a soft rim). That art is right on the banner, where it is
 * 96dp tall and reads as a character. It is wrong at 22dp inside a search capsule:
 * the shading collapses into mush, and the mark has to sit *level* with a 1.6dp
 * outline magnifier beside it. The reference puts a flat, geometric mark there —
 * the logo, not the mascot — so this is the logo: one stroke, one fill, no
 * gradients, which is also what makes it scale to a 44dp button without a second
 * asset.
 *
 * ## How it is drawn
 *
 * The outline is a single closed path stroked at 9% of the size, so the ear points
 * stay sharp at the miter while the jaw stays round. The visor is a filled rounded
 * rectangle that spans the head's inner width, exactly as the reference does it —
 * two shapes, no booleans, no clipping.
 */
import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export interface ZaffyMarkProps {
  /** Square edge in dp. */
  size?: number;
  /** Ink for the outline and the visor. */
  color?: string;
  /** Rendered on a dark surface: the visor knocks out to the surface instead. */
  inverted?: boolean;
  /** Rear surface colour, used to knock the visor out when `inverted`. */
  surface?: string;
}

/** The outline, in a 0–100 box. */
const OUTLINE = 'M 24 9 L 13 44 C 13 69 29 91 50 91 C 71 91 87 69 87 44 L 76 9 L 50 30 Z';

export function ZaffyMark({
  size = 22,
  color = '#0F172A',
  inverted = false,
  surface = '#121416',
}: ZaffyMarkProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path
        d={OUTLINE}
        fill="none"
        stroke={color}
        strokeWidth={9}
        strokeLinejoin="miter"
        strokeLinecap="round"
      />
      {/*
        The visor. On a light surface it is ink (the mark's own face); on a dark one
        it is the surface colour, so the visor reads as a window cut into the
        outline rather than a second dark shape on a dark button.
      */}
      <Rect x={26} y={40} width={48} height={26} rx={13} fill={inverted ? surface : color} />
    </Svg>
  );
}

export default ZaffyMark;
