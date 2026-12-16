import React from 'react';
import { Image, View } from 'react-native';

import { SLIDER_CONSTANTS } from '../InfinitySplitLoopSlider.constants';

/**
 * One half of the real ZAFF-IT mark.
 *
 * The previous version drew the emblem as two SVG strokes. It was close, and it
 * was wrong in the way that matters: a logo the founder can recognise at a glance
 * was being approximated by curves somebody guessed at, so the one place the brand
 * is touched during payment was the one place it was not actually the brand.
 *
 * This renders the founder's own artwork — `assets/brand/zaff-infinity-mark.png`,
 * cut from `zaff-logo-mark.webp` with the black backplate keyed out of the alpha —
 * inside a box exactly half as wide as the mark, so the visible part is a true
 * half rather than a cropped guess.
 *
 * The halves are registered by construction: `EMBLEM_WIDTH` equals the thumb, the
 * left half is pinned to the thumb's right edge and the right half to the dock's
 * left edge, and the dock sits exactly one thumb-width from the end of the travel.
 * At full slide the two edges touch and the mark is whole — the geometry does the
 * joining, not a second drawing of it.
 */
const MARK = require('../../../../../../assets/brand/zaff-infinity-mark.png');

/**
 * Native aspect of the cut-out file, so a change of asset cannot distort it.
 * Exported because the stylesheet sizes the whole emblem too, and two copies of
 * this number is exactly how a logo ends up stretched.
 */
export const EMBLEM_ASPECT = 384 / 182;
const MARK_ASPECT = EMBLEM_ASPECT;

export const EMBLEM_HEIGHT = Math.round((SLIDER_CONSTANTS.EMBLEM_WIDTH / MARK_ASPECT) * 10) / 10;

export const emblemSize = (width: number) => ({
  width,
  height: Math.round((width / MARK_ASPECT) * 10) / 10,
});

interface BrandEmblemHalfProps {
  /** Which side of the mark this box shows. */
  side: 'left' | 'right';
}

export const BrandEmblemHalf: React.FC<BrandEmblemHalfProps> = ({ side }) => {
  const { width, height } = emblemSize(SLIDER_CONSTANTS.EMBLEM_WIDTH);
  const halfWidth = width / 2;

  return (
    <View style={{ width: halfWidth, height, overflow: 'hidden' }}>
      <Image
        source={MARK}
        resizeMode="contain"
        /* The whole mark, shifted so this window lands on one half of it. */
        style={{
          position: 'absolute',
          top: 0,
          width,
          height,
          left: side === 'left' ? 0 : -halfWidth,
        }}
      />
    </View>
  );
};
