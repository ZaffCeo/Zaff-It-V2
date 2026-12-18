/**
 * The hook half of `motionTier` — see `motionTier.ts` for what the tier means and why it
 * exists.
 *
 * Kept separate from the resolver so the resolver can be imported by `node --test`
 * without pulling React Native in behind it.
 */
import { useReducedMotion } from 'react-native-reanimated';
import {
  getMotionTierOverride,
  resolveMotionTier,
  type MotionTier,
} from '@/features/home/motion/motionTier';

export interface MotionTierState {
  tier: MotionTier;
  /** `true` when the screen may run self-driving motion (auto-advance, ambient glow). */
  isFull: boolean;
}

/**
 * Read the current tier.
 *
 * `lowEndHint` is left undefined for now: there is no device-memory source installed in
 * this build, and guessing low-end from the model name would break the very phones the
 * tier exists to protect (a 2021 budget phone outruns a 2019 flagship). When a real
 * signal arrives, it is passed here and nowhere else.
 */
export function useMotionTier(): MotionTierState {
  const reduced = useReducedMotion();
  const tier = resolveMotionTier({
    reducedMotion: Boolean(reduced),
    override: getMotionTierOverride(),
  });
  return { tier, isFull: tier === 'full' };
}

export default useMotionTier;
