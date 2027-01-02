/**
 * Geometry for the sticky basket pill's *crescent saddle*.
 *
 * ```text
 *        ╭──────────────────────────────╮   ← pill (48dp, espresso, gold rim)
 *        │  ⬤⬤⬤ 3 Items      ₹324  ▮▮▮ │
 *        ╰──────────╮          ╭────────╯
 *                   ╰──╭────╮──╯            ← the saddle: the bottom edge curves
 *                      │ ∞∞ │                 up and around the ZAFF disc
 *                      │ZAFF│
 * ```
 *
 * The pill does not sit on the dock — it *straddles* it. The raised ZAFF button
 * is 18.6dp proud of the dock's top edge, and the pill floats 2dp above that
 * edge, so the disc's upper arc is inside the pill's own band. A flat-bottomed
 * pill would cut a chord across the disc; the saddle is the cut-out that lets the
 * pill wrap it instead.
 *
 * ## Why the notch is a circle and not a "curve"
 *
 * It is the *same circle* the dock's cradle uses: concentric with the disc, and
 * larger by `SADDLE_CLEARANCE`. That is the only construction that produces an
 * even gap the whole way round. An eyeballed quadratic — the first attempt — is
 * tightest at the apex and opens up at the mouth, which reads as the pill
 * clamping the button rather than cradling it.
 *
 * Because the disc's centre is *below* the pill's bottom edge, the saddle is
 * shallow at the mouth and deepest at the apex: the pill's lower corners stay
 * full-bodied where the text lives, and only the middle is carved away.
 */

import { DISC_SIZE } from '../notchGeometry.ts';

/**
 * Breathing gap between the disc's outer edge and the saddle wall.
 *
 * 8dp, matching the dock's cradle. At 4dp the gap is swallowed by the disc's own
 * shadow and the saddle reads as a seam; at 12dp the pill looks like it is
 * hovering away from the button it is supposed to hold.
 */
export const SADDLE_CLEARANCE = 8;

/**
 * Gap between the pill's flat bottom edge and the dock's top edge.
 *
 * 6dp. It is the one number that decides whether the saddle is *visible*: at 2dp
 * the notch mouth sat so close to the dock that only a hairline of page showed on
 * each side of the disc and the pill read as a straight-topped bar resting on the
 * button. At 6dp the crescent reads at arm's length and the disc still overlaps
 * the pill, so the two pieces stay one object.
 */
/*
 * 6 -> 2 (2026-11-26): the pill floated a full 6dp clear of the dock's top edge, so
 * the Zaff disc sat in the notch without ever meeting it — two pieces of chrome side
 * by side instead of one saddle. At 2dp the disc's rim enters the notch, which is what
 * the notch was drawn for, and the gap stays non-zero so the pill never fuses into the
 * bar at rest.
 */
export const SADDLE_GAP = 10;

/**
 * The pill's height.
 *
 * 60dp, inside the approved brief's 58–64 band. It replaces the earlier 48dp
 * capsule for one reason: the pill now carries a second text line (how far the
 * total can be trusted) and, at 48dp, that line and the saddle's own apex were
 * competing for the same nine points. Six extra points of band give the line its
 * own room without moving the pill's *bottom* edge — and the bottom edge is the
 * only edge that has to agree with the dock.
 *
 * Taller is not free: every point is a point of product card covered. 64 was the
 * measured ceiling on a 390dp phone (it starts clipping a card's price row); 58
 * puts the status line against the gold rim. 60 is the only value between them.
 */
export const SADDLE_HEIGHT = 60;

/** End-cap radius. Half the height, i.e. a true capsule end. */
export const SADDLE_CAP_RADIUS = SADDLE_HEIGHT / 2;

/** Side gutter, shared with the dock so the two edges line up. */
export const SADDLE_MARGIN = 12;

export interface SaddleGeometry {
  width: number;
  height: number;
  /** Centre of the saddle — same x as the disc. */
  cx: number;
  /** Centre of the saddle circle, in pill-local space (y down from the top). */
  cy: number;
  radius: number;
  /** How far the apex sits above the pill's bottom edge. */
  dip: number;
  /** Where the saddle meets the flat bottom edge. */
  mouthLeft: number;
  mouthRight: number;
}

/**
 * Computes the saddle for a pill of `width` × `height` floating above a dock
 * whose disc rises `discRise` above the dock's top edge.
 *
 * Total by construction: a `NaN` in an SVG path blanks the whole pill, and the
 * narrow-width case happens on the first layout pass of every device.
 */
