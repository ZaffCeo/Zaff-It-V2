/**
 * Razorpay Checkout (web popup) loader.
 *
 * Web-only: injects checkout.razorpay.com/v1/checkout.js once and opens the
 * standard Razorpay popup. Native (Android/iOS) will use react-native-razorpay
 * during the EAS build phase; callers should gate on Platform.OS === 'web'.
 *
 * The key id is a PUBLIC identifier (safe in the client). Test-mode default is
 * `rzp_test_…` — set EXPO_PUBLIC_RAZORPAY_KEY_ID for the live key at launch.
 *
 * Payment confirmation is server-side: the razorpay-webhook edge function
 * verifies the HMAC signature and flips payments.status='captured'. The popup
 * result alone is treated as UX signal, never as payment proof.
 */

import { BRAND_COLORS } from '@zaff-it/shared/tokens';

const TEST_KEY_ID = 'rzp_test_U4wgGfEVOXrjH5';

/**
 * Resolved lazily on purpose.
 *
 * This module is reachable from the navigator's import graph, so a throw at
 * module scope would white-screen the whole app at boot — for a value that is
 * only needed the moment checkout opens. Deferring keeps the fail-closed
 * guarantee (a production build can never charge with the test key) while
 * leaving browse, cart and order history fully usable.
 */
function resolveRazorpayKeyId(): string {
  const keyId = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;
  if (keyId) return keyId;
  if (process.env.EXPO_PUBLIC_ENV === 'production') {
    throw new Error(
      'ZAFF-IT misconfigured: EXPO_PUBLIC_RAZORPAY_KEY_ID missing — refusing to open checkout with a test key in production.',
    );
  }
  return TEST_KEY_ID;
}

let cachedKeyId: string | null = null;

/** Public key id. Throws only when a production build is missing the env key. */
export function getRazorpayKeyId(): string {
  if (cachedKeyId === null) cachedKeyId = resolveRazorpayKeyId();
  return cachedKeyId;
}

/** Checkout availability without throwing — for rendering UI. */
export function isCheckoutConfigured(): boolean {
  try {
    getRazorpayKeyId();
    return true;
  } catch {
    return false;
  }
}

const CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

type RazorpayHandlerResponse = {
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  };
};

type RazorpayInstance = {
  open: () => void;
  on: (event: string, cb: (r: RazorpayHandlerResponse) => void) => void;
};

type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadCheckoutScript(): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout is web-only'));
  }
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Failed to load Razorpay checkout.js'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * The documented `prefill` keys we use. `method` opens checkout on a tab; `vpa` and
 * `wallet` fill the handle / wallet. Razorpay ignores an unknown key rather than
 * failing, but we still keep the union narrow so a typo is a type error.
 */
export type RazorpayPrefill = {
  method?: 'upi' | 'card' | 'wallet' | 'netbanking';
  vpa?: string;
  wallet?: string;
};

export type RazorpayCheckoutInput = {
  /** PUBLIC key id (rzp_test_… / rzp_live_…). */
  keyId?: string;
  /** Razorpay order id returned by checkout-create-order. */
  razorpayOrderId: string;
  amountPaise: number;
  currency?: string;
  orderNumber?: string;
  prefillName?: string;
  prefillPhone?: string;
  prefillEmail?: string;
  /** Which tab checkout should open on, and any handle to fill in. */
  prefill?: RazorpayPrefill;
  themeColor?: string;
};

export type RazorpayCheckoutResult =
  /**
   * The three values Checkout hands back. They are NOT proof of payment — they
   * are what `razorpay-verify-payment` needs in order to prove it server-side
   * (signature over our stored order id + Razorpay's own API).
   */
  | {
      outcome: 'success';
      paymentId?: string;
      razorpayOrderId?: string;
      signature?: string;
    }
  /*
   * `code` and `reason` travel with the description because a description alone is
   * prose Razorpay is free to reword — the classifier in `core/errors/paymentErrors.ts`
   * uses all three to tell a UPI daily limit from a short balance.
   */
  | { outcome: 'failed'; description?: string; code?: string; reason?: string }
  | { outcome: 'dismissed' };

export async function openRazorpayCheckout(
  input: RazorpayCheckoutInput,
): Promise<RazorpayCheckoutResult> {
  await loadCheckoutScript();
  const Ctor = window.Razorpay;
  if (!Ctor) throw new Error('Razorpay checkout unavailable');

  return new Promise<RazorpayCheckoutResult>((resolve) => {
    let settled = false;
    // CR fix: a failed attempt can be retried INSIDE the same modal — record
    // the error but keep the promise pending so a later success still wins.
    let attemptError: { description?: string; code?: string; reason?: string } | undefined;
    const finish = (result: RazorpayCheckoutResult) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const rzp = new Ctor({
      key: input.keyId ?? getRazorpayKeyId(),
      order_id: input.razorpayOrderId,
      amount: input.amountPaise,
      currency: input.currency ?? 'INR',
      name: 'Zaff-It',
      description: input.orderNumber ? `Order ${input.orderNumber}` : 'Hyperlocal order',
      prefill: {
        name: input.prefillName,
        contact: input.prefillPhone,
        email: input.prefillEmail,
        method: input.prefill?.method,
        vpa: input.prefill?.vpa,
        wallet: input.prefill?.wallet,
      },
      notes: input.orderNumber ? { order_number: input.orderNumber } : undefined,
      theme: { color: input.themeColor ?? BRAND_COLORS.goldenYellow },
      // AUDIT H1: documented callback surface only — `handler` (success),
      // `modal.ondismiss` (closed) and the `payment.failed` event. The old
      // `payment.success/error/dismiss` event names are not documented and
      // never fired, so the awaited promise could hang forever.
      handler: (resp: RazorpayHandlerResponse) => {
        finish({
          outcome: 'success',
          paymentId: resp.razorpay_payment_id,
          razorpayOrderId: resp.razorpay_order_id,
          signature: resp.razorpay_signature,
        });
      },
      modal: {
        confirm_close: true,
        ondismiss: () => {
          if (attemptError) {
            finish({ outcome: 'failed', ...attemptError });
          } else {
            finish({ outcome: 'dismissed' });
          }
        },
      },
    });

    rzp.on('payment.failed', (resp: RazorpayHandlerResponse) => {
      attemptError = {
        description: resp.error?.description,
        code: resp.error?.code,
        reason: resp.error?.reason,
      };
    });

    rzp.open();
  });
}
