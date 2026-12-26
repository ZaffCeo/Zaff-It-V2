/**
 * The Zaffy mark — the founder's own glyph: a shield-shaped helmet with two ear
 * points and one broad visor across it.
 *
 * ## Why this is the founder's artwork and not a drawn path
 *
 * The previous version was a hand-drawn approximation (two SVG paths, `M 24 9 L 13
 * 44 …`) written from a screenshot. The founder's verdict was that it is not the
 * mark, and they were right: the approximation had straight ear lines where the art
 * has a faceted crown, and a rounded-rectangle visor floating inside the outline
 * instead of the art's visor, which is cut into the silhouette and reaches the
 * sides. A logo is not something to approximate from a thumbnail.
 *
 * So the mark is the founder's PNG (`assets/zaffy/zaffy-mark.png`), cut out of its
 * white background to a real alpha channel so it can be tinted for any surface
 * without a second asset. It is a flat single-colour silhouette, which is exactly
 * what `tintColor` needs — the same trick the header's wordmark image uses.
 *
 * ## Why not the SVG path any more
 *
 * Two reasons, both practical: a path traced by eye is wrong at 44dp (it was), and
 * the founder now owns one canonical file. If the mark changes, one PNG changes
 * and every placement follows — the search capsule, the banner's eyebrow, the
 * assistant screen.
 */
import React from 'react';
import { Image } from 'expo-image';

export interface ZaffyMarkProps {
  /** Square edge in dp. */
  size?: number;
  /** Ink for the mark. The art carries alpha, so any colour tints cleanly. */
  color?: string;
  /** Rendered on a dark surface, where the mark must take the surface's ink. */
  inverted?: boolean;
  /** Rear surface colour, used when `inverted` (kept for the existing API). */
  surface?: string;
}

const MARK = require('../../../../assets/zaffy/zaffy-mark.webp');

export function ZaffyMark({
  size = 22,
  color = '#0F172A',
  inverted = false,
  surface = '#121416',
}: ZaffyMarkProps): React.ReactElement {
  return (
    <Image
      source={MARK}
      style={{ width: size, height: size }}
      contentFit="contain"
      tintColor={inverted ? surface : color}
      cachePolicy="memory-disk"
      accessibilityIgnoresInvertColors
      accessible={false}
    />
  );
}

export default ZaffyMark;
