/**
 * The three first-order offers, as pure data — no images, no React Native.
 *
 * Split out of `components/welcomeOffersConfig.ts` because that module
 * `require()`s the banner artwork so Metro can bundle it, and Node's ESM loader
 * refuses `require` — which made every rule about money in this file untestable.
 * The rules are the interesting part: a headline that says "₹30 OFF" while the
 * coupon grants ₹3,000 paise is a support ticket, and a "FREE DELIVERY" badge at
 * a threshold the fee table already covers is a promise that costs nothing to
 * keep and therefore shouldn't be advertised as a benefit.
 */
import { deliveryFeePaise } from '@zaff-it/shared/pricing/deliveryFee';
import { paiseToCoins } from '@zaff-it/shared/reward';

/**
 * The three offer ids.
 *
 * Declared here rather than in `components/welcomeOffersConfig.ts` to break an
 * import cycle: the config imports this module's data, so this module must not
 * import the config back — not even for a type, because dependency-cruiser counts
 * type imports as edges and the cycle was failing the architecture gate. The config
 * re-exports it, so every existing consumer still imports from one place.
 */
export type WelcomeOfferId = 'WELCOME30' | 'WELCOME50' | 'WELCOME FREE';

export interface WelcomeOfferData {
  id: WelcomeOfferId;
  code: string;
  eyebrow: string;
  headline: string;
  terms: string;
  freeDeliveryThresholdPaise: number | null;
  minOrderPaise: number;
  gives: { discountPaise: number; freeDelivery: boolean; feeFree: boolean };
}

/**
 * WELCOME30's banner artwork reads "₹30 OFF + FREE DELIVERY".
 *
 * It does not have free delivery to give: the fee table already charges nothing
 * at ₹299, which is the same cart value the offer's own minimum requires. So the
 * claim was crediting the customer for something they already had. The data now
 * says ₹30 and nothing else; the artwork still needs regenerating, which is a
 * design task and is listed with the other founder-blocked items.
 *
 * That is a copy fix, not a pricing one: what the coupon is worth is unchanged.
 */
export const WELCOME_OFFER_DATA: readonly WelcomeOfferData[] = [
  {
    id: 'WELCOME30',
    code: 'WELCOME30',
    eyebrow: 'MOST POPULAR',
    headline: '₹30 OFF',
    terms: 'Min. order ₹299',
    freeDeliveryThresholdPaise: null,
    minOrderPaise: 29900,
    gives: { discountPaise: 3000, freeDelivery: false, feeFree: false },
  },
  {
    id: 'WELCOME50',
    code: 'WELCOME50',
    eyebrow: 'BIG SAVINGS',
    headline: '₹50 OFF',
    terms: 'Min. order ₹499 · Delivery charges apply.',
    // ₹50 off, but delivery is charged — so no free-delivery threshold.
    freeDeliveryThresholdPaise: null,
    minOrderPaise: 49900,
    gives: { discountPaise: 5000, freeDelivery: false, feeFree: false },
  },
  {
    id: 'WELCOME FREE',
    code: 'WELCOMEFREE',
    eyebrow: 'DELIVERY SAVINGS',
    headline: 'FREE DELIVERY',
    terms: 'Min. order ₹199',
    freeDeliveryThresholdPaise: 19900,
    minOrderPaise: 19900,
    gives: { discountPaise: 0, freeDelivery: true, feeFree: false },
  },
] as const;

/**
 * What the offer is worth, in **Z-Coins** — the only form this platform pays
 * rewards in (see `packages/shared/src/reward.ts`).
 *
 * A discount converts directly. A free-delivery promise is worth whatever the fee
 * table would have charged at that threshold, so it converts too — 150 coins for
 * the ₹15 waived at ₹199. Expressing both in one currency is what lets the slider,
 * the wallet and the ledger agree about the size of a reward without three
 * different literals.
 */
export function rewardCoinsFor(offer: WelcomeOfferData): number {
  const waiverPaise =
    offer.gives.freeDelivery && offer.freeDeliveryThresholdPaise !== null
      ? deliveryFeePaise(offer.freeDeliveryThresholdPaise)
      : 0;
  return paiseToCoins(offer.gives.discountPaise + waiverPaise);
}
