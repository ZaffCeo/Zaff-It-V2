import { Platform } from 'react-native';

import { BRAND_COLORS } from '@zaff-it/shared/tokens';

import { shouldCelebratePayment, verifyRazorpayPayment } from '@/core/api/payments';
import { describePaymentError, paymentErrorCopy } from '@/core/errors/paymentErrors';
import { trackOrderPlaced, trackPaymentFailed } from '@/core/analytics';
import { supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { humanizeError } from '@/core/errors/userFacingErrors';
import { openRazorpayCheckout, type RazorpayPrefill } from '@/integrations/razorpay/checkout';
import { generateUuidV4 } from '@/shared/utils/idempotencyKey';
import type { TranslationDictionary } from '@/i18n/types';
import type { PaymentMethod } from './PaymentSelector';
import {
  buildQuoteRpcArgs,
  CHECKOUT_ORDER_FN,
  CHECKOUT_QUOTE_RPC,
  classifyCheckoutFailure,
  readQuoteResult,
  type CheckoutPriceChange,
  type SubstitutionConsent,
} from '@/features/checkout/quote';

/**
 * Placing an order: the whole of it, in one place.
 *
 * ## Why this is not in the screen
 *
 * Three things have to be true at once here, and each of them is easy to break
 * while editing JSX:
 *
 *   1. **The price is the server's.** A quote is requested first and its id is
 *      sent with the order; the server charges that quote or refuses
 *      (`PRICE_CHANGED`). Nothing in this file computes money.
 *   2. **A refusal is not a failure.** `PRICE_CHANGED` means the order does not
 *      exist: no row, no hold, no coins. The customer is shown both totals and
 *      must tap again — which is the confirmation. Collapsing that into an error
 *      banner would teach people to tap through it.
 *   3. **A cart belongs to one seller.** The store id is part of the request and
 *      the server prices one store's lines; there are no multi-seller orders to
 *      reconcile, and this file must not imply one by looping over stores.
 *
 * Behaviour is the previous screen's, moved: the same guards, the same order,
 * the same Razorpay hand-off. What is new is the quote step, and it degrades to
 * the old behaviour when the database has not been migrated yet.
 */

/** The Razorpay order the native WebView screen needs to continue. */
export interface NativeRazorpayHandoff {
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  orderId: string;
  /** Which tab the checkout should open on (see `paymentPrefill.ts`). */
  prefill?: RazorpayPrefill;
}

export interface PlaceOrderDeps {
  items: ReadonlyArray<{ productId: string; quantity: number }>;
  /** Which checkout tab the customer chose on the payment page, if any. */
  razorpayPrefill?: RazorpayPrefill | undefined;
  storeId: string | null;
  userId: string | null;
  addressId: string | null;
  outsideZone: boolean;
  promoCode: string | null;
  useWallet: boolean;
  substitutionConsent: SubstitutionConsent;
  paymentMethod: PaymentMethod;
  idempotencyKey: string;
  /** False in a build without Supabase env — the DEV-only mock path. */
  supabaseConfigured: boolean;
  dev: boolean;
  setErrorMsg: (message: string | null) => void;
  setSubmitting: (submitting: boolean) => void;
  setActiveOrderId: (orderId: string) => void;
  setCelebrate: (value: { orderNumber: string | null; orderId: string }) => void;
  setPriceChange: (change: CheckoutPriceChange | null) => void;
  setIdempotencyKey: (key: string) => void;
  clearCart: () => void;
  onRequireLogin: () => void;
  onNativeRazorpay: (handoff: NativeRazorpayHandoff) => void;
  /**
   * The live dictionary. Payment copy is not listed key by key any more: the
   * classifier in `core/errors/paymentErrors.ts` decides which sentence a refusal
   * gets, and it needs all of them. Callers already pass `getTranslation(...)`.
   */
  t: TranslationDictionary;
}

export async function placeOrderFlow(deps: PlaceOrderDeps): Promise<void> {
  const {
    items,
    storeId,
    userId,
    addressId,
    outsideZone,
    promoCode,
    useWallet,
    substitutionConsent,
    paymentMethod,
    idempotencyKey,
    supabaseConfigured,
    dev,
    setErrorMsg,
    setSubmitting,
    setActiveOrderId,
    setCelebrate,
    setPriceChange,
    setIdempotencyKey,
    clearCart,
    onRequireLogin,
    onNativeRazorpay,
    razorpayPrefill,
    t,
  } = deps;

  if (items.length === 0 || storeId === null) return;
  setErrorMsg(null);

  // Guest browsing is allowed; ordering needs an account (orders, wallet and
  // refunds all key off auth.users). The cart is persisted locally, so the guest
  // returns to exactly this basket after signing in.
  if (userId === null) {
    setErrorMsg('Sign in to place your order. Your cart stays saved.');
    onRequireLogin();
    return;
  }

  if (addressId === null) {
    setErrorMsg('Please select a delivery address before placing your order.');
    return;
  }

  if (outsideZone) {
    setErrorMsg(`${t.outsideServiceArea} — change the delivery address and try again.`);
    return;
  }

  if (!supabaseConfigured) {
    if (!dev) {
      // Production build without Supabase env: fail loudly instead of showing a
      // fake "order placed" celebration for an order that does not exist.
      setErrorMsg(t.errorGeneric);
      return;
    }
    const mockOrderId = `ord_local_${Date.now()}`;
    setActiveOrderId(mockOrderId);
    setCelebrate({ orderNumber: null, orderId: mockOrderId });
    clearCart();
    return;
  }

  setSubmitting(true);
  setPriceChange(null);
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? '';

    /* Ask the server what this basket costs, and hold that number. The order is
     * only allowed to charge it (139). */
    const { data: quoteData, error: quoteError } = await supabase.rpc(
      CHECKOUT_QUOTE_RPC,
      buildQuoteRpcArgs({
        storeId,
        addressId,
        paymentMethod,
        couponCode: promoCode,
        useWallet,
        items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      }),
    );
    const { quote, unavailable, errorMessage } = readQuoteResult(quoteData, quoteError);
    if (quote === null && !unavailable) {
      setErrorMsg(humanizeError(errorMessage, t.errorGeneric));
      return;
    }

    const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/${CHECKOUT_ORDER_FN}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        store_id: storeId,
        address_id: addressId,
        payment_method: paymentMethod,
        coupon_code: promoCode,
        use_wallet: useWallet,
        /* The out-of-stock instruction (258). Older servers ignore the field;
         * current ones validate it against ask|allow|never. */
        substitution_consent: substitutionConsent,
        /* Omitted when the database has not been migrated yet (deploy skew):
         * checkout then behaves exactly as the previous release did. */
        ...(quote !== null ? { quote_id: quote.quoteId } : {}),
        items: items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
      }),
    });

    const json = (await response.json()) as {
      order_id?: string;
      order_number?: string;
      error?: { code?: string; message?: string; details?: unknown };
      payment?: {
        provider: 'razorpay' | 'cod';
        razorpay_order_id: string | null;
        amount_paise: number;
        currency: string;
      };
    };

    /* Every branch below that is not "order_id exists" means no order was
     * created — the server rolls the whole transaction back. A fresh key keeps
     * the next attempt a new attempt. */
    const failure = classifyCheckoutFailure(json.error);
    if (failure.kind !== 'other') {
      setIdempotencyKey(generateUuidV4());
      if (failure.kind === 'price_changed') setPriceChange(failure.change);
      else if (failure.kind === 'price_changed_unreadable')
        setErrorMsg(t.checkoutPriceChangedUnreadable);
      else if (failure.kind === 'rail_down') setErrorMsg(t.checkoutRailDown);
      else setErrorMsg(t.checkoutQuoteStale);
      return;
    }

    if (!response.ok || json.order_id === undefined) {
      setErrorMsg(humanizeError(json.error?.message, t.errorGeneric));
      return;
    }

    /*
     * Web: open the Razorpay popup for online payments.
     *
     * The popup result is UX signal, never payment proof. After a success the
     * server is asked to verify it (`razorpay-verify-payment`): signature over
     * the Razorpay order id WE stored, then Razorpay's own API for amount,
     * currency and captured status. The webhook stays the source of truth.
     */
    let paymentUnconfirmed = false;
    if (
      json.payment?.provider === 'razorpay' &&
      json.payment.razorpay_order_id &&
      Platform.OS === 'web'
    ) {
      try {
        const result = await openRazorpayCheckout({
          razorpayOrderId: json.payment.razorpay_order_id,
          amountPaise: json.payment.amount_paise,
          currency: json.payment.currency,
          orderNumber: json.order_number ?? '',
          themeColor: BRAND_COLORS.goldenYellow,
          prefill: razorpayPrefill,
        });
        if (result.outcome === 'failed') {
          paymentUnconfirmed = true;
          /*
           * Same classifier as the native WebView screen, so the browser popup does
           * not report a UPI daily limit as a decline either. The body already says
           * whether money moved; nothing is appended to it.
           */
          const info = describePaymentError({
            stage: 'failed',
            code: result.code,
            reason: result.reason,
            description: result.description,
          });
          setErrorMsg(paymentErrorCopy(info, t).body);
          trackPaymentFailed(info.kind);
        } else if (result.outcome === 'dismissed') {
          /* Closed without paying: the order is saved unpaid, so no celebration. */
          paymentUnconfirmed = true;
          const info = describePaymentError({ stage: 'dismissed' });
          setErrorMsg(paymentErrorCopy(info, t).body);
          trackPaymentFailed(info.kind);
        } else {
          /*
           * The popup said "paid". Ask the server, which recomputes the HMAC
           * over the Razorpay order id we stored and asks Razorpay for the
           * payment. Only then does the app show a confirmed payment; if the
           * answer is "not yet", the order is still saved and the webhook
           * settles it (that is the normal path for a slow bank).
           */
          const verification = await verifyRazorpayPayment({
            orderId: json.order_id,
            razorpayOrderId: result.razorpayOrderId ?? json.payment.razorpay_order_id,
            razorpayPaymentId: result.paymentId ?? '',
            razorpaySignature: result.signature ?? '',
          });
          if (!verification.verified) {
            paymentUnconfirmed = true;
            if (verification.reason === 'provider_failed') {
              const info = describePaymentError({
                stage: 'failed',
                code: verification.providerErrorCode,
                description: verification.providerErrorDescription,
              });
              setErrorMsg(paymentErrorCopy(info, t).body);
              trackPaymentFailed(info.kind);
            } else {
              setErrorMsg(t.checkoutPaymentConfirming);
              trackPaymentFailed('unconfirmed');
            }
          }
          /* `shouldCelebratePayment` is the single answer to "is this good news?" */
          if (!shouldCelebratePayment(verification)) paymentUnconfirmed = true;
        }
      } catch {
        paymentUnconfirmed = true;
        /* The window never opened, so nothing was charged — the calm default. */
        const info = describePaymentError({ stage: 'unconfirmed' });
        setErrorMsg(paymentErrorCopy(info, t).body);
        trackPaymentFailed(info.kind);
      }
    }

    if (
      json.payment?.provider === 'razorpay' &&
      json.payment.razorpay_order_id &&
      Platform.OS !== 'web'
    ) {
      // Android/iOS: the native WebView checkout performs the same post-flow
      // (clear basket, fresh idempotency key) on completion.
      trackOrderPlaced(items.reduce((sum, item) => sum + item.quantity, 0));
      onNativeRazorpay({
        razorpayOrderId: json.payment.razorpay_order_id,
        amountPaise: json.payment.amount_paise,
        currency: json.payment.currency,
        orderNumber: json.order_number ?? '',
        orderId: json.order_id,
        prefill: razorpayPrefill,
      });
      return;
    }

    /*
     * The order exists, so the basket is spent and the key is burnt either way.
     * The celebration is only shown when the payment is not known-bad: a failed
     * or still-confirming payment gets the banner above instead.
     */
    setActiveOrderId(json.order_id);
    if (!paymentUnconfirmed) {
      setCelebrate({ orderNumber: json.order_number ?? null, orderId: json.order_id });
    }
    clearCart();
    setIdempotencyKey(generateUuidV4());
  } catch {
    setErrorMsg(t.errorGeneric);
  } finally {
    setSubmitting(false);
  }
}
