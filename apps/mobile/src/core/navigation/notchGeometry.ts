/**
 * Geometry for the notched bottom navigation bar.
 *
 * The bar's top edge is not straight. It dips into a concave cradle in the
 * centre so the raised ZAFF disc sits *in* the bar instead of *on* it. Those
 * numbers live here, away from the component, because they are the only part of
 * this UI that is pure mathematics — and the part that produces visible glitches
 * when it is wrong.
 *
 * ## The three ways this looks broken if you get it wrong
 *
 * 1. **The cradle must be concentric with the disc.** If the arc's centre and
 *    the disc's centre differ by even 2dp, the gap around the disc stops being
 *    even and the eye reads a crescent of background on one side only. Both are
 *    derived from the same point here, so they cannot drift.
 *
 * 2. **The cradle radius must exceed the disc's outer radius.** Equal radii give
 *    zero clearance: the disc's 3dp white rim touches the bar's edge and any
 *    sub-pixel rounding makes them overlap. `CRADLE_RADIUS` is the disc radius
 *    plus its rim plus a 2dp clearance, so a hairline of background stays
 *    visible the whole way round — which is what makes the disc read as
 *    *nesting* rather than *colliding*.
 *
 * 3. **A bare arc meeting the flat edge leaves a corner.** If the notch is drawn
 *    as `L … A …` the arc intersects the horizontal top edge at an angle, and
 *    the resulting nick is visible as a bump in the silhouette, worse under
 *    blur. The notch is therefore flanked by two circular *fillets* that are
 *    tangent to the top edge and externally tangent to the cradle: the outline
 *    has no corners at all, only tangencies.
 *
 * ## Coordinate space
 *
 * Everything is bar-local: `x` from 0 to `width`, `y` from 0 at the bar's TOP
 * edge, positive downward (SVG convention). The cradle's centre sits *above*
 * the top edge (`cy` is positive but less than the radius), which is what lets
 * the disc rise clear of the bar while its lower arc is still cradled.
 */

/**
 * Diameter of the raised ZAFF button.
 *
 * 62, the approved spec's size. It is the one number the cradle, the rim and the
 * sticky pill's saddle are all derived from, so resizing the disc resizes the
 * shape that holds it instead of leaving it floating in a stale hole.
 */
export const DISC_SIZE = 62;

/**
 * Thickness of the disc's white rim.
 *
 * The rim is drawn as `borderWidth` on the disc's own View, and React Native
 * borders are *inset* — a 62dp View with a 2dp border has a 62dp outer edge. So
 * the disc's outer radius is `DISC_SIZE / 2` and the rim does not add to it.
 * Counting the rim again when sizing the cradle is what leaves the disc
 * floating inside an oversized hole with a 5dp moat instead of a 2dp hairline.
 */
export const DISC_RIM = 2;

/**
 * How much of the disc protrudes above the bar's top edge, as a fraction of the
 * disc's diameter. The brief asks for ~30%.
 *
 * This is the *primary* input: the cradle's depth and centre are derived from
 * it, so changing it never leaves the disc floating above an unchanged notch.
 */
export const DISC_PROTRUSION_RATIO = 0.3;

/** Corner radius of the bar's own top-left and top-right corners. */
export const BAR_CORNER_RADIUS = 28;

/**
 * Clearance between the disc's outer edge and the cradle wall.
 *
 * This is the number that decides whether the notch is *visible* or merely
 * present. It was 2dp at first — geometrically correct, visually useless: a 2dp
 * moat is swallowed by the disc's own shadow, so the bar's top edge read as
 * perfectly straight and the disc looked pasted on top of it rather than nested
 * in it. 8dp is the smallest value where the concave curve survives the disc's
 * 12dp shadow radius and reads as a cradle at arm's length.
 *
 * The rim is *inside* `DISC_SIZE` (see `DISC_RIM`), so it is not added here —
 * the cradle clears the disc's actual outer edge by exactly this much.
 */
export const CRADLE_CLEARANCE = 8;