export function saddleGeometry(width: number, height: number, discRise: number): SaddleGeometry {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 0;
  const rise = Number.isFinite(discRise) ? discRise : 0;
  const cx = safeWidth / 2;

  /* The disc's centre, measured from the pill's TOP edge, in the same space. */
  const cy = safeHeight + SADDLE_GAP - rise + DISC_SIZE / 2;
  const radius = DISC_SIZE / 2 + SADDLE_CLEARANCE;

  /* The circle's topmost point. Clamped to the pill: a saddle deeper than the
     pill would eat its way out of the top edge and self-intersect the path. */
  const apex = Math.max(0, cy - radius);
  const dip = Math.max(0, safeHeight - apex);

  /* Half-chord where the circle crosses the bottom edge. If the circle's centre
     is above the edge (a very short pill) there is no crossing at all — the
     whole width is inside the saddle, and the path degrades to a plain capsule
     rather than to a broken shape. */
  const dy = safeHeight - cy;
  const halfChord = radius > Math.abs(dy) ? Math.sqrt(radius * radius - dy * dy) : 0;
  const mouthHalf = Math.min(halfChord, Math.max(0, safeWidth / 2 - SADDLE_CAP_RADIUS));

  return {
    width: safeWidth,
    height: safeHeight,
    cx,
    cy,
    radius,
    dip,
    mouthLeft: cx - mouthHalf,
    mouthRight: cx + mouthHalf,
  };
}

/**
 * Builds the filled path: a capsule whose bottom edge is notched at the centre.
 *
 * Drawn clockwise from the top-left corner so the notch is a single short arc
 * back along the bottom — no sub-paths, so the rim stroke is one continuous line
 * and cannot show a seam where the saddle meets the flat edge.
 */
export function buildSaddlePath(geo: SaddleGeometry): string {
  const { width, height, cx, radius, mouthLeft, mouthRight } = geo;
  if (width <= 0 || height <= 0) return '';

  const r = Math.min(SADDLE_CAP_RADIUS, width / 2, height / 2);
  /* In SVG's y-down space, sweep 0 runs counter-clockwise: from the right mouth,
     over the top of the circle (the apex), to the left mouth. That is the
     concave arc the pill needs; sweep 1 would bulge the bottom edge downwards
     and swallow the disc. */
  const leftMouth = Math.max(r, Math.min(mouthLeft, cx));
  const rightMouth = Math.min(width - r, Math.max(mouthRight, cx));

  return [
    `M ${num(r)} ${num(0)}`,
    `L ${num(width - r)} ${num(0)}`,
    `A ${num(r)} ${num(r)} 0 0 1 ${num(width)} ${num(r)}`,
    `L ${num(width)} ${num(height - r)}`,
    `A ${num(r)} ${num(r)} 0 0 1 ${num(width - r)} ${num(height)}`,
    `L ${num(rightMouth)} ${num(height)}`,
    rightMouth > leftMouth
      ? `A ${num(radius)} ${num(radius)} 0 0 0 ${num(leftMouth)} ${num(height)}`
      : '',
    `L ${num(r)} ${num(height)}`,
    `A ${num(r)} ${num(r)} 0 0 1 ${num(0)} ${num(height - r)}`,
    `L ${num(0)} ${num(r)}`,
    `A ${num(r)} ${num(r)} 0 0 1 ${num(r)} ${num(0)}`,
    'Z',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Rounds for path output. Three decimals is sub-pixel at 4x density. */
function num(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(3);
}

/**
 * How tall the Basket button may actually be.
 *
 * The button used to be a flat 40dp while the band it sits in is `height - dip`,
 * and `dip` is the notch the Zaff disc rises into — 32dp on a 385dp phone. So the
 * band is 28dp and the button was 12dp taller than the space it was centred in:
 * it overflowed the band, and the overflow lands in the crescent where the notch
 * is, which is exactly why it never looked like it belonged there.
 *
 * The clamp keeps the shipped 40dp whenever the band allows it (wide screens, a
 * shallow disc), and shrinks only as much as the notch demands, never below a
 * thumb-sized 26dp.
 */
/**
 * The button's shipped height. Duplicated from `pillTheme`, which cannot be imported
 * here without dragging React Native into a pure module — a test asserts the two
 * numbers agree, so the copy cannot drift silently.
 */
export const PILL_CTA_CEILING = 40;

export function pillCtaHeight(bandHeight: number): number {
  if (!Number.isFinite(bandHeight) || bandHeight <= 0) return PILL_CTA_CEILING;
  return Math.max(26, Math.min(PILL_CTA_CEILING, Math.round(bandHeight - 4)));
}
