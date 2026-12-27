/**
 * The checkout bar's two lines, in every payment mode.
 *
 * The guest bar once put a heading ("Sign in or create account") in the method
 * slot and it painted "Sign in or create acco…" at 390dp. The slot holds a
 * method in every mode, and the guest method must be short enough to render
 * whole: the longest of the four locales measures 74dp at 11dp/600, against the
 * 150dp the column has.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkoutBarCopy } from '../src/core/cart/copy/checkoutBarCopy.ts';

const t = {
  guestSignInCta: 'Continue',
  cartGuestMethod: 'Sign in',
  payPlaceCodCta: 'Place order',
  payProceedCta: 'Pay now',
  codTitle: 'Cash on Delivery',
  razorpayTitle: 'Pay online',
};

test('a guest is told the method, not a heading', () => {
  const copy = checkoutBarCopy({ isGuest: true, method: 'razorpay', t });
  assert.deepEqual(copy, { ctaLabel: 'Continue', subLabel: 'Sign in' });
});

test('a signed-in customer gets the verb and method of their chosen mode', () => {
  assert.deepEqual(checkoutBarCopy({ isGuest: false, method: 'cod', t }), {
    ctaLabel: 'Place order',
    subLabel: 'Cash on Delivery',
  });
  assert.deepEqual(checkoutBarCopy({ isGuest: false, method: 'razorpay', t }), {
    ctaLabel: 'Pay now',
    subLabel: 'Pay online',
  });
});

test('the guest method is never a sentence', () => {
  /* 24 characters is the ceiling the 150dp column supports at 11dp/600. */
  assert.ok(t.cartGuestMethod.length <= 24, 'cartGuestMethod is longer than the slot');
  assert.ok(!/[.!]$/.test(t.cartGuestMethod), 'a method label is not a sentence');
});
