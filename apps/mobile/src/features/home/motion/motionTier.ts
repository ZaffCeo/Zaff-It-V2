/**
 * `motionTier` — the app's two-speed motion switch.
 *
 * ## Why a tier and not a boolean
 *
 * `useReducedMotion()` answers a *medical* question: the customer has asked the OS for
 * less movement. A low-end phone answers a *budget* question: there is not enough GPU to
 * run depth parallax and 14 animated nodes inside a scroll handler. Both end in the same
 * place — calm, transform-and-opacity-only motion — but they are not the same fact, and
 * collapsing them now means every screen invents its own `if (reduceMotion || slowPhone)`
 * later.
 *
 * So: one type, two reasons, one resolver.
 *
 *   * `'full'`   — every effect the screen has: parallax, depth scale, auto-advance.
 *   * `'reduced'` — the information still arrives (the carousel still changes page, a
 *                   card still opens), but by opacity and by hand, never by itself.
 *
 * ## The rules that keep this honest
 *
 * 1. **`'reduced'` always wins.** An override can only ever *lower* the tier, never raise
 *    it past a customer's accessibility setting.
 * 2. **Pure.** `resolveMotionTier` takes booleans and returns a value; no hooks, no
 *    platform calls. That is what makes it testable in `node --test` without a renderer.
 * 3. **One override, one place.** QA and the `__DEV__` panel drive
 *    `setMotionTierOverride`; nothing else may. It is module state on purpose — a store
 *    field would make every subscriber re-render to change a number that only two
 *    components read.
 */

export type MotionTier = 'full' | 'reduced';

export interface MotionTierInput {
  /** The customer's OS setting, straight from `useReducedMotion()`. */
  reducedMotion: boolean;
  /** QA / debug switch. May lower the tier, never raise it. */
  override?: MotionTier | null;
  /**
   * A hint from the device layer (heap class, frame budget, benchmark). Absent means
   * "assume it can keep up" — we do not guess from the model name, because the same
   * model behaves differently on a full battery and a throttled one.
   */
  lowEndHint?: boolean;
}

/** Resolve the tier a screen should run at. Pure; deterministic; cheap to call. */
export function resolveMotionTier({
  reducedMotion,
  override = null,
  lowEndHint = false,
}: MotionTierInput): MotionTier {
  // The accessibility setting outranks everything: it is a request about the person,
  // not about the phone.
  if (reducedMotion) return 'reduced';
  if (lowEndHint) return 'reduced';
  if (override === 'reduced') return 'reduced';
  return 'full';
}

/** Whether a tier should run an ambient (self-driving) effect. */
export function allowsAmbientMotion(tier: MotionTier): boolean {
  return tier === 'full';
}

let override: MotionTier | null = null;

/** QA only. Screen code must never call this. */
export function setMotionTierOverride(next: MotionTier | null): void {
  override = next;
}

export function getMotionTierOverride(): MotionTier | null {
  return override;
}