/**
 * Radius of the cradle arc: the disc's outer radius plus the clearance.
 * Derived, never typed, so resizing the disc cannot leave the notch behind.
 */
export const CRADLE_RADIUS = DISC_SIZE / 2 + CRADLE_CLEARANCE;

/**
 * Radius of the concave fillet where the notch meets the flat top edge.
 *
 * Larger is a softer, more "moulded" shoulder; smaller is a tighter, more
 * mechanical one. 12dp matches the corner language of the rest of the bar
 * without eating so much of the flat run that the tabs lose their footing.
 */
export const CRADLE_FILLET = 18;

export interface NotchGeometry {
  width: number;
  height: number;
  /** Cradle centre. Same point the disc is centred on. */
  cx: number;
  cy: number;
  cradleRadius: number;
  /** y of the lowest point of the notch. */
  dip: number;
  /** How far the disc's top edge sits above the bar's top edge. */
  discRise: number;
  /** Where the fillet leaves the flat top edge (y = 0), on the left. */
  mouthLeft: number;
  /** Where the fillet returns to the flat top edge (y = 0), on the right. */
  mouthRight: number;
  /** Fillet ↔ cradle tangency points. */
  tangentLeft: { x: number; y: number };
  tangentRight: { x: number; y: number };
  filletRadius: number;
}

/**
 * Computes every number the bar's top edge needs.
 *
 * Total by construction: no `NaN` can escape into an SVG path (a `NaN` in a path
 * blanks the entire bar), and no clamping moves the centre off-axis. If the bar
 * is too narrow for the notch plus its corner radii, the flat runs collapse to
 * zero but the cradle stays centred and circular — the property that has to
 * survive.
 */
export function notchGeometry(
  width: number,
  height: number,
  protrusion: number = DISC_PROTRUSION_RATIO,
): NotchGeometry {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 0;
  const cx = safeWidth / 2;

  // Disc centre: its top edge sits `protrusion * DISC_SIZE` above the bar's top
  // edge, so its centre is one radius below that.
  const cy = DISC_SIZE / 2 - DISC_SIZE * protrusion;
  const discRise = DISC_SIZE * protrusion;

  const cradleRadius = CRADLE_RADIUS;
  const filletRadius = CRADLE_FILLET;
  const dip = cy + cradleRadius;

  /*
   * The cradle must stay inside the bar, or the notch cuts through the label row
   * and the bar is visually severed in two.
   *
   * Only `cy` is moved; the radius is never scaled. Shrinking the radius would
   * change the clearance between the cradle and the disc — the one relationship
   * the whole component exists to get right — so a bar too short to hold the
   * notch is a caller error, clamped to the bar height rather than silently
   * re-proportioned. `CustomerDock` uses 68dp; the clamp exists so a mistake does
   * not produce a self-intersecting path.
   */
  /*
   * `dip = cy + R`, so scaling `cy` alone cannot bring the dip under the bar
   * height: the dip's own floor is `R - DISC_SIZE/2` (the cradle always has to
   * reach past the disc). When that floor alone exceeds the cap, `cy` is clamped
   * to the smallest value that keeps the cradle's bottom on the bar's last row.
   */
  const maxDip = safeHeight > 0 ? safeHeight : dip;
  const scaledCy = Math.min(cy, maxDip - cradleRadius);
  const drawRadius = cradleRadius;
  const drawFillet = filletRadius;

  /*
   * Fillet centre F = (xf, f): tangent to the flat edge y = 0 (so its y is f),
   * and externally tangent to the cradle (so |F - C| = R + f).
   *   (xf - cx)^2 + (f - cy)^2 = (R + f)^2
   * Solved for xf on the left side.
   */
  const vertical = drawFillet - scaledCy;
  const radial = (drawRadius + drawFillet) ** 2 - vertical ** 2;
  const reach = radial > 0 ? Math.sqrt(radial) : 0;
  const filletX = cx - reach;

  // Tangency point between fillet and cradle: on the line joining the centres.
  const distance = Math.hypot(filletX - cx, drawFillet - scaledCy) || 1;
  const tangentLeft = {
    x: cx + (drawRadius * (filletX - cx)) / distance,
    y: scaledCy + (drawRadius * (drawFillet - scaledCy)) / distance,
  };

  return {
    width: safeWidth,
    height: safeHeight,
    cx,
    cy: scaledCy,
    cradleRadius: drawRadius,
    dip: scaledCy + drawRadius,
    discRise,
    filletRadius: drawFillet,
    mouthLeft: filletX,
    mouthRight: safeWidth - filletX,
    tangentLeft,
    tangentRight: { x: safeWidth - tangentLeft.x, y: tangentLeft.y },
  };
}

