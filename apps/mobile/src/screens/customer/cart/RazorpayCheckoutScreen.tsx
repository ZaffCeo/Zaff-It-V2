/**
 * Android/iOS Razorpay Standard Checkout via WebView (checkout.js).
 *
 * Shows a localized warm-cream loading overlay until checkout.js mounts, catches
 * script/network load errors cleanly, keeps pending bank verification separated
 * from declined payments with bounded auto-checks, and presents calm Obsidian &
 * Gold recovery actions.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Text } from '@/components/LocalizedText';
import { OrderPlacedCelebration } from '@/components/Celebration';
import type { RazorpayCheckoutParams } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { APP_VARIANT } from '@/core/config/variant';
import { getRazorpayKeyId, isCheckoutConfigured } from '@/integrations/razorpay/checkout';
import { isExternalUpiScheme } from '@/integrations/razorpay/upiIntent';
import { verifyRazorpayPayment } from '@/core/api/payments';
import { trackPaymentFailed } from '@/core/analytics';
import {
  describePaymentError,
  paymentErrorCopy,
  type PaymentErrorInfo,
} from '@/core/errors/paymentErrors';
import { getTranslation } from '@/i18n';
import { formatINR } from '@zaff-it/shared/money';
import {
  BRAND_COLORS,
  RADII,
  SEMANTIC_RAMPS,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import {
  CARD_RADIUS,
  CARD_SHADOW,
  PILL_RADIUS,
  PILL_SHADOW,
  TABULAR,
  WARM,
} from '@zaff-it/shared/warm';

type Props = {
  navigation: {
    canGoBack: () => boolean;
    goBack: () => void;
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
  route: { params?: RazorpayCheckoutParams };
};

export const RazorpayCheckoutScreen: React.FC<Props> = ({ navigation, route }) => {
  const {
    razorpayOrderId = '',
    amountPaise = 0,
    currency = 'INR',
    orderNumber = '',
    orderId = '',
    kind = 'order',
    prefill,
  } = route.params ?? {};
  const clearCart = useAppStore((s) => s.clearCart);
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);

  const checkoutConfigured = isCheckoutConfigured();
  const razorpayKeyId = checkoutConfigured ? getRazorpayKeyId() : '';

  const [failure, setFailure] = useState<PaymentErrorInfo | null>(null);
  const fail = (info: PaymentErrorInfo) => {
    trackPaymentFailed(info.kind);
    setFailure(info);
  };
  const [reloadKey, setReloadKey] = useState(0);
  const [webLoading, setWebLoading] = useState(true);
  const [celebrating, setCelebrating] = useState(false);
  const [confirmingPending, setConfirmingPending] = useState(false);
  const mountedRef = React.useRef(true);

  const failureCopy = failure ? paymentErrorCopy(failure, t) : null;
  const formattedAmount = formatINR(amountPaise);
  const headerSubLabel = [orderNumber, formattedAmount].filter(Boolean).join(' · ');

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

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const goBackSafely = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    const homeRoute =
      APP_VARIANT === 'seller'
        ? 'SellerTabs'
        : APP_VARIANT === 'rider'
          ? 'RiderTabs'
          : 'CustomerTabs';
    navigation.navigate(homeRoute);
  };

  const finishToTracking = () => {
    if (kind === 'order') {
      clearCart();
      if (orderId) navigation.navigate('OrderTracking', { orderId });
      else goBackSafely();
      return;
    }
    goBackSafely();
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

    if (data.type === 'checkout_ready') {
      setWebLoading(false);
      return;
    }

    if (data.type === 'success') {
      setWebLoading(false);
      if (kind !== 'order') {
        setCelebrating(true);
        return;
      }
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
      setWebLoading(false);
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
      setWebLoading(false);
      fail(describePaymentError({ stage: 'dismissed' }));
      return;
    }
  };

  const retry = () => {
    setFailure(null);
    setWebLoading(true);
    setReloadKey((k) => k + 1);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          onPress={goBackSafely}
          style={({ pressed }) => [styles.headerBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
        >
          <Ionicons name="arrow-back" size={20} color={WARM.ink} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {t.paymentSecureTitle}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {headerSubLabel}
          </Text>
        </View>
        {razorpayKeyId.startsWith('rzp_test_') ? (
          <View style={styles.testChip} accessibilityLabel={t.paymentTestModeA11y}>
            <Text style={styles.testChipText}>TEST PAYMENT</Text>
          </View>
        ) : (
          <View style={styles.safeBadge}>
            <Ionicons name="shield-checkmark" size={13} color={WARM.mintInk} />
            <Text style={styles.safeBadgeText} numberOfLines={1}>
              {t.paySecurePayments}
            </Text>
          </View>
        )}
      </View>

      {!checkoutConfigured ? (
        <View style={styles.stateWrap}>
          <View style={styles.stateCard}>
            <View style={[styles.iconCircle, styles.iconCircleDanger]}>
              <Ionicons name="alert-circle" size={34} color={BRAND_COLORS.coralRed} />
            </View>
            <Text style={styles.stateTitle}>{t.paymentOffTitle}</Text>
            <Text style={styles.stateSub}>{t.paymentOffBody}</Text>
            <Pressable
              onPress={() => finishToTracking()}
              style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t.paymentTrackingA11y}
            >
              <Text style={styles.laterText}>{t.paymentViewOrder}</Text>
            </Pressable>
          </View>
        </View>
      ) : confirmingPending ? (
        <View style={styles.stateWrap} testID="payment-confirming-state">
          <View style={styles.stateCard}>
            <View style={[styles.iconCircle, styles.iconCircleGold]}>
              <ActivityIndicator size="large" color={BRAND_COLORS.goldInkDeep} />
            </View>
            <Text style={styles.stateTitle}>{t.paymentConfirmingTitle}</Text>
            <Text style={styles.stateSub}>{t.paymentConfirmingBody}</Text>
            <View style={styles.amountBadge}>
              <Text style={styles.amountBadgeText}>{formattedAmount}</Text>
            </View>
            <View style={styles.guaranteePill}>
              <Ionicons name="shield-checkmark" size={14} color={WARM.mintInk} />
              <Text style={styles.guaranteeText}>{t.cartSafeGuarantee}</Text>
            </View>
          </View>
        </View>
      ) : !failure ? (
        <View style={styles.webviewContainer}>
          <WebView
            key={reloadKey}
            source={{ baseUrl: 'https://checkout.razorpay.com', html }}
            originWhitelist={['https://*.razorpay.com', 'https://razorpay.com', 'about:*']}
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            setSupportMultipleWindows={false}
            onLoadEnd={() => setWebLoading(false)}
            onError={() => {
              setWebLoading(false);
              fail(describePaymentError({ stage: 'unconfirmed' }));
            }}
            onHttpError={() => {
              setWebLoading(false);
              fail(describePaymentError({ stage: 'unconfirmed' }));
            }}
            onMessage={onMessage}
            onShouldStartLoadWithRequest={(req) => {
              if (isExternalUpiScheme(req.url)) {
                void Linking.openURL(req.url).catch(() => {
                  fail(describePaymentError({ stage: 'failed', reason: 'no_upi_app' }));
                });
                return false;
              }
              return true;
            }}
            style={styles.webview}
          />
          {webLoading ? (
            <View style={styles.loadingOverlay} testID="payment-webview-loading">
              <View style={styles.stateCard}>
                <View style={[styles.iconCircle, styles.iconCircleGold]}>
                  <ActivityIndicator size="large" color={BRAND_COLORS.goldInkDeep} />
                </View>
                <Text style={styles.stateTitle}>{t.payOpeningSecure}</Text>
                <View style={styles.amountBadge}>
                  <Text style={styles.amountBadgeText}>{formattedAmount}</Text>
                </View>
                <View style={styles.guaranteePill}>
                  <Ionicons name="shield-checkmark" size={14} color={WARM.mintInk} />
                  <Text style={styles.guaranteeText}>{t.cartSafeGuarantee}</Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.stateWrap}>
          <View style={styles.stateCard}>
            <View
              style={[
                styles.iconCircle,
                failure.kind === 'cancelled' || failure.kind === 'unconfirmed'
                  ? styles.iconCircleGold
                  : styles.iconCircleDanger,
              ]}
            >
              <Ionicons
                name={
                  failure.kind === 'cancelled' || failure.kind === 'unconfirmed'
                    ? 'information-circle'
                    : 'close-circle'
                }
                size={34}
                color={
                  failure.kind === 'cancelled' || failure.kind === 'unconfirmed'
                    ? BRAND_COLORS.goldInkDeep
                    : BRAND_COLORS.coralRed
                }
              />
            </View>
            <Text style={styles.stateTitle}>{failureCopy?.title}</Text>
            <Text style={styles.stateSub}>{failureCopy?.body}</Text>
            <Pressable
              onPress={failure.primary === 'retry' ? retry : () => finishToTracking()}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={failureCopy?.primaryLabel}
            >
              <Text style={styles.retryText}>{failureCopy?.primaryLabel}</Text>
              <Ionicons name="arrow-forward" size={16} color={WARM.goldStart} />
            </Pressable>
            {failure.primary === 'retry' ? (
              <Pressable
                onPress={() => finishToTracking()}
                style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={t.paymentTrackingA11y}
              >
                <Text style={styles.laterText}>{t.paymentViewOrder}</Text>
              </Pressable>
            ) : null}
          </View>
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
    prefill: opts.prefill,
  });
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<style>html,body{margin:0;padding:16px;background:${SURFACE_CREAM.background};color:${SURFACE_CREAM.textPrimary};font-family:sans-serif}</style>
<script>
  window.__zaffPost = function (obj) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(obj));
  };
</script>
<script src="https://checkout.razorpay.com/v1/checkout.js" onerror="window.__zaffPost({type:'failed',code:'NETWORK_ERROR',description:'script'})"></script>
</head>
<body>
<div id="status"></div>
<script>
  var payload = ${payload};
  var post = window.__zaffPost;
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
    if (typeof Razorpay === 'undefined') {
      throw new Error('NETWORK_ERROR');
    }
    var rzp = new Razorpay(payload);
    rzp.on('payment.failed', function (resp) {
      var err = resp.error || {};
      post({
        type: 'failed',
        code: err.code || '',
        reason: err.reason || '',
        description: err.description || ''
      });
    });
    rzp.open();
    post({ type: 'checkout_ready' });
  } catch (e) {
    post({ type: 'failed', code: 'CHECKOUT_INIT_ERROR', description: String(e && e.message) });
  }
</script>
</body>
</html>`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WARM.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    backgroundColor: WARM.surface,
    borderBottomWidth: 1,
    borderBottomColor: WARM.sandBorder,
  },
  testChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
    backgroundColor: WARM.sandTint,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldPressedText,
  },
  testChipText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: BRAND_COLORS.goldInkDeep,
  },
  safeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintBg,
  },
  safeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: WARM.mintInk,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  pressed: { opacity: 0.8 },
  headerCenter: { flex: 1, minWidth: 0 },
  headerTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    color: WARM.ink,
  },
  headerSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.muted,
    marginTop: 1,
    ...TABULAR,
  },
  webviewContainer: { flex: 1, position: 'relative' },
  webview: { flex: 1, backgroundColor: WARM.canvas },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  stateCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
    ...CARD_SHADOW,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  iconCircleGold: {
    backgroundColor: WARM.sandTint,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
  },
  iconCircleDanger: {
    backgroundColor: SEMANTIC_RAMPS.danger.surface,
  },
  stateTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    color: WARM.ink,
    textAlign: 'center',
  },
  stateSub: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: 21,
    color: SURFACE_CREAM.textSecondary,
    textAlign: 'center',
  },
  amountBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: PILL_RADIUS,
    backgroundColor: WARM.sandTint,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    marginTop: 2,
  },
  amountBadgeText: {
    fontSize: 16,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
  guaranteePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintBg,
    marginTop: SPACING.xs,
  },
  guaranteeText: {
    fontSize: 11,
    fontWeight: '700',
    color: WARM.mintInk,
    textAlign: 'center',
    flexShrink: 1,
  },
  retryBtn: {
    width: '100%',
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    backgroundColor: WARM.ink,
    borderWidth: 1.5,
    borderColor: WARM.gold,
    borderRadius: PILL_RADIUS,
    paddingHorizontal: SPACING.xl,
    marginTop: SPACING.sm,
    ...PILL_SHADOW,
  },
  retryText: {
    color: WARM.surface,
    fontWeight: '800',
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  laterBtn: {
    width: '100%',
    minHeight: TOUCH_TARGETS.recommendedSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.canvas,
    borderRadius: PILL_RADIUS,
    paddingHorizontal: SPACING.xl,
  },
  laterText: {
    color: WARM.ink,
    fontWeight: '700',
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
});
