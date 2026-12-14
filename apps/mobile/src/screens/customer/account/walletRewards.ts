/**
 * Z-Coins wallet content and the rules that decide what a balance can unlock.
 *
 * These were module constants inside a 1,143-line screen. They are pure data
 * plus two small predicates, which means they can be tested — and the rules are
 * worth testing: "can I afford this perk" and "which perks does this filter
 * show" drive what the customer taps, and the affordability comparison has an
 * off-by-one shape (exactly enough coins must be affordable).
 *
 * Labels are customer-facing copy; the earn rules mirror the Stitch blueprint
 * (1 coin / Rs.10 spent, review bonus, referral bonus).
 */

import { paiseToCoins } from '@zaff-it/shared/reward';

/** One row in the Z-Coins passbook. `coins` is signed: negative on redemption. */
export type LedgerEntry = {
  id: string;
  kind: 'earn' | 'redeem';
  label: string;
  coins: number;
  when: string;
};

export type RewardCat = 'flat' | 'free' | 'vip';

/**
 * Perks are **priced in Z-Coins**, and a ₹ label must equal what those coins buy.
 *
 * `r50` used to read "₹50 OFF" for 450 coins. At 1 coin = 10 paise (see
 * `packages/shared/src/reward.ts`) 450 coins are ₹45, so the label promised ₹5
 * more than checkout would apply. The fix is the price, not the promise: the
 * discount keeps its word and now costs what it is worth.
 *
 * Perks whose value is a thing rather than money — a service, a free item, a VIP
 * day — carry `valuePaise: null` and an explicit coin price, because the business
 * decides what those are worth and there is no rupee promise to contradict.
 */
export type Redemption = {
  id: string;
  label: string;
  sub: string;
  coins: number;
  /** What the perk is worth, when its label quotes rupees. null for goods/services. */
  valuePaise: number | null;
  cat: RewardCat;
  tag: string;
};

export const REDEMPTIONS: Redemption[] = [
  {
    id: 'bw',
    label: 'B&W Xerox ×10',
    sub: 'Cyber Hub Xerox service',
    coins: 50,
    valuePaise: null,
    cat: 'free',
    tag: 'SERVICE',
  },
  {
    id: 'r10',
    label: '₹10 OFF',
    sub: 'Any order',
    coins: paiseToCoins(1_000),
    valuePaise: 1_000,
    cat: 'flat',
    tag: 'FLAT DISCOUNT',
  },
  {
    id: 'fdel',
    label: 'FREE Delivery',
    sub: 'Next 3 orders',
    coins: 150,
    valuePaise: null,
    cat: 'free',
    tag: 'FREE ITEM',
  },
  {
    id: 'gday',
    label: 'Free Britannia Good Day',
    sub: 'Al-Madina Store pickup',
    coins: 150,
    valuePaise: null,
    cat: 'free',
    tag: 'FREE ITEM',
  },
  {
    id: 'r50',
    label: '₹50 OFF',
    sub: 'Orders ₹299+',
    coins: paiseToCoins(5_000),
    valuePaise: 5_000,
    cat: 'flat',
    tag: 'FLAT DISCOUNT',
  },
  {
    id: 'vip',
    label: 'VIP Fast Pass',
    sub: 'Priority runner, 1 day',
    coins: 800,
    valuePaise: null,
    cat: 'vip',
    tag: 'ZAFF VIP',
  },
];

export const BAZAAR_FILTERS: { id: 'all' | RewardCat; label: string }[] = [
  { id: 'all', label: 'All Perks' },
  { id: 'free', label: 'Free Items' },
  { id: 'flat', label: 'Flat Discounts' },
  { id: 'vip', label: 'VIP Passes' },
];

export const HOW_IT_WORKS = [
  {
    q: 'How to earn Z-Coins',
    a: 'Earn 1 coin for every ₹10 spent, credited after delivery. Reviews with photo proof earn bonus coins.',
  },
  {
    q: 'Where to use them',
    a: 'Apply Z-Coins with one toggle at checkout — valid on cash-on-delivery orders too.',
  },
  {
    q: 'Do coins expire?',
    a: 'Earned coins stay valid for 12 months, and 18 months for Gold tier (500+) members.',
  },
  {
    q: 'What is VIP Club?',
    a: '2000+ coins = Kohinoor tier: free delivery hamesha, priority runner aur 24/7 concierge hotline.',
  },
];

export const SEED_LEDGER: LedgerEntry[] = [
  {
    id: 'e1',
    kind: 'earn',
    label: 'Order #ZAF-84291 delivered',
    coins: 42,
    when: 'Today · 11:20 AM',
  },
  { id: 'e2', kind: 'earn', label: 'Photo review bonus', coins: 15, when: 'Today · 11:21 AM' },
  {
    id: 'e3',
    kind: 'earn',
    label: 'Order #ZAF-84105 delivered',
    coins: 68,
    when: 'Yesterday · 7:45 PM',
  },
  { id: 'e4', kind: 'earn', label: 'Referral — Suresh joined', coins: 100, when: 'Mon · 9:12 AM' },
  { id: 'e5', kind: 'redeem', label: '₹10 OFF redeemed', coins: -100, when: 'Sun · 6:30 PM' },
];

/** A perk is affordable when the balance covers it exactly — `>=`, not `>`. */
export function canAfford(balance: number, perk: { coins: number }): boolean {
  return balance >= perk.coins;
}

/** Coins still needed before a perk unlocks; 0 once it is affordable. */
export function coinsShort(balance: number, perk: { coins: number }): number {
  return Math.max(0, perk.coins - balance);
}

/** The perks visible under a bazaar filter. `'all'` shows everything. */
export function perksForFilter(filter: 'all' | RewardCat): typeof REDEMPTIONS {
  return filter === 'all' ? REDEMPTIONS : REDEMPTIONS.filter((r) => r.cat === filter);
}
