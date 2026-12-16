/**
 * The arithmetic and the states behind "swipe to pay" — no React, no gesture.
 *
 * A swipe-to-pay control looks like a gesture problem and is really a rule
 * problem: when does a drag count as a decision, what does the control claim
 * while the payment is in flight, and what stops a fat finger from spending
 * money. Those are answers over plain numbers, so they live here and are tested
 * without a renderer; `SwipeToPay.tsx` only paints them.
 *
 * ## Why swipe instead of a button, stated honestly
 *
 * The founder asked for the scene, and there is a real argument behind it: the
 * last action before money leaves is the one worth making deliberate. A tap is
 * an accident away; a drag across the width of the screen is not. What that
 * argument must *not* become is a control that is hard to operate — so the
 * threshold is generous (82 % of the travel, not 100 %), the control springs back
 * rather than punishing a short drag, and the same action is available to a
 * screen-reader user with one activation, same as the button it replaces.
 *
 * ## The threshold, and why not 1.0
 *
 * At 1.0 the thumb has to touch the wall, which on a small phone means swiping
 * into the gesture-inset at the screen edge. At 0.82 a deliberate swipe commits,
 * and a swipe that dies at the edge of the thumb's own width does not. Below 0.5
 * the control starts committing on what people do while scrolling.
 */

/** Fraction of the travel that commits the payment. */
export const SWIPE_COMMIT_AT = 0.82;

/** Gap between the thumb and the track's edge, in dp. */
export const SWIPE_INSET = 4;

export interface SwipePhaseInput {
  /** 0‥1 while dragging; 1 when committed. */
  progress: number;
  /** The payment is in flight. */
  submitting: boolean;
  /** The order is placed. */
  paid: boolean;
  /** The basket cannot be paid right now (nothing to pay, offline, blocked line). */
  blocked: boolean;
}

export type SwipePhase =
  /** At rest, waiting for a swipe. */
  | 'idle'
  /** A finger is on it and has moved. */
  | 'dragging'
  /** Past the threshold: letting go now pays. */
  | 'armed'
  /** Money is moving. */
  | 'paying'
  /** Done. */
  | 'paid'
  /** Nothing to pay, or something upstream is refusing. */
  | 'blocked';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * How far the thumb may travel, in dp.
 *
 * `thumbSize + inset` is subtracted from the track: a thumb that travels the full
 * width would hang over the track's rounded end, which reads as broken rather
 * than as done.
 */
export function travelDistance(input: {
  trackWidth: number;
  thumbSize: number;
  inset?: number;
}): number {
  const inset = input.inset ?? SWIPE_INSET;
  return Math.max(0, input.trackWidth - input.thumbSize - inset * 2);
}

/** Progress from a drag distance, clamped: a drag past the end is still the end. */
export function progressFromDx(dx: number, travel: number): number {
  if (travel <= 0) return 0;
  return clamp01(dx / travel);
}

/** Where the thumb sits, in dp from its resting place. */
export function thumbTranslate(progress: number, travel: number): number {
  return clamp01(progress) * Math.max(0, travel);
}

export function resolveSwipePhase(input: SwipePhaseInput): SwipePhase {
  // Order matters. A finished payment outranks everything: the control must not
  // fall back to "swipe" for the frame between the order landing and the screen
  // navigating away, or the customer can pay twice by swiping again.
  if (input.paid) return 'paid';
  if (input.blocked) return 'blocked';
  if (input.submitting) return 'paying';
  const progress = clamp01(input.progress);
  if (progress >= SWIPE_COMMIT_AT) return 'armed';
  if (progress > 0) return 'dragging';
  return 'idle';
}

/**
 * Did the customer mean it?
 *
 * Only a release past the threshold counts. `armed` is the *pre-release* state and
 * is deliberately not a commit: a payment must never fire while a finger is still
 * down, because the finger can still change its mind.
 */
export function shouldCommit(progress: number): boolean {
  return clamp01(progress) >= SWIPE_COMMIT_AT;
}

/** Screen-reader position of the control, as a percentage of its travel. */
export function swipeA11yValue(progress: number): {
  min: number;
  max: number;
  now: number;
  text: string;
} {
  const now = Math.round(clamp01(progress) * 100);
  return { min: 0, max: 100, now, text: `${now}%` };
}

/**
 * The state the control is in, in words the screen can show.
 *
 * Kept as a key rather than a sentence: copy belongs to i18n, and a component that
 * invents English would be the one place a new locale forgets.
 */
export type SwipeCopyKey = 'swipe' | 'release' | 'paying' | 'paid' | 'blocked';

export function swipeCopyKey(phase: SwipePhase): SwipeCopyKey {
  switch (phase) {
    case 'armed':
      return 'release';
    case 'paying':
      return 'paying';
    case 'paid':
      return 'paid';
    case 'blocked':
      return 'blocked';
    case 'dragging':
    case 'idle':
      return 'swipe';
  }
}
