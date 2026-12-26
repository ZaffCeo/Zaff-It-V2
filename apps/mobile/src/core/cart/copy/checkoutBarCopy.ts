/**
 * What the checkout bar says, decided once.
 *
 * The bar carries a verb ("Continue", "Place order", "Pay now") and, under it,
 * the method that verb will use ("Sign in", "Cash on Delivery", "Pay online").
 * They were two ternaries beside the JSX in the screen, which is how the guest
 * bar came to wear a heading-length sentence in the method slot: measured at
 * 390dp, "Sign in or create account" needed 156dp of a 150dp column and painted
 * "Sign in or create acco…" — the one line that tells a signed-out customer what
 * the button does.
 *
 * The rule this file encodes: the method slot holds a *method*, the same shape
 * in every payment mode, and never a sentence.
 */
import type { TranslationDictionary } from '@/i18n/types';

export type CheckoutMethod = 'razorpay' | 'cod' | string;

export interface CheckoutBarCopy {
  /** The verb on the bar. */
  ctaLabel: string;
  /** The method line under it. */
  subLabel: string;
}

export function checkoutBarCopy(input: {
  isGuest: boolean;
  method: CheckoutMethod;
  t: Pick<
    TranslationDictionary,
    | 'guestSignInCta'
    | 'cartGuestMethod'
    | 'payPlaceCodCta'
    | 'payProceedCta'
    | 'codTitle'
    | 'razorpayTitle'
  >;
}): CheckoutBarCopy {
  const { isGuest, method, t } = input;
  if (isGuest) return { ctaLabel: t.guestSignInCta, subLabel: t.cartGuestMethod };
  if (method === 'cod') return { ctaLabel: t.payPlaceCodCta, subLabel: t.codTitle };
  return { ctaLabel: t.payProceedCta, subLabel: t.razorpayTitle };
}
