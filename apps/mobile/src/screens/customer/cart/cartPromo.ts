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
export function applyLocalPromoTotals(
  base: CartTotalsPaise,
  code: string | null,
): CartTotalsPaise {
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
