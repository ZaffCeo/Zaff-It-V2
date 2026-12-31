/**
 * Local promo maths for the cart.
 *
 * Moved out of `CartCheckoutScreen` so the discount rules can be tested without
 * mounting a screen — they touch money, so "it looks right" is not a standard
 * worth accepting.
 *
 * ## Why this is "local"
 *
 * The server recomputes totals on order placement and is the authority; this
 * only exists to show the discount in the bill summary before checkout. That is
 * also why the two codes below are hard-coded: they are pilot launch coupons,
 * not a coupon engine. When a real coupon table arrives, this function should be
 * deleted rather than extended.
 *
 * ## The rules, explicitly
 *
 *   ZAFFMAKRANA   ₹25 flat off, orders >= ₹199
 *   ZAFFFIRST     ₹50 flat off, orders >= ₹199
 *
 * Anything else, an empty code, or an empty basket leaves the totals untouched.
 */
import type { CartTotalsPaise } from '@/store/useAppStore';
import { formatPaise } from '@zaff-it/shared/money';

/** Minimum subtotal for either pilot coupon. */
export const PROMO_MIN_SUBTOTAL_PAISE = 19_900; // ₹199

/** Flat discounts by normalised code, in paise. */
export const PROMO_FLAT_PAISE: Record<string, number> = {
  ZAFFMAKRANA: 2_500, // ₹25
  ZAFFFIRST: 5_000, // ₹50
};

/**
 * Applies a pilot coupon to a set of totals.
 *
 * Returns `base` unchanged (same object) when the code does not apply, so callers
 * can rely on reference equality to skip a re-render.
 */
export function applyLocalPromoTotals(base: CartTotalsPaise, code: string | null): CartTotalsPaise {
  if (code === null || code.trim() === '' || base.subtotalPaise === 0) {
    return base;
  }

  const normalized = code.trim().toUpperCase();
  const flat = PROMO_FLAT_PAISE[normalized] ?? 0;
  const discountPaise = base.subtotalPaise >= PROMO_MIN_SUBTOTAL_PAISE ? flat : 0;

  // A code that names no coupon behaves like no code at all.
  if (discountPaise === 0) return base;

  const grandTotalPaise = Math.max(
    0,
    base.subtotalPaise + base.deliveryFeePaise + base.handlingFeePaise - discountPaise,
  );

  return { ...base, discountPaise, grandTotalPaise };
}

/**
 * What the cart says after a code is typed.
 *
 * The copy lives with the rules so it cannot drift from them: it used to be
 * retyped in the screen, which is how feedback ends up promising a minimum the
 * bill does not apply. Returns `null` when there is nothing to say, so callers
 * can pass the result straight to state.
 *
 * No emoji. A tick or a warning sign renders differently on every device and
 * reads as decoration next to a money figure.
 */
export function promoFeedback(input: {
  code: string;
  /** Subtotal in paise; omit while the server is still validating. */
  subtotalPaise?: number;
}): string | null {
  const code = input.code.trim().toUpperCase();
  if (code === '') return null;

  /* Server configured: the verdict comes back from the preview call, so all the
   * cart can honestly say is that it is asking. */
  if (input.subtotalPaise === undefined) return `Checking ${code}...`;

  const flat = PROMO_FLAT_PAISE[code];
  if (flat === undefined) return 'Promo code will be validated at server checkout.';

  if (input.subtotalPaise < PROMO_MIN_SUBTOTAL_PAISE) {
    return `Add items worth ${formatPaise(PROMO_MIN_SUBTOTAL_PAISE)}+ to unlock ${code}.`;
  }
  return `${code} applied — ${formatPaise(flat)} off.`;
}

export interface ValidateCouponRpcResult {
  valid?: boolean;
  code?: string;
  description?: string;
  discount_paise?: number;
  benefit_kind?: string;
  free_delivery?: boolean;
  coins?: number;
  reason?: string;
  min_order_paise?: number;
}

export function formatCouponRpcFeedback(
  result: ValidateCouponRpcResult | null | undefined,
  requestedCode: string,
  labels: {
    promoValidCoins: string;
    promoValidFreeDelivery: string;
    promoValidDiscount: string;
    promoInvalidExpired: string;
    promoMinOrderReason: string;
    promoLimitReached: string;
  },
): { valid: boolean; message: string } {
  const code = (result?.code || requestedCode).trim().toUpperCase();
  if (!result || result.valid !== true) {
    const reason = result?.reason ?? 'invalid_or_expired';
    if (reason === 'min_order_not_met' && typeof result?.min_order_paise === 'number') {
      return {
        valid: false,
        message: labels.promoMinOrderReason.replace(
          '{amount}',
          formatPaise(result.min_order_paise),
        ),
      };
    }
    if (reason === 'per_user_limit_reached' || reason === 'not_eligible') {
      return { valid: false, message: labels.promoLimitReached };
    }
    return { valid: false, message: labels.promoInvalidExpired };
  }

  if (result.benefit_kind === 'free_delivery' || result.free_delivery === true) {
    return { valid: true, message: labels.promoValidFreeDelivery.replace('{code}', code) };
  }
  if (result.benefit_kind === 'coins' && typeof result.coins === 'number' && result.coins > 0) {
    return {
      valid: true,
      message: labels.promoValidCoins
        .replace('{code}', code)
        .replace('{coins}', String(result.coins)),
    };
  }
  const discountPaise = Math.trunc(Number(result.discount_paise ?? 0));
  if (discountPaise > 0) {
    return {
      valid: true,
      message: labels.promoValidDiscount
        .replace('{code}', code)
        .replace('{amount}', formatPaise(discountPaise)),
    };
  }
  return { valid: true, message: result.description || code };
}
