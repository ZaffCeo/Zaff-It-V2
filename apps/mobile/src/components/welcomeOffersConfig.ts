import { useCallback } from 'react';

/**
 * Welcome offer slides — the three first-order offers, as data.
 *
 * Kept in its own module so the slider component stays purely presentational
 * and this list can be edited (or later swapped for a server-driven feed)
 * without touching layout code.
 *
 * ## What the client is and is not allowed to do
 *
 * Everything here is *display copy*. The numbers below are the same numbers the
 * customer sees printed on the banner artwork, and they must stay consistent
 * with the `promotions` rows in Supabase — but they are not authoritative.
 *
 * `cart-preview` and `checkout-create-order` remain the only places that decide:
 *   - whether this customer is eligible for a first-order offer at all,
 *   - whether the basket clears `min_order_paise`,
 *   - what the discount actually is,
 *   - whether a promo has already been redeemed (no duplicate, no stacking).
 *
 * Selecting a slide here only sets the local `promoCode`. Nothing is applied
 * and no total is recomputed client-side — the server does that on preview and
 * on order creation. If this file and the database ever disagree, the database
 * wins and the customer sees the server's number.
 *
 * ## The offer rules, in plain language
 *
 * Rules the founder asked for, and the shape they take in code:
 *
 * 1. **First order only.** An offer is for a customer with no completed or
 *    in-flight order yet — not "first order using this code", literally their
 *    first order on the platform.
 * 2. **Brand new customers only.** An account must be new; existing customers
 *    who have ordered before cannot claim any of the three.
 * 3. **One offer, ever, per customer.** Of the three codes exactly one can be
 *    redeemed. Redeeming WELCOME30 burns WELCOME50 and WELCOME FREE for that
 *    customer permanently.
 * 4. **One redemption per code per customer**, and the welcome campaign has a
 *    finite budget: when the campaign's total redemptions are exhausted the
 *    offer stops being offered.
 * 5. **Codes do not stack** with each other or with any other promo.
 * 6. **Thresholds are per offer, on the goods subtotal** — delivery and
 *    handling fees do not count toward them.
 *
 * Rule 3 is the one that makes this a *campaign* rather than three coupons, and
 * it is why `WELCOME_CAMPAIGN_ID` exists: the three codes share one ledger so
 * "already used a welcome offer" is a single question with a single answer.
 */

export type WelcomeOfferId = 'WELCOME30' | 'WELCOME50' | 'WELCOME FREE';

export interface WelcomeOfferSlide {
  /** Stable key for lists. */
  id: WelcomeOfferId;
  /** Coupon code shown in the artwork and applied at checkout. */
  code: string;
  /** Small eyebrow label, matches the badge printed on the banner. */
  eyebrow: string;
  /** Headline, used for accessibility only — the artwork carries the visual. */
  headline: string;
  /** Terms line, used for accessibility and as a fallback when artwork fails. */
  terms: string;
  /**
   * Banner artwork, 1056x594 (16:9) at 2x.
   *
   * WebP rather than PNG: 162 KB for all three instead of 2.0 MB, and the mean
   * per-channel difference from the source PNGs is 1.2/255 — not visible.
   *
   * The artwork already contains a "Select Offer" button drawn into it. The
   * slider therefore does not draw its own button on top; selection is handled
   * by the border + check badge, and tapping anywhere on the card selects.
   */
  bannerImage: number;
  /**
   * Free-delivery threshold for this offer in paise, when the offer includes
   * free delivery. `null` means delivery is charged as usual.
   *
   * Display only — the server enforces the real threshold.
   */
  freeDeliveryThresholdPaise: number | null;
  /** Minimum order in paise. Display only — server enforces. */
  minOrderPaise: number;

  /**
   * What this offer gives the customer, for the terms sheet. Derived from the
   * artwork rather than invented: the three posters differ in exactly these
   * three axes — flat discount, delivery, threshold.
   */
  gives: {
    /** Flat discount in paise. `0` when the offer is delivery-only. */
    discountPaise: number;
    /** Whether delivery is free, and above which subtotal. */
    freeDelivery: boolean;
    /** Whether handling/other fees are waived. Never claimed unless true. */
    feeFree: boolean;
  };
}

/**
 * Asset width/height, shared by all three slides. The slider derives its aspect
 * ratio from this rather than hard-coding 16:9 in the layout, so a future
 * banner at a different ratio only needs this constant updated.
 */
export const WELCOME_BANNER_SIZE = { width: 1056, height: 594 } as const;

/**
 * All three codes belong to one campaign.
 *
 * This is the identifier the server uses to answer "has this customer already
 * taken *any* welcome offer?" — not "has this code been used?". Without it, a
 * customer can redeem WELCOME30, then WELCOME50, then WELCOME FREE, and the
 * campaign pays out three times to someone who was only ever meant to get one.
 */
export const WELCOME_CAMPAIGN_ID = 'WELCOME_FIRST_ORDER';

export const WELCOME_OFFERS: readonly WelcomeOfferSlide[] = [
  {
    id: 'WELCOME30',
    code: 'WELCOME30',
    eyebrow: 'MOST POPULAR',
    headline: '₹30 OFF + FREE DELIVERY',
    terms: 'Min. order ₹299',
    bannerImage: require('../../assets/banners/welcome30.webp'),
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
    bannerImage: require('../../assets/banners/welcome50.webp'),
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
    bannerImage: require('../../assets/banners/welcome_free.webp'),
    freeDeliveryThresholdPaise: 19900,
    minOrderPaise: 19900,
    gives: { discountPaise: 0, freeDelivery: true, feeFree: false },
  },
] as const;

/*
 * The six welcome rules used to live here as an English string array. They now
 * live in the i18n dictionary (`woRule1`–`woRule6`) because they are the longest
 * customer-facing copy in the app; `WelcomeOffersSlider` reads them from there.
 */

/** How long each slide stays up, in ms. */
export const WELCOME_AUTOSLIDE_MS = 4000;

/** Horizontal transition duration, in ms. */
export const WELCOME_TRANSITION_MS = 400;

/**
 * Does a basket clear this offer's threshold?
 *
 * The threshold is compared against the goods subtotal only. A single helper so
 * the slider, the terms sheet and any future caller cannot disagree about what
 * "min. order" means.
 */
export function meetsWelcomeThreshold(offer: WelcomeOfferSlide, subtotalPaise: number): boolean {
  return subtotalPaise >= offer.minOrderPaise;
}

/**
 * Selecting a welcome code only *chooses* it — no discount is computed here.
 *
 * The discount is the checkout's to compute from the code, and duplicating that
 * arithmetic in a slide's onPress is how a banner starts promising 50% off an
 * order the server prices at 30%.
 */
export function useWelcomeSelect(deps: {
  setSelectedCode: (code: string | null) => void;
  setPromoCode: (code: string | null) => void;
  setHomeToast: (message: string | null) => void;
}): (code: string) => void {
  const { setSelectedCode, setPromoCode, setHomeToast } = deps;
  return useCallback(
    (code: string) => {
      setSelectedCode(code);
      setPromoCode(code);
      setHomeToast(`${code} selected — discount is applied at checkout`);
    },
    [setSelectedCode, setPromoCode, setHomeToast],
  );
}
