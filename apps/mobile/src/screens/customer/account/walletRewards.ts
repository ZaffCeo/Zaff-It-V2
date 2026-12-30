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

import type { TranslationDictionary } from '@/i18n/types';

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
  /**
   * What the card renders. The English `label`/`sub`/`tag` below stay as the
   * canonical values — the rupee-invariant test reads them, the search index
   * reads them, and neither may move with the active locale. The bazaar shows
   * the dictionary's version when it has one.
   */
  labelKey: keyof TranslationDictionary;
  subKey: keyof TranslationDictionary;
  tagKey: keyof TranslationDictionary;
  label: string;
  sub: string;
  coins: number;
  /** What the perk is worth, when its label quotes rupees. null for goods/services. */
  valuePaise: number | null;
  /**
   * Whether the platform can actually honour this perk today.
   *
   * The only way coins leave a balance is `p_use_wallet` at order creation
   * (`025_w6_wallet_rules.sql`): up to 10% of the product subtotal, and fees are
   * explicitly never wallet-paid. So a rupee discount is redeemable, and a free
   * delivery, a free item, a service or a priority pass is not — there is no
   * coupon or fulfilment path behind them. They stay visible because they are the
   * roadmap, but tapping one must not take coins for something that cannot arrive.
   */
  redeemableAtCheckout: boolean;
  /** Shown when the perk is not live yet; required when it is not redeemable. */
  reasonKey?: keyof TranslationDictionary;
  unavailableReason?: string;
  cat: RewardCat;
  tag: string;
};

export const REDEMPTIONS: Redemption[] = [
  {
    id: 'bw',
    labelKey: 'wlPerkBwLabel',
    subKey: 'wlPerkBwSub',
    tagKey: 'wlPerkBwTag',
    label: 'B&W Xerox ×10',
    sub: 'Cyber Hub Xerox service',
    coins: 50,
    valuePaise: null,
    redeemableAtCheckout: false,
    reasonKey: 'wlPerkBwReason',
    unavailableReason: 'Print-shop perks need a store-side voucher flow — not live yet.',
    cat: 'free',
    tag: 'SERVICE',
  },
  {
    id: 'r10',
    labelKey: 'wlPerkR10Label',
    subKey: 'wlPerkR10Sub',
    tagKey: 'wlPerkR10Tag',
    label: '₹10 OFF',
    sub: 'Any order',
    coins: paiseToCoins(1_000),
    valuePaise: 1_000,
    redeemableAtCheckout: true,
    cat: 'flat',
    tag: 'FLAT DISCOUNT',
  },
  {
    id: 'fdel',
    labelKey: 'wlPerkFdelLabel',
    subKey: 'wlPerkFdelSub',
    tagKey: 'wlPerkFdelTag',
    label: 'FREE Delivery',
    sub: 'Next 3 orders',
    coins: 150,
    valuePaise: null,
    redeemableAtCheckout: false,
    reasonKey: 'wlPerkFdelReason',
    unavailableReason: 'Delivery fees are never paid with coins — this needs a coupon.',
    cat: 'free',
    tag: 'FREE ITEM',
  },
  {
    id: 'gday',
    labelKey: 'wlPerkGdayLabel',
    subKey: 'wlPerkGdaySub',
    tagKey: 'wlPerkGdayTag',
    label: 'Free snack pack',
    sub: 'Pick up at a partner store',
    coins: 150,
    valuePaise: null,
    redeemableAtCheckout: false,
    reasonKey: 'wlPerkGdayReason',
    unavailableReason: 'A free item has to come from the store, not from your balance.',
    cat: 'free',
    tag: 'FREE ITEM',
  },
  {
    id: 'r50',
    labelKey: 'wlPerkR50Label',
    subKey: 'wlPerkR50Sub',
    tagKey: 'wlPerkR50Tag',
    label: '₹50 OFF',
    sub: 'Orders ₹299+',
    coins: paiseToCoins(5_000),
    valuePaise: 5_000,
    redeemableAtCheckout: true,
    cat: 'flat',
    tag: 'FLAT DISCOUNT',
  },
  {
    id: 'vip',
    labelKey: 'wlPerkLabelVip',
    subKey: 'wlPerkVipSub',
    tagKey: 'wlPerkVipTag',
    label: 'VIP Fast Pass',
    sub: 'Priority runner, 1 day',
    coins: 800,
    valuePaise: null,
    redeemableAtCheckout: false,
    reasonKey: 'wlPerkVipReason',
    unavailableReason:
      'Priority rider assignment opens with expanded fleet slots in your Makrana zone.',
    cat: 'vip',
    tag: 'ZAFF VIP',
  },
];

/* The chips are chrome, so they carry an id and the screen looks the label up in
 * the dictionary (`wlFilter*`) — a filter that says "Free Items" in English is the
 * one piece of the bazaar a customer cannot read. */
export const BAZAAR_FILTERS: { id: 'all' | RewardCat }[] = [
  { id: 'all' },
  { id: 'free' },
  { id: 'flat' },
  { id: 'vip' },
];

export const HOW_IT_WORKS = [
  {
    q: 'How to earn Z-Coins',
    a: 'Earn 1 coin for every ₹10 spent, credited after delivery. Reviews with photo proof earn bonus coins.',
  },
  {
    q: 'Where to use them',
    a: 'Apply Z-Coins with one toggle at checkout — up to 10% of the order, on cash-on-delivery too. Delivery and handling fees are never paid with coins.',
  },
  {
    q: 'Do coins expire?',
    a: 'Earned and bonus coins stay valid for 90 days; refunded coins get 180 days. The passbook shows the expiry on every credit.',
  },
  {
    q: 'What are the tiers?',
    a: 'Silver, Gold at 500 coins earned and Kohinoor at 2000 — a badge on your wallet today. Free delivery and priority dispatch for tiers are not live yet, so nothing is promised for them.',
  },
];

/**
 * What tapping a perk should say.
 *
 * The wallet used to take the coins locally, write a passbook row and promise the
 * perk would "apply at checkout" — but nothing carried that perk to checkout, so
 * in demo builds the coins simply disappeared. Coins are only spent by the order
 * RPC, so this returns an explanation, never a mutation.
 */
export function redemptionMessage(
  perk: Redemption,
  balance: number | null,
  t?: TranslationDictionary,
): string {
  const label = (t && t[perk.labelKey]) || perk.label;
  if (!perk.redeemableAtCheckout) {
    const reason = perk.reasonKey ? t?.[perk.reasonKey] : undefined;
    return reason ?? perk.unavailableReason ?? 'This perk is not live yet.';
  }
  if (balance !== null && !canAfford(balance, perk)) {
    const template = t?.wlPerkCoinsNeeded ?? '{n} more Z-Coins needed for {perk}.';
    return template.replace('{n}', String(coinsShort(balance, perk))).replace('{perk}', label);
  }
  const template =
    t?.wlPerkSpendAtCheckout ??
    'Spend {n} Z-Coins at checkout — turn on "Use Z-Coins" while placing the order.';
  return template.replace('{n}', String(perk.coins));
}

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
