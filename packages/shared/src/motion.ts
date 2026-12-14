/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — THE MOTION CONTRACT
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * `tokens.ts` says how fast things may move (`MOTION`); `premium.ts` says how
 * things should be shaped (`CHOREO`). This file says **which movement belongs to
 * which interaction**, so a screen does not invent a fourth way to open a sheet.
 *
 * ── WHERE THIS COMES FROM ─────────────────────────────────────────────────
 * The vocabulary is the one 60fps.design curates (the reference the founder
 * pointed at): gestures `tap · hold · swipe · pull · drag · scroll · flip`,
 * patterns `shared-element · success-state · error-state · empty · loading ·
 * goal · reward · card-stack · quick-actions · timer · streak`, effects
 * `bounce · blur · colour`. Their grocery/quick-commerce shots (Swiggy
 * Instamart's curve-swipe tab bar, "order placed → welcome", a bottom sheet
 * whose logo flips variant) are the same set of moves our flows need — and none
 * of them are decoration: each one tells the customer *what just happened*.
 *
 * ── THE TWO LAWS ──────────────────────────────────────────────────────────
 * 1. **60 fps is a budget, not a compliment.** A frame is 16.7 ms (8.3 ms on a
 *    120 Hz phone). Only `opacity` and `transform` can be animated on the UI
 *    thread; anything that touches layout (width, height, top, padding) is done
 *    in JS and *will* drop frames on a ₹8,000 Android. Hence `driver: 'native'`
 *    on every recipe, and no layout animation anywhere.
 * 2. **Motion explains, it does not perform.** A transition earns its time if
 *    it answers "what changed, and where did it come from". A 900 ms entrance on
 *    a grocery list answers nothing and costs the customer a second of their
 *    life, thirty times a day.
 */
import { CHOREO } from './premium.ts';

/** The frame budget. Every number below is chosen to fit inside it. */
export const FRAME = {
  /** 60 Hz */
  budgetMs: 16.7,
  /** 120 Hz iPhone Pro / most modern Android flagships. */
  budget120HzMs: 8.3,
  /**
   * Beyond roughly this many independently animating layers the phone spends
   * more time compositing than drawing. Stagger instead of animating together.
   */
  maxAnimatingLayers: 12,
  /** The only properties we animate. Anything else is a layout pass. */
  safeProperties: ['opacity', 'transform'] as const,
} as const;

/**
 * Duration ladder. `ceiling` is the line between *state change* and
 * *choreography*: a screen transition above it feels like waiting, so anything
 * longer must be a celebration (order placed, streak) and must be skippable.
 */
export const DURATION = {
  /** Press feedback. Must land before the finger lifts. */
  tap: 90,
  /** A value changed: quantity, chip selected, toggle. */
  micro: 140,
  /** A small surface appeared: toast, inline error, badge. */
  base: 200,
  /** A sheet or modal moved. */
  sheet: 260,
  /** A whole screen replaced another. */
  page: 300,
  /** Celebration choreography. Allowed past the ceiling, must be skippable. */
  celebrate: 420,
  /** Beyond this a transition is a wait, not an explanation. */
  ceiling: 400,
} as const;

/**
 * Cubic-bezier control points for `Easing.bezier(...)`.
 *
 * Decelerate is the default for things that enter (fast in, soft landing);
 * accelerate is only for things that leave and will not be looked at again.
 */
export const EASING = {
  /** Standard iOS-ish curve: leaves quickly, arrives slowly. */
  standard: [0.2, 0, 0, 1],
  /** Entering surfaces — a touch more front-loaded. */
  decelerate: [0.05, 0.7, 0.1, 1],
  /** Exiting surfaces only. */
  accelerate: [0.4, 0, 1, 1],
  /** Sheets: almost linear at the start so the drag feels attached to the finger. */
  sheet: [0.32, 0.72, 0, 1],
} as const;

/**
 * Springs, for anything a finger is in contact with. A duration-driven animation
 * cannot be interrupted gracefully; a spring can — which is the whole reason a
 * drag-to-dismiss sheet feels alive and a 260 ms timing does not.
 */