/**
 * Builds the filled path for the whole bar.
 *
 * The bar is one shape — not a rectangle with a circle punched out — because a
 * punched-out hole leaves a seam where the notch meets the flat edge, and under
 * the translucent blur layer that seam shows as a bright line. One outline also
 * means one gradient that follows the notch.
 *
 * Segment order: top-left corner, flat run, fillet, cradle arc, fillet, flat
 * run, top-right corner, down the right side, across the bottom, close.
 */
export function buildBarPath(geo: NotchGeometry): string {
  const { width, height, cx, cy, cradleRadius: r, filletRadius: f, mouthLeft, mouthRight } = geo;
  if (width <= 0 || height <= 0) return '';

  const cr = Math.min(BAR_CORNER_RADIUS, width / 2, height / 2);
  const { tangentLeft: tL, tangentRight: tR } = geo;

  /*
   * Sweep flags. In SVG's y-down space `sweep-flag: 1` traces the arc in the
   * direction of increasing angle (visually clockwise).
   *
   * - Fillet (flat edge → cradle): starts on the top edge pointing up from its
   *   centre and ends just past the bottom of its own circle, so it advances
   *   with increasing angle. Sweep 1.
   * - Cradle: runs left → bottom → right, i.e. against increasing angle across
   *   the top half. Sweep 0.
   */
  const filletSweep = 1;
  const cradleSweep = 0;

  /*
   * How far the cradle's half-arc spans, for the large-arc flag.
   *
   * The arc runs from a tangency point, through the cradle's lowest point
   * (straight down from the centre, `atan2(1, 0)` in y-down space), to the
   * mirrored tangency on the other side. Each half is therefore the angular
   * distance between the tangency and "straight down". At the default sizes
   * that is just under a quarter turn — which is why `largeArc` is 0 — but the
   * flag is derived rather than typed, so a taller disc or a shallower cradle
   * cannot silently flip the arc to the long way round and invert the notch.
   */
  const bottom = Math.PI / 2;
  const halfSpan = Math.abs(Math.atan2(tR.y - cy, tR.x - cx) - bottom);
  const largeArc = halfSpan > Math.PI / 2 ? 1 : 0;

  return [
    `M ${num(0)} ${num(cr)}`,
    `Q ${num(0)} ${num(0)} ${num(cr)} ${num(0)}`,
    `L ${num(Math.max(cr, mouthLeft))} ${num(0)}`,
    // left fillet
    `A ${num(f)} ${num(f)} 0 0 ${filletSweep} ${num(tL.x)} ${num(tL.y)}`,
    // cradle, left tangency → right tangency, through the bottom
    `A ${num(r)} ${num(r)} 0 ${largeArc} ${cradleSweep} ${num(tR.x)} ${num(tR.y)}`,
    // right fillet
    `A ${num(f)} ${num(f)} 0 0 ${filletSweep} ${num(Math.min(width - cr, mouthRight))} ${num(0)}`,
    `L ${num(width - cr)} ${num(0)}`,
    `Q ${num(width)} ${num(0)} ${num(width)} ${num(cr)}`,
    `L ${num(width)} ${num(height)}`,
    `L ${num(0)} ${num(height)}`,
    'Z',
  ].join(' ');
}

/** Rounds for path output. Three decimals is sub-pixel at 4x density. */
function num(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(3);
}
