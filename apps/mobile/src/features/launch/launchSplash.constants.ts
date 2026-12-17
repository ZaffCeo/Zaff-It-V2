/**
 * Geometry of the launch splash, measured in the *artwork's* pixels.
 *
 * ## Why the numbers are in the picture's coordinate system
 *
 * The bar is not laid out by the screen; it is printed on a 1530×2720 illustration
 * and has to sit exactly where the designer drew it, on every phone. So the source
 * of truth is the artwork, and the component scales these values by one factor —
 * the size the picture is actually drawn at. Nothing here is a dp value: a dp here
 * would be right on one device and drifting on the next.
 *
 * Measured from `New splash screen` by scanning rows for saturated pixels (the
 * ring and the fill are the only colour on the cream lower half):
 *
 * - ring box: x 531–998, y 2458–2511 → 468×53, centred on the 1530 px width
 * - ring stroke: 6 px; the gap between ring and fill: 8 px
 * - fill: y 2471–2497 → 27 px, which is exactly 53 − 2×(6 + 8)
 * - fill head at x ≈ 862 in the source, i.e. the picture shows 72 % progress
 * - "Loading…": glyph box y 2539–2574, centred on x 765
 */

/** The artwork the app ships, after `scripts/build-launch-splash.mjs` cleaned it. */
export const SPLASH_ART = {
  width: 1530,
  height: 2720,
} as const;

export const SPLASH_BAR = {
  /** Outer width, including the gradient hairline. */
  width: 468,
  /** Outer height. */
  height: 53,
  /** Distance from the top of the artwork. */
  top: 2458,
  /** Thickness of the gradient hairline. */
  stroke: 6,
  /** Cream gap between the hairline and the fill. */
  gap: 8,
} as const;

export const SPLASH_LABEL = {
  /** Vertical centre of the "Loading…" glyphs. */
  centreY: 2556,
  /** Em size. The glyph box in the artwork is 35 px tall for `Loading…`, whose
   *  tallest-to-lowest extent is ~0.90 em in the face the designer used. */
  fontSize: 39,
  /** The picture's own tracking: slightly tight, because it is set at 39 px. */
  letterSpacing: -0.2,
} as const;

/**
 * How long the brand moment may hold the screen, at minimum.
 *
 * A splash that flashes for two frames is a glitch, not a brand moment; one that
 * waits two seconds is a tax. 900 ms is long enough for the bar to travel and for
 * the wordmark to be read once, and short enough that a returning customer opening
 * the app to check an order does not feel it.
 */
export const SPLASH_MIN_VISIBLE_MS = 900;

/** Where the bar stops while the app is still working. The picture's own value. */
export const SPLASH_HOLD_PROGRESS = 0.72;

/** The last stretch, once the shell is ready. */
export const SPLASH_FINISH_MS = 240;

/** Cross-fade into the app. */
export const SPLASH_FADE_MS = 260;