export const SPRING = {
  /** Press / release. Tight, no visible overshoot. */
  press: { damping: 18, stiffness: 320, mass: 0.9 },
  /** A surface settling into place (sheet at rest, card lifted). */
  settle: { damping: 26, stiffness: 180, mass: 1 },
  /** Sheet open/dismiss, tuned to feel attached to the gesture. */
  sheet: { damping: 22, stiffness: 220, mass: 1 },
  /** "It landed": a small overshoot is the point (add to cart, coin earned). */
  pop: { damping: 12, stiffness: 260, mass: 0.8 },
  /** Flying a thumbnail into the basket: fast, no bounce at the end. */
  fly: { damping: 20, stiffness: 200, mass: 0.9 },
} as const;

/** The gesture that starts an interaction. Named after the 60fps gesture set. */
export type Gesture = 'tap' | 'hold' | 'swipe' | 'pull' | 'drag' | 'scroll' | 'flip';

/** What the interaction is for. Named after the 60fps pattern set. */
export type Pattern =
  | 'add-to-cart'
  | 'quantity'
  | 'sheet'
  | 'page'
  | 'success'
  | 'error'
  | 'empty'
  | 'loading'
  | 'goal'
  | 'reward'
  | 'shared-element'
  | 'pull-refresh'
  | 'swipe-delete'
  | 'toast';

/**
 * What a recipe degrades to when the OS says "reduce motion".
 *
 * - `fade`  — keep the meaning, drop the travel (opacity only, ≤ `micro`).
 * - `none`  — the state change happens instantly; nothing is animated.
 * - `instant` — for celebrations: show the end state, skip the show.
 */
export type ReducedMotion = 'fade' | 'none' | 'instant';

export type MotionRecipe = {
  readonly gesture: Gesture;
  /** Every recipe is UI-thread only. There is no `false` in this type. */
  readonly driver: 'native';
  readonly spring: keyof typeof SPRING | null;
  readonly durationMs: number;
  readonly easing: keyof typeof EASING | null;
  readonly reducedMotion: ReducedMotion;
  /** Why this motion exists — the sentence a reviewer can disagree with. */
  readonly because: string;
};

/**
 * The contract. Fourteen interactions cover the whole app; a screen that needs a
 * fifteenth should add it here first, so it can be reviewed once instead of
 * five times.
 */
