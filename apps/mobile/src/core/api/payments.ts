/**
 * Payment verification, client side.
 *
 * This module exists so that "the payment worked" has exactly one meaning in the
 * app: the server said so after checking Razorpay's signature *and* Razorpay's
 * API. Nothing here can mark an order paid — the server derives that from
 * `payments.status`, and the Razorpay webhook still runs regardless.
 *
 * Deliberately best-effort:
 *   * a network failure here is not a payment failure (the webhook will land),
 *   * the caller gets `verificationUnavailable` and keeps the order,
 *   * no secret, no amount, no key: the three Checkout values plus our order id,
 *     which the server looks up and owns.
 */

import { supabase } from './supabase';

export type RazorpayVerification = {
  /** The server reconstructed the signature and Razorpay confirmed a capture. */
  verified: boolean;
  /** Only a captured payment is money in the bank. */
  collected: boolean;
  /** `captured` | `provider_failed` | `authorized_not_captured` | … */
  reason: string;
  /**
   * Why the bank said no, in the provider's own words — carried through so
   * `paymentErrors.ts` can tell a UPI limit from a short balance instead of
   * inferring it from `provider_failed` alone. Never shown raw.
   */
  providerErrorCode?: string;
  providerErrorDescription?: string;
  paymentStatus?: string;
  paymentState?: string;
  orderStatus?: string;
  amountPaise?: number;
};

const UNKNOWN: RazorpayVerification = {
  verified: false,
  collected: false,
  reason: 'verification_unavailable',
};

export async function verifyRazorpayPayment(input: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<RazorpayVerification> {
  if (
    !input.orderId ||
    !input.razorpayOrderId ||
    !input.razorpayPaymentId ||
    !input.razorpaySignature
  ) {
    return UNKNOWN;
  }

  try {
    const { data, error } = await supabase.functions.invoke('razorpay-verify-payment', {
      body: {
        order_id: input.orderId,
        razorpay_order_id: input.razorpayOrderId,
        razorpay_payment_id: input.razorpayPaymentId,
        razorpay_signature: input.razorpaySignature,
      },
    });
    if (error || !data || typeof data !== 'object') return UNKNOWN;

    const payload = data as {
      verified?: unknown;
      collected?: unknown;
      reason?: unknown;
      payment_status?: unknown;
      payment_state?: unknown;
      order_status?: unknown;
      amount_paise?: unknown;
      provider_error_code?: unknown;
      provider_error_description?: unknown;
    };

    return {
      verified: payload.verified === true,
      collected: payload.collected === true,
      reason: typeof payload.reason === 'string' ? payload.reason : 'unknown',
      paymentStatus:
        typeof payload.payment_status === 'string' ? payload.payment_status : undefined,
      paymentState: typeof payload.payment_state === 'string' ? payload.payment_state : undefined,
      orderStatus: typeof payload.order_status === 'string' ? payload.order_status : undefined,
      amountPaise: typeof payload.amount_paise === 'number' ? payload.amount_paise : undefined,
      providerErrorCode:
        typeof payload.provider_error_code === 'string' ? payload.provider_error_code : undefined,
      providerErrorDescription:
        typeof payload.provider_error_description === 'string'
          ? payload.provider_error_description
          : undefined,
    };
  } catch {
    // Offline, timeout, function not deployed yet: the webhook is still the
    // source of truth, so this is "not confirmed yet", never "failed".
    return UNKNOWN;
  }
}

/**
 * Should the app celebrate?
 *
 * Yes when the server verified the capture; yes when the payment is simply not
 * confirmed *yet* (the order exists and the webhook will settle it); no when the
 * provider says the payment failed — that would be congratulating someone whose
 * money did not move.
 */
export function shouldCelebratePayment(verification: RazorpayVerification): boolean {
  if (verification.verified) return true;
  return verification.reason !== 'provider_failed';
}
