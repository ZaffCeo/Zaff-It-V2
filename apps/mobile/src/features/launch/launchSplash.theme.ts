/**
 * The launch splash's palette — every colour the artwork was drawn with, sampled
 * from the founder's own file (`New splash screen`, 1530×2720) and named.
 *
 * ## Why these are literals and not tokens
 *
 * The splash is a *picture* before it is an interface: the bar and the word
 * "Loading…" are drawn on top of an illustration whose cream ground, green ring
 * and gold head were painted together. Copying the artwork's colours from the
 * brand ramp would give a bar that is almost the picture and therefore looks
 * broken; using the picture's own values makes the drawn part disappear into
 * the art. That is the same reasoning the Infinity slider's theme records for its
 * gold ramp, and it is why the repo's hex ratchet exempts `*.theme.ts`.
 *
 * Values are the median of a 3×3 sample taken from the artwork, not eyeballed:
 *
 * | stop            | sampled from                    | value     |
 * | --------------- | ------------------------------- | --------- |
 * | ring start      | the ring's left arc             | `#669141` |
 * | ring end        | the ring's right arc            | `#ceaf6e` |
 * | fill start      | the filled bar's left cap       | `#66a137` |
 * | fill head       | the filled bar's leading edge   | `#dbb666` |
 * | ground          | the cream behind the bar        | `#f2efe8` |
 * | label ink       | mean of the "Loading…" glyphs   | `#313115` |
 *
 * `ground` is also used as the app's own boot colour in `app.config.ts`, so the
 * native splash, the first JS frame and this drawing all end on one cream.
 */
export const LAUNCH_SPLASH_COLOURS = {
  /** The artwork's paper cream. Also the native splash background. */
  ground: '#f2efe8',
  /** Outer hairline of the progress bar, left end. */
  ringStart: '#669141',
  /** Outer hairline, right end — the gold the bar is heading towards. */
  ringEnd: '#ceaf6e',
  /** The moving fill, at its tail. */
  fillStart: '#66a137',
  /** The moving fill, at its head. Always the warm end, at any progress. */
  fillHead: '#dbb666',
  /** "Loading…" — a dark olive, not black: the picture has no black in it. */
  labelInk: '#313115',
  /**
   * The top of the artwork — the green the illustration opens on.
   *
   * Only used where the picture cannot reach the window's edges (a desktop or a
   * tablet, where the whole 9:16 plate is shown and its sides are bare), and as
   * the native splash's background so the handoff has nothing to flash.
   */
  backdropTop: '#629b32',
  /**
   * Where the green has faded into the paper, as a fraction of the artwork's
   * height. Read off the source: below roughly three fifths the picture is cream.
   */
  backdropFadeAt: 0.62,
} as const;