export const RECIPES: Record<Pattern, MotionRecipe> = {
  'add-to-cart': {
    gesture: 'tap',
    driver: 'native',
    spring: 'pop',
    durationMs: DURATION.micro,
    easing: null,
    reducedMotion: 'fade',
    because:
      'The customer must see that the tap registered before their thumb has left the glass. ' +
      'The thumbnail then flies to the basket (see `shared-element`) so the item is not just "added" but "put somewhere".',
  },
  quantity: {
    gesture: 'tap',
    driver: 'native',
    spring: 'press',
    durationMs: DURATION.micro,
    easing: null,
    reducedMotion: 'none',
    because:
      'A stepper is a number changing, not a performance. Tabular figures already stop it shimmering; ' +
      'the digits themselves never animate.',
  },
  sheet: {
    gesture: 'drag',
    driver: 'native',
    spring: 'sheet',
    durationMs: DURATION.sheet,
    easing: null,
    reducedMotion: 'fade',
    because:
      'Spring, not timing: a sheet must follow the finger, and an interrupted gesture has to keep its velocity. ' +
      'Timing animations restart from zero and feel broken the moment a thumb changes its mind.',
  },
  page: {
    gesture: 'swipe',
    driver: 'native',
    spring: null,
    durationMs: DURATION.page,
    easing: 'decelerate',
    reducedMotion: 'fade',
    because:
      'Screen changes need direction, not drama: content slides in from the edge it belongs to. ' +
      'Above 300ms this stops being a transition and becomes a loading screen.',
  },
  success: {
    gesture: 'tap',
    driver: 'native',
    spring: 'pop',
    durationMs: DURATION.celebrate,
    easing: 'standard',
    reducedMotion: 'instant',
    because:
      'Order placed is the one moment a grocery app may be loud (the 60fps "success-state" pattern). ' +
      'Staged: mark draws, then the copy, then the CTA — and every stage is skippable by tapping.',
  },
  error: {
    gesture: 'tap',
    driver: 'native',
    spring: 'settle',
    durationMs: DURATION.base,
    easing: 'decelerate',
    reducedMotion: 'fade',
    because:
      'An error may not shake, flash or bounce. It fades in beside the thing that failed ' +
      'and says what to do next — the "plasma button colour" lesson: colour carries the state, not movement.',
  },
  empty: {
    gesture: 'tap',
    driver: 'native',
    spring: null,
    durationMs: DURATION.base,
    easing: 'decelerate',
    reducedMotion: 'fade',
    because:
      'An empty state is a welcome, not a failure. One short fade, then it waits — ' +
      'no looping illustration eating the battery in the background.',
  },
  loading: {
    gesture: 'scroll',
    driver: 'native',
    spring: null,
    durationMs: 1200,
    easing: 'standard',
    reducedMotion: 'fade',
    because:
      'A skeleton loop is the one animation allowed to run long: 1200ms per shimmer pass, ' +
      'and it must stop the instant the data lands (a 300ms minimum so it never flashes).',
  },
  goal: {
    gesture: 'tap',
    driver: 'native',
    spring: 'settle',
    durationMs: DURATION.base,
    easing: 'decelerate',
    reducedMotion: 'fade',
    because:
      'The free-delivery meter (₹40 more) is the strongest nudge in the app. It fills; it does not ' +
      'celebrate until it is full, then it uses `reward`.',
  },
  reward: {
    gesture: 'tap',
    driver: 'native',
    spring: 'pop',
    durationMs: DURATION.celebrate,
    easing: null,
    reducedMotion: 'instant',
    because:
      'Z-Coins landing is the app\'s "money you did not expect" moment; the bounce is the message. ' +
      'Once per event, never looping.',
  },
  'shared-element': {
    gesture: 'tap',
    driver: 'native',
    spring: 'fly',
    durationMs: DURATION.base,
    easing: null,
    reducedMotion: 'fade',
    because:
      'The product photo travels from tile to detail sheet so the customer keeps their place in the grid. ' +
      'This is also how the basket is filled: the same object visibly moves to the same place.',
  },
  'pull-refresh': {
    gesture: 'pull',
    driver: 'native',
    spring: 'press',
    durationMs: DURATION.micro,
    easing: null,
    reducedMotion: 'fade',
    because:
      'The indicator must track the finger exactly; the release is a spring that settles, ' +
      'never a 400ms spin before the list moves.',
  },
  'swipe-delete': {
    gesture: 'swipe',
    driver: 'native',
    spring: 'settle',
    durationMs: DURATION.base,
    easing: null,
    reducedMotion: 'none',
    because:
      'Removing a cart line is destructive, so the row follows the finger and the undo toast holds ' +
      'the consequence. The row does not fly away — it collapses where it was, so the eye keeps its place.',
  },
  toast: {
    gesture: 'tap',
    driver: 'native',
    spring: null,
    durationMs: DURATION.base,
    easing: 'decelerate',
    reducedMotion: 'fade',
    because:
      'A toast is a receipt, not an event: 200ms in, waits, and leaves before it is in the way.',
  },
};

/**
 * The rules a reviewer can hold a screen to. Deliberately short — a motion spec
 * that nobody can remember is a motion spec nobody follows.
 */
export const MOTION_RULES = [
  'animate opacity and transform only; layout animations are a dropped frame with extra steps',
  'every animation runs on the UI thread (useNativeDriver: true, no exceptions)',
  'state changes stay under DURATION.ceiling (400ms); anything longer is a celebration and must be skippable',
  'things a finger touches use a spring, so they can be interrupted; things that merely appear use a duration',
  'one moving thing per screen at a time; stagger lists by CHOREO.staggerMs instead of animating all at once',
  'respect the OS reduce-motion setting: fade instead of travel, instant instead of celebrate',
  'no looping animation on a screen the customer can sit on (battery); the shimmer is the only loop, and only while loading',
  'haptics are the last 5%: one light tap on press, one medium on commit, never on scroll',
] as const;

/** How a recipe degrades under "reduce motion". Null means: run it normally. */
export function underReducedMotion(pattern: Pattern): ReducedMotion {
  return RECIPES[pattern].reducedMotion;
}

/** The press response, in one place, so a button cannot invent a new scale. */
export const PRESS = {
  scale: CHOREO.pressScale,
  spring: SPRING.press,
  durationMs: CHOREO.pressDurationMs,
  /** Haptics: light on touch, medium on commit. */
  haptic: 'light',
} as const;
