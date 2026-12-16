/**
 * The swipe-to-pay skin — every number and colour the scene draws with.
 *
 * This file exists so the design code can land in one place. `SwipeToPay.tsx`
 * owns the gesture, the states and the accessibility; nothing in it is a literal
 * colour. When the founder's scene arrives, this is the file it replaces, and the
 * behaviour underneath does not need to be re-verified.
 *
 * The values below are the app's own warm-minimalist roles rather than a new
 * palette: the track is the CTA's soft tint, the thumb is the CTA fill (white ink
 * at 4.80:1), and the travel end is the same fill at full strength. A swipe control
 * painted in a second green would look like a different product.
 */
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { PILL_RADIUS, WARM } from '@zaff-it/shared/warm';

/** Track geometry, in dp. 56 is the height of the primary button it replaces. */
export const TRACK_HEIGHT = 56;
/** The thumb is inset from the track by `SWIPE_INSET` on every side. */
export const THUMB_SIZE = TRACK_HEIGHT - 8;
export const TRACK_RADIUS = PILL_RADIUS;
export const THUMB_RADIUS = PILL_RADIUS;

export const SKIN = {
  /** Resting track: the CTA's own tint, quiet enough for a label to sit on. */
  track: WARM.ctaSoft,
  /** Track border, drawn only while idle so the control reads as a control. */
  trackBorder: WARM.sandBorder,
  /** The trail behind the thumb, as it fills. */
  trail: WARM.cta,
  /** Thumb fill. Carries the arrow; white on it is 4.80:1. */
  thumb: WARM.cta,
  /** Thumb's pressed shade. */
  thumbActive: WARM.ctaHover,
  /** Label colour on the resting track. `cta` on its own tint is AA. */
  label: WARM.cta,
  /** Label once the payment is armed or in flight — reversed onto the fill. */
  labelOnFill: SURFACE_CREAM.onPrimary,
  /** Blocked: the label stops being an instruction and becomes a reason. */
  blockedLabel: WARM.faint,
  blockedTrack: WARM.sandTint,
  /** Paid: the check sits in the same green, so success is not a new colour system. */
  paid: WARM.cta,
  icon: SURFACE_CREAM.onPrimary,
} as const;

/** Label typography. 15/600 is the primary button's own weight. */
export const LABEL = {
  fontSize: 15,
  fontWeight: '600' as const,
  letterSpacing: 0.2,
};

/** How long the thumb takes to snap back when a swipe falls short, in ms. */
export const SPRING_BACK_MS = 180;
/** How long a committed thumb takes to reach the end before the request fires. */
export const COMMIT_MS = 140;
