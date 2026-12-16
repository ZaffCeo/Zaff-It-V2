/**
 * The slider's geometry and its snap point — numbers, no React, no native import.
 *
 * These are the values the design was tuned with, and they are separated from the
 * stylesheet for one reason: a `node --test` file can assert them, and the feel of
 * a payment control is exactly the kind of thing that drifts by a few dp in a
 * refactor nobody looks at. 62 high, a 50 dp thumb, 6 dp of padding, and a snap at
 * 88 % of the travel.
 */
export const SLIDER_CONSTANTS = {
  TRACK_HEIGHT: 62,
  THUMB_SIZE: 50,
  PADDING: 6,
  SNAP_THRESHOLD: 0.88,
} as const;

/** How far the thumb may travel inside a track of `trackWidth`. */
export function sliderTravel(trackWidth: number): number {
  'worklet';
  return Math.max(0, trackWidth - SLIDER_CONSTANTS.THUMB_SIZE - SLIDER_CONSTANTS.PADDING * 2);
}

/**
 * Is this drag far enough to pay?
 *
 * Pulled out of the gesture worklet so the rule can be read (and tested) as a
 * rule. The worklet calls it; nothing about the call is animated.
 */
export function isSnapComplete(progress: number): boolean {
  'worklet';
  if (!Number.isFinite(progress)) return false;
  return progress >= SLIDER_CONSTANTS.SNAP_THRESHOLD;
}

/** Drag distance as a fraction of the travel, clamped both ways. */
export function sliderProgress(translationX: number, trackWidth: number): number {
  'worklet';
  const travel = sliderTravel(trackWidth);
  if (travel <= 0) return 0;
  return Math.min(1, Math.max(0, translationX / travel));
}
