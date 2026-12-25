import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BRAND_COLORS, SURFACE_CREAM, TYPOGRAPHY, SPACING, RADII } from '@zaff-it/shared/tokens';
import { OrderPlacedCelebration } from '@/components/Celebration';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { getRazorpayKeyId, isCheckoutConfigured } from '@/integrations/razorpay/checkout';
import { verifyRazorpayPayment } from '@/core/api/payments';
import { trackPaymentFailed } from '@/core/analytics';
import {
  describePaymentError,
  paymentErrorCopy,
  type PaymentErrorInfo,
} from '@/core/errors/paymentErrors';
import { formatINR } from '@zaff-it/shared/money';
import { getTranslation } from '@/i18n';

type Props = NativeStackScreenProps<CustomerStackParamList, 'RazorpayCheckout'>;

/**
 * Android/iOS Razorpay Standard Checkout via WebView (checkout.js).
 *
 * Why WebView and not react-native-razorpay: the native SDK module pins older
 * React Native/new-arch assumptions; on Expo SDK 57 / RN 0.86 the WebView
 * approach uses Razorpay's official web SDK inside an in-app browser with a
 * postMessage bridge, no extra native SDK risk. Payment confirmation remains
 * SERVER-side (razorpay-webhook HMAC) — the WebView result is UX signal only,
 * identical to the web popup flow.
 *
 * UPI intent handling: some payment methods try to open external UPI apps via
 * intent:// URLs — we hand those to the OS from onShouldStartLoadWithRequest.
 */
