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
   * Display only — the server enforces the real threshold.
   */
  freeDeliveryThresholdPaise: number | null;
  /** Minimum order in paise. Display only — server enforces. */
  minOrderPaise: number;
}

/**
 * Asset width/height, shared by all three slides. The slider derives its aspect
 * ratio from this rather than hard-coding 16:9 in the layout, so a future
 * banner at a different ratio only needs this constant updated.
 */
export const WELCOME_BANNER_SIZE = { width: 1056, height: 594 } as const;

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
  },
] as const;

/** How long each slide stays up, in ms. */
export const WELCOME_AUTOSLIDE_MS = 4000;

/** Horizontal transition duration, in ms. */
export const WELCOME_TRANSITION_MS = 400;
