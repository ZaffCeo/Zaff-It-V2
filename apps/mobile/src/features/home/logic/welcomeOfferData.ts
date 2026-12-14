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
import type { WelcomeOfferId } from '@/components/welcomeOffersConfig';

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

export const WELCOME_OFFER_DATA: readonly WelcomeOfferData[] = [
  {
    id: 'WELCOME30',
    code: 'WELCOME30',
    eyebrow: 'MOST POPULAR',
    headline: '₹30 OFF + FREE DELIVERY',
    terms: 'Min. order ₹299',
    freeDeliveryThresholdPaise: 29900,
    minOrderPaise: 29900,
    gives: { discountPaise: 3000, freeDelivery: true, feeFree: false },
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
