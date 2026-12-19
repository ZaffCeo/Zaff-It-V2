/**
 * What the home feed's scroll is *doing*, as data.
 *
 * Two behaviours hang off the same signal — the "back to the top" button appearing
 * and the hero carousel standing still while the user is flinging — and both are
 * decisions, not animations. As with `cartFlightMath`, the decision lives here as a
 * pure function so `node --test` can hold it, and the worklet-free hook next door is
 * reduced to "read the event, call the reducer, publish the two booleans".
 *
 * ## Why hysteresis for the button
 *
 * A single threshold at the boundary is a button that flickers: at 0.99 screen and
 * 1.01 screen the user sees it blink under their thumb. The state machine shows at
 * `showAfter` and hides only once the feed is back under 75% of that, so a finger
 * resting near the boundary cannot strobe it.
 *
 * ## Why velocity, not offset, for the carousel
 *
 * The carousel advancing while the user is scrolling past it is the specific thing
 * that reads as "this page is doing its own thing". Offset cannot express that: a
 * slow drag and a fling are the same offset at different speeds. So the signal is
 * `|vy|`, with a calm window afterwards — releasing the rail the instant velocity
 * hits zero would mean a carousel that lurches the moment a finger lifts.
 */

/** Velocity at which a scroll counts as a fling, in dp per millisecond. */
export const RAIL_VELOCITY = 1.1;

/** How long after the last fast sample the carousel stays held. */
export const RAIL_CALM_MS = 420;

/** The button appears after this many screens of travel… */
export const SHOW_AFTER_SCREENS = 1.1;

/**
 * …but never sooner than this many dp, because a short screen (or a split-view
 * tablet) would otherwise show a "back to top" button one thumb-flick from the top.
 */
export const SHOW_AFTER_MIN = 520;

/** …and hides once the feed is back under this fraction of the show threshold. */
export const HIDE_BELOW_RATIO = 0.75;

export interface ScrollActivityState {
  /** Last content offset, clamped at 0. */
  y: number;
  /** Whether the back-to-top control should be on screen. */
  visible: boolean;
  /** Whether the hero carousel should hold its current page. */
  railHeld: boolean;
  /** Timestamp of the last sample that counted as a fling. */
  lastFastAt: number;
}

export const IDLE_ACTIVITY: ScrollActivityState = {
  y: 0,
  visible: false,
  railHeld: false,
  lastFastAt: 0,
};

export interface ScrollSample {
  /** `contentOffset.y` from the scroll event. */
  y: number;
  /**
   * `velocity.y` in dp/ms. iOS provides it; Android does not, so the hook derives
   * it from two samples and passes the derived value here — the reducer does not
   * care where the number came from.
   */
  vy: number;
  /** When the sample arrived, in ms. */
  t: number;
}

/**
 * The offset at which the button is allowed to appear, for a given viewport.
 *
 * Rounded, because `850 * 1.1` is 935.0000000000001 in binary floating point and a
 * threshold that is one hair above a whole number makes a failure message read as
 * "940 outside 935.0000000000001–∞". Sub-pixel precision buys nothing here.
 */
export function showAfterOffset(viewportHeight: number): number {
  return Math.round(Math.max(SHOW_AFTER_MIN, viewportHeight * SHOW_AFTER_SCREENS));
}

/**
 * Fold one scroll sample into the state.
 *
 * Returns `prev` itself when nothing changed — not an equal object — so a caller can
 * publish with a reference comparison and skip a React render on the hundreds of
 * samples where both booleans stay put.
 */
export function reduceScroll(
  prev: ScrollActivityState,
  sample: ScrollSample,
  viewportHeight: number,
): ScrollActivityState {
  const y = Math.max(0, sample.y);
  const showAfter = showAfterOffset(viewportHeight);

  // Hysteresis: a different threshold for arriving and leaving.
  const visible = prev.visible ? y > showAfter * HIDE_BELOW_RATIO : y > showAfter;

  const fast = Math.abs(sample.vy) >= RAIL_VELOCITY;
  const lastFastAt = fast ? sample.t : prev.lastFastAt;
  const railHeld = fast || sample.t - lastFastAt < RAIL_CALM_MS;

  if (visible === prev.visible && railHeld === prev.railHeld && y === prev.y) return prev;
  return { y, visible, railHeld, lastFastAt };
}

/**
 * The rail releases on the clock, not on the next event.
 *
 * When a fling ends there are no more scroll events, so a reducer that only ran on
 * input would keep the carousel frozen until the user touched the screen again.
 * The hook schedules this once, `RAIL_CALM_MS` after the last fast sample.
 */
export function releaseRail(prev: ScrollActivityState, t: number): ScrollActivityState {
  if (!prev.railHeld) return prev;
  if (t - prev.lastFastAt < RAIL_CALM_MS) return prev;
  return { ...prev, railHeld: false };
}