export const RazorpayCheckoutScreen: React.FC<Props> = ({ navigation, route }) => {
  const {
    razorpayOrderId = '',
    amountPaise = 0,
    currency = 'INR',
    orderNumber = '',
    orderId = '',
    prefill,
  } = route.params ?? {};
  const clearCart = useAppStore((s) => s.clearCart);
  /*
   * Payment chrome follows the customer's language like everything else.
   *
   * This screen had no language access at all, and the copy here is what a customer reads
   * at the two worst moments in the app: the payment did not go through, and the payment
   * window closed before anything was charged. In both cases the app is asking them to
   * trust that the order is saved — in a language they may not read.
   */
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  // Resolved lazily: a production build without EXPO_PUBLIC_RAZORPAY_KEY_ID must
  // still render this screen (with a clear banner) rather than white-screen.
  const checkoutConfigured = isCheckoutConfigured();
  const razorpayKeyId = checkoutConfigured ? getRazorpayKeyId() : '';
  /*
   * What went wrong, as a *class* rather than as a sentence. Null while the window
   * is open. `core/errors/paymentErrors.ts` owns the classification and the wording,
   * so the two worst moments in the app speak the customer's language and say what
   * happened to the money — a UPI daily limit used to read exactly like a decline.
   */
  const [failure, setFailure] = useState<PaymentErrorInfo | null>(null);
  const fail = (info: PaymentErrorInfo) => {
    trackPaymentFailed(info.kind);
    setFailure(info);
  };
  const [reloadKey, setReloadKey] = useState(0);
  const failureCopy = failure ? paymentErrorCopy(failure, t) : null;

  const html = useMemo(
    () =>
      buildCheckoutHtml({
        razorpayOrderId,
        amountPaise,
        currency,
        orderNumber,
        keyId: razorpayKeyId,
        prefill,
      }),
    [razorpayOrderId, amountPaise, currency, orderNumber, razorpayKeyId, prefill],
  );

  const [celebrating, setCelebrating] = useState(false);
  const [confirmingPending, setConfirmingPending] = useState(false);
  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const finishToTracking = () => {
    // Mirror CartCheckoutScreen's post-payment flow: clear the local basket and
    // land on order tracking. Webhook remains the payment source of truth.
    clearCart();
    if (orderId) navigation.navigate('OrderTracking', { orderId });
    else navigation.goBack();
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let data: {
      type?: string;
      code?: string;
      reason?: string;
      description?: string;
      paymentId?: string;
      razorpayOrderId?: string;
      signature?: string;
    };
    try {
      data = JSON.parse(String(event.nativeEvent.data));
    } catch {
      return;
    }
    if (data.type === 'success') {
      /*
       * Server-side verification before any "paid" signal (same rule as web):
       * the signature is recomputed over the Razorpay order id we stored and
       * Razorpay's API is asked for the capture. Pending bank confirmation
       * shows a calm "Confirming your payment..." screen with bounded auto-checks
       * strictly separated from FAILED.
       */
      setConfirmingPending(true);
      void (async () => {
        const verifyPayload = {
          orderId,
          razorpayOrderId: data.razorpayOrderId || razorpayOrderId,
          razorpayPaymentId: data.paymentId ?? '',
          razorpaySignature: data.signature ?? '',
        };
        let verification = await verifyRazorpayPayment(verifyPayload);
        for (let attempt = 0; attempt < 2; attempt += 1) {
          if (!mountedRef.current) return;
          if (verification.verified && verification.collected) break;
          if (verification.reason === 'provider_failed') break;
          await new Promise((resolve) => setTimeout(resolve, 2500));
          if (!mountedRef.current) return;
          verification = await verifyRazorpayPayment(verifyPayload);
        }
        if (!mountedRef.current) return;
        setConfirmingPending(false);
        if (verification.verified && verification.collected) {
          setCelebrating(true);
          return;
        }
        if (verification.reason === 'provider_failed') {
          fail(
            describePaymentError({
              stage: 'failed',
              code: verification.providerErrorCode,
              description: verification.providerErrorDescription,
            }),
          );
          return;
        }
        fail(describePaymentError({ stage: 'unconfirmed' }));
      })();
      return;
    }
    if (data.type === 'failed') {
      fail(
        describePaymentError({
          stage: 'failed',
          code: data.code,
          reason: data.reason,
          description: data.description,
        }),
      );
      return;
    }
    if (data.type === 'dismissed') {
      /* Closed the window. Not a failure, and nothing was charged. */
      fail(describePaymentError({ stage: 'dismissed' }));
      return;
    }
  };

  const retry = () => {
    setFailure(null);
    setReloadKey((k) => k + 1);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          hitSlop={4}
          onPress={() => navigation.goBack()}
          style={styles.headerBtn}
          accessibilityLabel={t.a11yBack}
        >
          <Ionicons name="arrow-back" size={20} color={SURFACE_CREAM.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t.paymentSecureTitle}</Text>
          <Text style={styles.headerSub}>
            {orderNumber} · {formatINR(amountPaise)}
          </Text>
        </View>
        {razorpayKeyId.startsWith('rzp_test_') ? (
          // W33 honesty: test-mode keys must be unmistakable on-device
          <View style={styles.testChip} accessibilityLabel={t.paymentTestModeA11y}>
            <Text style={styles.testChipText}>TEST PAYMENT</Text>
          </View>
        ) : null}
      </View>

      {!checkoutConfigured ? (
        // Fail-closed, but readable. We never open checkout with a test key in a
        // production build — the customer gets an honest explanation instead of
        // a crashed screen or a fake payment.
        <View style={styles.stateWrap}>
          <Ionicons name="alert-circle" size={54} color={BRAND_COLORS.coralRed} />
          <Text style={styles.stateTitle}>{t.paymentOffTitle}</Text>
          <Text style={styles.stateSub}>{t.paymentOffBody}</Text>
          <Pressable
            onPress={() => finishToTracking()}
            style={styles.laterBtn}
            accessibilityRole="button"
            accessibilityLabel={t.paymentTrackingA11y}
          >
            <Text style={styles.laterText}>{t.paymentViewOrder}</Text>
          </Pressable>
        </View>
      ) : confirmingPending ? (
        <View style={styles.stateWrap} testID="payment-confirming-state">
          <Ionicons name="hourglass-outline" size={54} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.stateTitle}>{t.paymentConfirmingTitle}</Text>
          <Text style={styles.stateSub}>{t.paymentConfirmingBody}</Text>
          <Text style={[styles.stateSub, { fontSize: 12, marginTop: 4 }]}>
            {t.cartSafeGuarantee}
          </Text>
        </View>
      ) : !failure ? (
        <WebView
          key={reloadKey}
          source={{ baseUrl: 'https://checkout.razorpay.com', html }}
          originWhitelist={['https://*.razorpay.com', 'https://razorpay.com', 'about:*']}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          setSupportMultipleWindows={false}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={(req) => {
            // Hand external app switches (UPI intents) to the OS.
            if (req.url.startsWith('intent://') || req.url.startsWith('upi://')) {
              void Linking.openURL(req.url).catch(() => undefined);
              return false;
            }
            return true;
          }}
          style={styles.webview}
        />
      ) : (
        <View style={styles.stateWrap}>
          <Ionicons
            name={
              failure.kind === 'cancelled' || failure.kind === 'unconfirmed'
                ? 'information-circle'
                : 'close-circle'
            }
            size={54}
            color={
              failure.kind === 'cancelled' || failure.kind === 'unconfirmed'
                ? BRAND_COLORS.goldenYellow
                : BRAND_COLORS.coralRed
            }
          />
          <Text style={styles.stateTitle}>{failureCopy?.title}</Text>
          {/* The body already says whether money moved, so nothing is appended to it. */}
          <Text style={styles.stateSub}>{failureCopy?.body}</Text>
          <Pressable
            onPress={failure.primary === 'retry' ? retry : () => finishToTracking()}
            style={styles.retryBtn}
            accessibilityRole="button"
            accessibilityLabel={failureCopy?.primaryLabel}
          >
            <Text style={styles.retryText}>{failureCopy?.primaryLabel}</Text>
          </Pressable>
          {/* One primary action. "Check status" IS going to the order, so a second
              "View order" button under it would be the same tap twice. */}
          {failure.primary === 'retry' ? (
            <Pressable
              onPress={() => finishToTracking()}
              style={styles.laterBtn}
              accessibilityRole="button"
              accessibilityLabel={t.paymentTrackingA11y}
            >
              <Text style={styles.laterText}>{t.paymentViewOrder}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      {celebrating ? (
        <OrderPlacedCelebration
          orderNumber={orderNumber}
          onDone={() => {
            setCelebrating(false);
            finishToTracking();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
};

function buildCheckoutHtml(opts: {
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  keyId: string;
  prefill?: import('@/integrations/razorpay/checkout').RazorpayPrefill;
}): string {
  const payload = JSON.stringify({
    key: opts.keyId,
    order_id: opts.razorpayOrderId,
    amount: opts.amountPaise,
    currency: opts.currency,
    name: 'ZAFF-IT',
    description: `Order ${opts.orderNumber}`,
    theme: { color: BRAND_COLORS.goldenYellow },
    /* Opens checkout on the tab the customer already chose. Undefined keys are dropped
     * by JSON.stringify, so an untouched choice leaves checkout as it was. */
    prefill: opts.prefill,
  });
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<style>html,body{margin:0;padding:16px;background:${SURFACE_CREAM.background};color:${SURFACE_CREAM.textPrimary};font-family:sans-serif}</style>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
<div id="status">Opening the payment window…</div>
<script>
  var payload = ${payload};
  var post = function (obj) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(obj));
  };
  /*
   * AUDIT P2: the success path used to rely on rzp.on('payment.dismissed')
   * and never sent a success message at all, so a real payment inside the
   * WebView produced no signal. "handler" is the documented success callback;
   * it also gives us the two values razorpay-verify-payment needs.
   */
  payload.handler = function (resp) {
    post({
      type: 'success',
      paymentId: (resp && resp.razorpay_payment_id) || '',
      razorpayOrderId: (resp && resp.razorpay_order_id) || payload.order_id,
      signature: (resp && resp.razorpay_signature) || ''
    });
  };
  payload.modal = {
    confirm_close: true,
    ondismiss: function () { post({ type: 'dismissed' }); }
  };
  try {
    var rzp = new Razorpay(payload);
    rzp.on('payment.failed', function (resp) {
      /* code + reason + description: the classifier needs all three to tell a UPI
       * daily limit from a short balance, and the description alone is prose that
       * Razorpay is free to reword. */
      var err = resp.error || {};
      post({
        type: 'failed',
        code: err.code || '',
        reason: err.reason || '',
        description: err.description || ''
      });
    });
    rzp.open();
    document.getElementById('status').style.display = 'none';
  } catch (e) {
    /* The sheet never opened, so the bank was never asked. The classifier needs
     * the code, not prose: a startup exception used to arrive as an English
     * sentence that matched none of the bank wordings. */
    post({ type: 'failed', code: 'CHECKOUT_INIT_ERROR', description: String(e && e.message) });
  }
</script>
</body>
</html>`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SURFACE_CREAM.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    gap: SPACING.xs,
    backgroundColor: SURFACE_CREAM.heroTop,
    borderBottomWidth: 1,
    borderBottomColor: SURFACE_CREAM.creamBorder,
  },
  testChip: {
    alignSelf: 'flex-start',
    marginLeft: SPACING.xs,
    marginBottom: SPACING.xs,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldSoftStrong,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldPressedText,
  },
  testChipText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: BRAND_COLORS.goldInkDeep,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_CREAM.surface2,
  },
  headerCenter: { flex: 1, marginLeft: 2 },
  headerTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
    color: SURFACE_CREAM.textPrimary,
  },
  headerSub: { fontSize: TYPOGRAPHY.bodySm.fontSize, color: SURFACE_CREAM.textMuted, marginTop: 1 },
  webview: { flex: 1, backgroundColor: SURFACE_CREAM.background },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  stateTitle: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
  },
  stateSub: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: 20,
    color: SURFACE_CREAM.textSecondary,
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: 12,
    marginTop: SPACING.sm,
  },
  retryText: {
    color: BRAND_COLORS.charcoalBlack,
    fontWeight: '800',
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  laterBtn: {
    borderWidth: 1,
    borderColor: SURFACE_CREAM.borderStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.xl,
    paddingVertical: 12,
  },
  laterText: {
    color: SURFACE_CREAM.textPrimary,
    fontWeight: '700',
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
});
