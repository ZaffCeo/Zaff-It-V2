/**
 * Z-Coin tier math (Wave 17) — PURE functions, no React/RN imports so the
 * jsdom harness can unit-test them (TIERS_TEST=1).
 *
 * Tiers key off LIFETIME EARNED coins (never spendable balance — redeeming
 * must not demote you), matching the in-app FAQ copy ("Gold tier (500+)",
 * "2000+ coins = Kohinoor tier").
 */

export type ZCoinTier = {
  name: string;
  min: number;
  icon: 'shield-outline' | 'diamond-outline' | 'trophy-outline';
  /** Shown in the unlock celebration card. */
  perk: string;
};

export const ZCOIN_TIERS: ZCoinTier[] = [
  {
    name: 'Silver',
    min: 0,
    icon: 'shield-outline',
    perk: 'Z-Coins earning live — har ₹10 ke kharch par 1 coin',
  },
  {
    name: 'Gold',
    min: 500,
    icon: 'diamond-outline',
    perk: 'Coins 18 mahine valid + priority support',
  },
  {
    name: 'Kohinoor',
    min: 2000,
    icon: 'trophy-outline',
    perk: 'Free delivery hamesha + priority runner + 24/7 concierge hotline',
  },
];

/** Highest tier whose threshold is <= lifetime earned coins. */
export function tierIndexFor(lifetimeEarned: number): number {
  let idx = 0;
  for (let i = 0; i < ZCOIN_TIERS.length; i += 1) {
    if (lifetimeEarned >= ZCOIN_TIERS[i].min) idx = i;
  }
  return idx;
}

export type TierProgress = {
  current: ZCoinTier;
  currentIndex: number;
  next: ZCoinTier | null;
  /** 0..1 progress from current threshold to the next one (1 at max tier). */
  progress: number;
  /** Coins still needed for the next tier (0 at max tier). */
  coinsToNext: number;
};

export function tierProgressFor(lifetimeEarned: number): TierProgress {
  const currentIndex = tierIndexFor(lifetimeEarned);
  const current = ZCOIN_TIERS[currentIndex];
  const next = ZCOIN_TIERS[currentIndex + 1] ?? null;
  const progress = next
    ? Math.min(1, (lifetimeEarned - current.min) / (next.min - current.min))
    : 1;
  const coinsToNext = next ? Math.max(0, next.min - lifetimeEarned) : 0;
  return { current, currentIndex, next, progress, coinsToNext };
}

/** Celebration gate: only a NEW strictly-higher tier unlocks a celebration. */
export function shouldCelebrate(seenIdx: number, currentIdx: number): boolean {
  return currentIdx > seenIdx;
}
