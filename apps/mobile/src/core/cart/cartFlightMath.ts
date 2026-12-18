/**
 * The arithmetic behind the fly-to-cart token, as data.
 *
 * The layer itself is a worklet on the UI thread, which a `node --test` run
 * cannot execute. But the part that can be *wrong* is not the threading — it is
 * the four numbers the worklet writes every frame: where the token is on each
 * axis, how big it is, and how opaque it is. Those are pure functions of two
 * progress values, so they live here and are tested here, and the worklet is
 * reduced to reading them.
 *
 * Keeping them out of the component also means the arc can be checked without a
 * renderer: the old code's `interpolate({ outputRange: [1, 0] })` opacity was a
 * fade *out* dressed as a progress value, and that inversion is exactly the kind
 * of bug a screenshot of a 560ms flight will never show you.
 */

/**
 * Token diameter — the Phase 2 spec's 36 dp.
 *
 * Two dp bigger than it was, and that is the point: at 34 the thumbnail read as a
 * *dot* on a 412 dp phone, and a dot has no identity — the flight is supposed to look
 * like the item you tapped going into the basket.
 */
export const TOKEN = 36;

/**
 * Flight timings, in ms — the spec's 420–480 ms window for an add.
 *
 * 560 was the old number, chosen when the arc was the only thing selling the motion.
 * The pill now has its own landing bump, so the token no longer has to *be* the
 * event: 460 sits in the middle of the window and keeps the arc legible without
 * making a tap feel like a wait.
 */
export const ADD_DURATION = 460;
export const REMOVE_DURATION = 420;

/**
 * The fade covers the last 26% of the flight and is written as its own value.
 *
 * `delay` on a shared value would have delayed the movement too, so the fade gets
 * its own shorter duration that starts when the travel is already 74% done.
 */
export const FADE_PORTION = 0.26;

export interface Point {
  x: number;
  y: number;
}

/** Scale the token starts and ends at: shrink into the pill (add), grow (remove). */
export const ADD_SCALE: readonly [number, number] = [1, 0.35];
export const REMOVE_SCALE: readonly [number, number] = [0.5, 0.9];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Where the token's top-left corner is.
 *
 * `from` and `target` are CENTRE points, so TOKEN/2 is subtracted exactly once —
 * here, not at every read site.
 */
export function tokenOffset(from: Point, target: Point, t: number, arc: number) {
  return {
    x: from.x - TOKEN / 2 + (target.x - from.x) * t,
    y: from.y - TOKEN / 2 + (target.y - from.y) * arc,
  };
}

/**
 * The token's scale for a flight — `t` is the horizontal progress, as before.
 *
 * The endpoints are returned as written rather than computed: `lerp(1, 0.45, 1)`
 * is 0.44999999999999996 in binary floating point, and a resting scale that is
 * 5e-17 off the constant is the kind of thing that makes a golden-image test
 * fail on one machine and pass on another.
 */
export function tokenScale(kind: 'add' | 'remove', t: number): number {
  const [start, end] = kind === 'add' ? ADD_SCALE : REMOVE_SCALE;
  if (t <= 0) return start;
  if (t >= 1) return end;
  return lerp(start, end, t);
}

/**
 * Opacity from the fade value.
 *
 * The fade rises 0 -> 1 while the token goes opaque -> invisible, hence `1 - f`.
 * Written as a function so the inversion is stated once and tested, rather than
 * hiding inside an `outputRange` array where inverting it looks like a tweak.
 */
export function tokenOpacity(fade: number): number {
  return 1 - fade;
}
