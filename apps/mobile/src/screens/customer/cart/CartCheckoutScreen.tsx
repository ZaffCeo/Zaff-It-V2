import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { Image, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, pickProductArt, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';

import { styles } from './styles';
import { computePriceDrift, type PriceDrift } from './priceDrift';
import { PriceDriftBanner, PriceDriftLineMeta } from './PriceDriftBanner';
import { PromoCodeCard } from './PromoCodeCard';
import { PaymentSelector, type PaymentMethod, type CodAvailability } from './PaymentSelector';
import { useShieldCodStatus } from '@/features/customer/hooks/useShieldCodStatus';
import { CodAppealModal } from './CodAppealModal';
import { useCodAppeal } from '@/features/customer/hooks/useCodAppeal';
import { ForgotRail, type ForgotSuggestion } from './ForgotRail';
import { applyLocalPromoTotals, promoFeedback as promoFeedbackFor } from './cartPromo';
import {
  computeLocalCartTotalsPaise,
  formatPaise,
  useAppStore,
  type CartTotalsPaise,
} from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { openRazorpayCheckout } from '@/integrations/razorpay/checkout';
import { UnserviceableState } from '@/components/EdgeStates';
import { ErrorRetryBanner, LoadingSkeleton, PrimaryButton } from '@/components/StateViews';
import { EmptyCartPremium } from '@/components/EdgeStates';
import { OrderPlacedCelebration } from '@/components/Celebration';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { SavingsChip } from '@/shared/ui';
import { FreeDeliveryMeter } from '@/features/cart/components/FreeDeliveryMeter';
import type { CustomerTabParamList } from '@/navigation/types';
import { humanizeError } from '@/core/errors/userFacingErrors';
import { FLAGS } from '@/core/flags/flagNames';
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags';
import { generateUuidV4 } from '@/shared/utils/idempotencyKey';

export const CartCheckoutScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const language = useAppStore((s) => s.language);
  /** Bottom bar hides on forward scroll, returns on back-scroll. */
  const onScrollChrome = useAutoHideBar();
  /* The dock floats over the page, so the scroll content must clear it. */
  const bottomBarHeight = useBottomBarHeight();
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const selectedAddressId = useAppStore((s) => s.selectedAddressId);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  const cartStoreId = useAppStore((s) => s.cartStoreId);
  const cartStoreName = useAppStore((s) => s.cartStoreName);
  const cartItems = useAppStore((s) => s.cartItems);
  const promoCode = useAppStore((s) => s.promoCode);
  const setPromoCode = useAppStore((s) => s.setPromoCode);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);
  const addToCart = useAppStore((s) => s.addToCart);
  const clearCart = useAppStore((s) => s.clearCart);
  const setActiveOrderId = useAppStore((s) => s.setActiveOrderId);
  const t = getTranslation(language);
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  /** Selected address sits outside the live delivery zone — no order can be placed. */
  const outsideZone = !zone.serviceable;

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('razorpay');
  /*
   * The platform kill switch (`payments.cod`). Read here, above the order-intent
   * effect, because the payment method is part of the intent: if cash is switched
   * off, the order must be sent with the method the customer is actually on.
   */
  const flags = useFeatureFlags();
  const codSwitchedOff = !flags.isEnabled(FLAGS.codPayments);
  /* A customer must not stay on a payment method that just disappeared, and the
   * order must not be sent with it either. Derived rather than written back into
   * state: an effect that corrected `paymentMethod` would re-render the whole
   * screen to change a value one expression can compute. */
  const effectivePaymentMethod: PaymentMethod =
    codSwitchedOff && paymentMethod === 'cod' ? 'razorpay' : paymentMethod;
  const [promoInput, setPromoInput] = useState(promoCode ?? '');
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // W30 founder: order-placed celebration (real success only, <=600ms burst)
  const [celebrate, setCelebrate] = useState<{
    orderNumber: string | null;
    orderId: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  /** store-level blocker (closed / out-of-zone) — friendly card, not an error dump */
  const [storeIssue, setStoreIssue] = useState<{ code: string; message: string } | null>(null);
  const [serverTotals, setServerTotals] = useState<CartTotalsPaise | null>(null);
  /*
   * What moved between the basket's remembered prices and the server's live quote.
   * `null` means "not compared yet", which is deliberately distinct from a drift
   * with `hasChanges: false` — the banner stays hidden in both, but only the
   * latter lets us stop worrying about it.
   */
  const [priceDrift, setPriceDrift] = useState<PriceDrift | null>(null);
  const [applyWallet, setApplyWallet] = useState(false);
  const [walletInfo, setWalletInfo] = useState<{
    balanceCoins: number;
    usablePaise: number;
  } | null>(null);

  // Stable Idempotency-Key per cart state to prevent duplicate orders on retry
  const cartSignature = useMemo(
    () =>
      cartItems
        .map((i) => `${i.productId}:${i.quantity}`)
        .sort()
        .join('|'),
    [cartItems],
  );
  const [idempotencyKey, setIdempotencyKey] = useState<string>(generateUuidV4);

  useEffect(() => {
    setIdempotencyKey(generateUuidV4());
    // EXTAUDIT-7 fix (client): applyWallet changes the order intent — the
    // retry key must change with it (server now also compares payload_hash).
  }, [cartSignature, effectivePaymentMethod, selectedAddressId, promoCode, applyWallet]);

  const localTotals = useMemo(() => {
    const base = computeLocalCartTotalsPaise(cartItems, zone);
    return applyLocalPromoTotals(base, promoCode);
  }, [cartItems, zone, promoCode]);

  // W33 Phase 1: cross-sell from the cart's own store — cheapest in-stock
  // items that are not already in the basket. Fetch fail ho to section
  // dikhta hi nahi (koi dummy suggestion nahi).
  const [forgotItems, setForgotItems] = useState<ForgotSuggestion[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!isSupabaseConfigured() || cartStoreId === null || cartItems.length === 0) {
      setForgotItems([]);
      return;
    }
    const loadForgot = async () => {
      const { data, error } = await supabase.rpc('get_store_catalogue', {
        p_store_id: cartStoreId,
        p_category_id: null,
        p_search: null,
        p_limit: 30,
        p_offset: 0,
      });
      if (cancelled) return;
      if (error || !Array.isArray(data)) {
        setForgotItems([]);
        return;
      }
      const inCart = new Set(cartItems.map((i) => i.productId));
      const suggestions = (data as Array<Record<string, unknown>>)
        .map((row) => ({
          productId: String(row.product_id),
          name: String(row.name),
          unitLabel: String(row.unit_label ?? '1 unit'),
          unitPricePaise: Math.trunc(Number(row.selling_price_paise ?? 0)),
          mrpPaise: Math.trunc(Number(row.mrp_paise ?? 0)),
          availableToSell: Math.trunc(Number(row.available_to_sell ?? 0)),
          imageUrl:
            typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
        }))
        .filter(
          (row) => row.availableToSell > 0 && row.unitPricePaise > 0 && !inCart.has(row.productId),
        )
        .sort((a, b) => a.unitPricePaise - b.unitPricePaise)
        .slice(0, 6);
      if (!cancelled) setForgotItems(suggestions);
    };
    void loadForgot();
    return () => {
      cancelled = true;
    };
  }, [cartStoreId, cartItems]);

  const handleAddSuggested = useCallback(
    (item: ForgotSuggestion) => {
      if (cartStoreId === null) return;
      addToCart({
        productId: item.productId,
        storeId: cartStoreId,
        storeName: cartStoreName ?? '',
        name: item.name,
        unitLabel: item.unitLabel,
        unitPricePaise: item.unitPricePaise,
        mrpPaise: item.mrpPaise,
        imageUrl: item.imageUrl,
      });
      setForgotItems((prev) => prev.filter((p) => p.productId !== item.productId));
    },
    [addToCart, cartStoreId, cartStoreName],
  );

  const validateCartTotals = useCallback(async () => {
    // CR fix: capture the sequence FIRST — even the empty-cart and
    // unconfigured early-return paths must invalidate any in-flight preview.
    const seq = ++previewSeqRef.current;
    setStoreIssue(null);
    if (cartItems.length === 0 || cartStoreId === null) {
      setServerTotals(null);
      return;
    }

    if (!isSupabaseConfigured()) {
      setServerTotals(localTotals);
      return;
    }

    setValidating(true);
    setErrorMsg(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/cart-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          store_id: cartStoreId,
          address_id: selectedAddressId,
          coupon_code: promoCode,
          items: cartItems.map((i) => ({
            product_id: i.productId,
            quantity: i.quantity,
          })),
        }),
      });

      const json = (await response.json()) as {
        subtotal_paise?: number;
        delivery_fee_paise?: number;
        handling_fee_paise?: number;
        discount_paise?: number;
        grand_total_paise?: number;
        wallet?: { balance_coins?: number; usable_coins?: number; usable_paise?: number };
        /*
         * The per-line truth. `cart-preview` has always returned this and the
         * screen has always thrown it away, reading only the totals — which is
         * exactly how a ₹40 line ended up next to a ₹45 total with no
         * explanation. Typed here so it cannot be ignored again silently.
         */
        items?: Array<{
          product_id: string;
          name: string;
          quantity: number;
          unit_price_paise: number;
          mrp_paise: number;
          in_stock: boolean;
          available_to_sell: number;
          max_qty_per_order: number;
        }>;
        promo_error?: string;
        error?: { message?: string; code?: string };
      };

      if (seq !== previewSeqRef.current) return;
      if (!response.ok) {
        const errCode = json.error?.code ?? '';
        if (['STORE_CLOSED', 'OUT_OF_SERVICE_ZONE'].includes(errCode)) {
          // Store-level blocker: friendly "store closed / outside zone" card instead
          // of a scary error banner. NOT_FOUND deliberately EXCLUDED — it also
          // fires for a missing address or a removed product (not store-level).
          setStoreIssue({ code: errCode, message: json.error?.message ?? t.errorGeneric });
          setErrorMsg(null);
        } else {
          setErrorMsg(humanizeError(json.error?.message, t.errorGeneric));
        }
        setServerTotals(localTotals);
        return;
      }

      if (seq !== previewSeqRef.current) return;
      setServerTotals({
        subtotalPaise: Math.trunc(json.subtotal_paise ?? localTotals.subtotalPaise),
        deliveryFeePaise: Math.trunc(json.delivery_fee_paise ?? localTotals.deliveryFeePaise),
        handlingFeePaise: Math.trunc(json.handling_fee_paise ?? localTotals.handlingFeePaise),
        discountPaise: Math.trunc(json.discount_paise ?? 0),
        grandTotalPaise: Math.trunc(json.grand_total_paise ?? localTotals.grandTotalPaise),
      });
      if (seq === previewSeqRef.current) {
        setWalletInfo({
          balanceCoins: Math.trunc(json.wallet?.balance_coins ?? 0),
          usablePaise: Math.trunc(json.wallet?.usable_paise ?? 0),
        });
        /*
         * Compare the basket's remembered prices with the server's live ones.
         * Only computed when the server actually sent lines: an absent `items`
         * means we know nothing new, and "no news" must not render as "no
         * changes" — the banner simply stays as it was.
         */
        if (Array.isArray(json.items)) {
          setPriceDrift(
            computePriceDrift(
              cartItems.map((i) => ({
                productId: i.productId,
                name: i.name,
                quantity: i.quantity,
                unitPricePaise: i.unitPricePaise,
              })),
              json.items,
            ),
          );
        }
      }
      // AUDIT H6: surface the server's promo verdict — no more stuck
      // "Validating…" when the code is rejected; clear the dead code.
      if (json.promo_error) {
        setPromoFeedback(`Promo not applied — ${json.promo_error}`);
        setPromoInput('');
        setPromoCode(null);
      } else if (promoCode && seq === previewSeqRef.current) {
        setPromoFeedback(`${promoCode} applied.`);
      }
    } catch {
      if (seq === previewSeqRef.current) {
        setServerTotals(localTotals);
      }
    } finally {
      // CR fix: a superseded request must not clear the newer one's spinner.
      if (seq === previewSeqRef.current) {
        setValidating(false);
      }
    }
  }, [
    cartItems,
    cartStoreId,
    promoCode,
    selectedAddressId,
    localTotals,
    t.errorGeneric,
    setPromoCode,
  ]);

  useEffect(() => {
    validateCartTotals();
  }, [validateCartTotals]);

  /*
   * ── COD AVAILABILITY ──────────────────────────────────────────────────────────
   * Asked of the server on mount via `useShieldCodStatus`. The verdict folds
   * together three things the client must not compute: the risk band, the number
   * of COD orders this customer already has in flight, and any admin restriction.
   *
   * It is a convenience, not a gate. `create_checkout_order` re-derives all of it
   * at the moment of ordering, because a risk score can move between this call
   * and the tap on "Place order" — and because a modified client must not be able
   * to grant itself COD.
   */
  const shieldCod = useShieldCodStatus();

  useEffect(() => {
    void shieldCod.refresh();
    // Intentionally mount-only: re-probing on every render would hammer the RPC,
    // and the appeal flow refreshes explicitly after a submission.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * Appeal state lives in a hook beside the modal that renders it — the screen
   * keeps only the open/closed flag it needs for the payment selector.
   */
  const appeal = useCodAppeal(shieldCod.fileAppeal);

  /*
   * Two independent reasons cash can be unavailable, and they must not be
   * conflated: the platform kill switch (`payments.cod`) turns COD off for
   * everyone in the zone within a minute, while the shield status is about this
   * customer's own cash behaviour. The switch wins, because it is the lever used
   * when the payment path itself is broken.
   */
  const codAvailability: CodAvailability | undefined = codSwitchedOff
    ? { available: false, reason: null }
    : shieldCod.status
      ? {
          available: shieldCod.status.codAvailable,
          reason: shieldCod.status.explanation,
          activeOrders: shieldCod.status.activeCodOrders,
          maxOrders: shieldCod.status.maxCodOrders,
          highValueThresholdPaise: shieldCod.status.highValueThresholdPaise ?? undefined,
        }
      : undefined;

  // AUDIT H3: monotonic sequence so a SLOW older cart-preview response can
  // never overwrite newer totals (display-only guard; server always re-prices).
  const previewSeqRef = useRef(0);

  const handleApplyPromo = () => {
    const cleaned = promoInput.trim().toUpperCase();
    if (cleaned.length === 0) {
      setPromoCode(null);
      setPromoFeedback(null);
      return;
    }
    setPromoCode(cleaned);
    /* The wording, the threshold and the saving all come from `cartPromo`, which
     * is what actually applies the discount — retyping them here is how the
     * feedback ends up disagreeing with the bill. */
    if (!isSupabaseConfigured()) {
      const base = computeLocalCartTotalsPaise(cartItems, zone);
      setPromoFeedback(promoFeedbackFor({ code: cleaned, subtotalPaise: base.subtotalPaise }));
    } else {
      setPromoFeedback(promoFeedbackFor({ code: cleaned }));
    }
  };

  const handleRemovePromo = () => {
    setPromoInput('');
    setPromoCode(null);
    setPromoFeedback(null);
  };

  const handleSelectAddressPress = () => {
    // AUDIT H16 fix: AddressBook lives in the PARENT customer stack (this
    // screen is a tab) — the old tab-level route check always failed and fell
    // back to a hard-coded address id. Navigate via the parent stack.
    const parent = navigation.getParent() as { navigate: (name: never) => void } | undefined;
    if (parent?.navigate) {
      parent.navigate('AddressBook' as never);
      return;
    }
    setErrorMsg('Address book unavailable. Restart the app and try again.');
  };

  const handlePlaceOrder = async () => {
    if (cartItems.length === 0 || cartStoreId === null) return;
    setErrorMsg(null);

    // Guest browsing is allowed; ordering needs an account (orders, wallet and
    // refunds all key off auth.users). The cart is persisted locally, so the
    // guest returns to exactly this basket after signing in.
    if (userId === null) {
      setErrorMsg('Sign in to place your order. Your cart stays saved.');
      navigation.navigate('LoginOtp');
      return;
    }

    if (selectedAddressId === null) {
      setErrorMsg('Please select a delivery address before placing your order.');
      return;
    }

    if (outsideZone) {
      setErrorMsg(`${t.outsideServiceArea} — change the delivery address and try again.`);
      return;
    }

    if (!isSupabaseConfigured()) {
      if (!__DEV__) {
        // Production build without Supabase env: fail loudly instead of
        // showing a fake "order placed" celebration for an order that does not exist.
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
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/checkout-create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          store_id: cartStoreId,
          address_id: selectedAddressId,
          payment_method: effectivePaymentMethod,
          coupon_code: promoCode,
          use_wallet: applyWallet,
          items: cartItems.map((i) => ({
            product_id: i.productId,
            quantity: i.quantity,
          })),
        }),
      });

      const json = (await response.json()) as {
        order_id?: string;
        order_number?: string;
        error?: { message?: string };
        payment?: {
          provider: 'razorpay' | 'cod';
          razorpay_order_id: string | null;
          amount_paise: number;
          currency: string;
        };
      };

      if (!response.ok || json.order_id === undefined) {
        setErrorMsg(humanizeError(json.error?.message, t.errorGeneric));
        return;
      }

      // Web: open the Razorpay popup for online payments. Confirmation is
      // server-side (razorpay-webhook verifies the HMAC signature); the popup
      // result is UX signal only.
      if (
        json.payment?.provider === 'razorpay' &&
        json.payment.razorpay_order_id &&
        Platform.OS === 'web'
      ) {
        // WEB: popup flow (below). NATIVE (Android/iOS): in-app WebView checkout
        // screen — same server-side webhook confirmation, popup result is UX-only.
        try {
          const result = await openRazorpayCheckout({
            razorpayOrderId: json.payment.razorpay_order_id,
            amountPaise: json.payment.amount_paise,
            currency: json.payment.currency,
            orderNumber: json.order_number ?? '',
            themeColor: BRAND_COLORS.goldenYellow,
          });
          if (result.outcome === 'failed') {
            setErrorMsg(
              result.description
                ? `Payment failed: ${result.description}. Order saved — retry from Orders.`
                : t.errorGeneric,
            );
          } else if (result.outcome === 'dismissed') {
            setErrorMsg('Payment window closed. Order saved — retry payment from Orders.');
          }
        } catch {
          setErrorMsg('Could not open the payment window. Order saved — retry from Orders.');
        }
      }

      if (
        json.payment?.provider === 'razorpay' &&
        json.payment.razorpay_order_id &&
        Platform.OS !== 'web'
      ) {
        // Android/iOS: native WebView checkout screen performs the same
        // post-flow (clear basket, fresh idempotency key) on completion.
        navigation.navigate('RazorpayCheckout', {
          razorpayOrderId: json.payment.razorpay_order_id,
          amountPaise: json.payment.amount_paise,
          currency: json.payment.currency,
          orderNumber: json.order_number ?? '',
          orderId: json.order_id,
        });
        return;
      }

      setActiveOrderId(json.order_id);
      setCelebrate({ orderNumber: json.order_number ?? null, orderId: json.order_id });
      clearCart();
      setIdempotencyKey(generateUuidV4());
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  const activeTotals = serverTotals ?? localTotals;

  // W6 wallet: server-authoritative at checkout; here only a display estimate
  // (usable <= 10% of product payable; fees are never wallet-paid).
  const walletDiscountPaise = applyWallet
    ? Math.min(
        walletInfo?.usablePaise ?? 0,
        Math.max(0, activeTotals.subtotalPaise - activeTotals.discountPaise),
      )
    : 0;
  const payableTotalPaise = Math.max(0, activeTotals.grandTotalPaise - walletDiscountPaise);
  // True savings vs MRP (independent of promo discounts) — shown in bill summary.
  const mrpSavingsPaise = cartItems.reduce(
    (sum, i) => sum + Math.max(0, i.mrpPaise - i.unitPricePaise) * i.quantity,
    0,
  );
  const hasSelectedAddress = selectedAddressId !== null && selectedAddressLabel.trim().length > 0;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <View style={styles.headerTextCol}>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.cartTitle}</Text>
          {cartStoreName !== null ? (
            <Text style={[styles.storeSub, { color: surface.textMuted }]}>{cartStoreName}</Text>
          ) : null}
        </View>
        <Pressable
          onPress={() => navigation.navigate('HomeTab')}
          accessibilityRole="button"
          accessibilityLabel="Close basket and go home"
          style={[
            styles.cartCloseBtn,
            { backgroundColor: surface.surface2, borderColor: surface.border },
          ]}
        >
          <Ionicons name="close" size={20} color={surface.textPrimary} />
        </Pressable>
      </View>

      {cartItems.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyCartPremium
            onBrowse={() => navigation.navigate('HomeTab')}
            onExplore={() => navigation.navigate('CategoryDeepDive')}
            mode="light"
          />
        </View>
      ) : (
        <View style={styles.contentWrap}>
          {outsideZone ? (
            <View style={styles.emptyWrap}>
              <UnserviceableState
                mode="light"
                areaLabel={selectedAddressLabel ?? undefined}
                onAreaCheck={() => navigation.navigate('AddressBook')}
              />
            </View>
          ) : (
            <>
              <ScrollView
                contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomBarHeight }]}
                onScroll={onScrollChrome}
                scrollEventThrottle={16}
              >
                {errorMsg !== null ? (
                  <ErrorRetryBanner
                    message={errorMsg}
                    retryLabel={t.retryBtn}
                    onRetry={validateCartTotals}
                    mode="light"
                  />
                ) : null}

                {storeIssue !== null ? (
                  <View
                    style={[
                      styles.addressCard,
                      {
                        backgroundColor: '#FFF9E6',
                        borderColor: BRAND_COLORS.goldenYellow,
                      },
                    ]}
                  >
                    <View style={styles.addressIconCircle}>
                      <Ionicons
                        name="storefront-outline"
                        size={20}
                        color={BRAND_COLORS.charcoalBlack}
                      />
                    </View>
                    <View style={styles.addressTextWrap}>
                      <Text
                        style={[styles.addressLabelTitle, { color: surface.textPrimary }]}
                        numberOfLines={2}
                      >
                        {cartStoreName ?? 'This store'} {t.storeIssueTitle}
                      </Text>
                      <Text
                        style={[styles.addressSubText, { color: surface.textMuted }]}
                        numberOfLines={3}
                      >
                        {storeIssue.code === 'STORE_CLOSED'
                          ? t.storeIssueClosedNote
                          : t.storeIssueZoneNote}
                      </Text>
                    </View>
                    <View style={styles.storeIssueActions}>
                      <Pressable
                        onPress={() => {
                          setStoreIssue(null);
                          validateCartTotals();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={t.retryBtn}
                        style={styles.storeIssueBrowseBtn}
                      >
                        <Text style={styles.storeIssueBrowseText}>{t.retryBtn}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => navigation.navigate('HomeTab')}
                        accessibilityRole="button"
                        accessibilityLabel={t.storeIssueBrowse}
                        style={styles.storeIssueBrowseBtn}
                      >
                        <Text style={styles.storeIssueBrowseText}>{t.storeIssueBrowse}</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
                {/* OUT_OF_SERVICE_ZONE = address-level fixable: card ke neeche
              address selector UPALETHA hi rakhta hai — dusra address chuno. */}
                {storeIssue === null || storeIssue.code === 'OUT_OF_SERVICE_ZONE' ? (
                  <Pressable
                    onPress={handleSelectAddressPress}
                    accessibilityRole="button"
                    accessibilityLabel="Select or change delivery address"
                    style={[
                      styles.addressCard,
                      {
                        backgroundColor: surface.surface1,
                        borderColor: hasSelectedAddress
                          ? BRAND_COLORS.electricGreen
                          : BRAND_COLORS.goldenYellow,
                      },
                    ]}
                  >
                    <View style={styles.addressIconCircle}>
                      <Ionicons name="location" size={20} color={BRAND_COLORS.charcoalBlack} />
                    </View>
                    <View style={styles.addressTextWrap}>
                      <Text style={[styles.addressLabelTitle, { color: surface.textPrimary }]}>
                        {hasSelectedAddress ? t.deliveringTo : t.selectDeliveryAddress}
                      </Text>
                      <Text
                        style={[styles.addressSubText, { color: surface.textMuted }]}
                        numberOfLines={2}
                      >
                        {hasSelectedAddress
                          ? selectedAddressLabel
                          : 'Tap to choose your Makrana home or shop address'}
                      </Text>
                    </View>
                    <Text style={styles.changeLinkText}>
                      {hasSelectedAddress ? 'Change' : 'Select'}
                    </Text>
                  </Pressable>
                ) : null}

                {/* Cart Items */}
                <View
                  style={[
                    styles.sectionCard,
                    { backgroundColor: surface.surface1, borderColor: surface.border },
                  ]}
                >
                  {cartItems.map((item) => (
                    <View key={item.productId} style={styles.cartItemRow}>
                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={styles.itemThumb}
                          resizeMode="contain"
                          accessibilityLabel={item.name}
                        />
                      ) : (
                        <View style={styles.itemThumbFallback}>
                          <Text style={styles.itemThumbEmoji}>{pickProductArt(item.name)}</Text>
                        </View>
                      )}
                      <View style={styles.itemText}>
                        <Text
                          style={[styles.itemName, { color: surface.textPrimary }]}
                          numberOfLines={2}
                        >
                          {item.name}
                        </Text>
                        <PriceDriftLineMeta
                          drift={priceDrift}
                          productId={item.productId}
                          snapshotUnitPricePaise={item.unitPricePaise}
                          unitLabel={item.unitLabel}
                          formatPaise={formatPaise}
                          mutedColor={surface.textMuted}
                        />
                      </View>

                      <View style={styles.stepperBox}>
                        <Pressable
                          onPress={() => updateItemQuantity(item.productId, -1)}
                          accessibilityRole="button"
                          accessibilityLabel={translateTemplate('Decrease {x0}', language, {
                            x0: item.name,
                          })}
                          style={styles.stepperBtn}
                        >
                          <Ionicons name="remove" size={16} color={BRAND_COLORS.pureWhite} />
                        </Pressable>
                        <Text style={styles.stepperQty}>{item.quantity}</Text>
                        <Pressable
                          onPress={() => updateItemQuantity(item.productId, 1)}
                          accessibilityRole="button"
                          accessibilityLabel={translateTemplate('Increase {x0}', language, {
                            x0: item.name,
                          })}
                          style={styles.stepperBtn}
                        >
                          <Ionicons name="add" size={16} color={BRAND_COLORS.pureWhite} />
                        </Pressable>
                      </View>

                      <Text style={[styles.lineTotal, { color: surface.textPrimary }]}>
                        {formatPaise(item.unitPricePaise * item.quantity)}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* W33 Phase 1: Did you forget? — own file, see ForgotRail.tsx */}
                <ForgotRail items={forgotItems} onAdd={handleAddSuggested} />

                {/* Coupon / Promo Input — own file, see PromoCodeCard.tsx */}
                <PromoCodeCard
                  value={promoInput}
                  onChangeText={setPromoInput}
                  appliedCode={promoCode}
                  onApply={handleApplyPromo}
                  onRemove={handleRemovePromo}
                  feedback={promoFeedback}
                  discountApplied={activeTotals.discountPaise > 0}
                  surface={surface}
                />

                {/* Server-Validated Paise Summary */}
                {validating ? (
                  <LoadingSkeleton rows={2} mode="light" />
                ) : (
                  <View
                    style={[
                      styles.sectionCard,
                      { backgroundColor: surface.surface1, borderColor: surface.border },
                    ]}
                  >
                    <View style={styles.billHeaderRow}>
                      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
                        {t.billSummaryTitle}
                      </Text>
                      <View style={styles.verifiedPill}>
                        <Ionicons
                          name="shield-checkmark"
                          size={13}
                          color={BRAND_COLORS.electricGreen}
                        />
                        <Text style={styles.verifiedText}>{t.serverValidatedBadge}</Text>
                      </View>
                    </View>

                    {/*
                     * Replaces the old FreeDeliveryProgressBar, whose threshold
                     * was `subtotal + deliveryFee` — a goal that moved when the
                     * fee did, so "add ₹30 more" could never be reached exactly.
                     * The meter reads the fee table instead, and shows the
                     * unlocked state as a reward rather than disappearing.
                     */}
                    <FreeDeliveryMeter
                      subtotalPaise={Math.max(
                        0,
                        activeTotals.subtotalPaise - activeTotals.discountPaise,
                      )}
                      surface={surface}
                    />
                    <SavingsChip savedPaise={activeTotals.discountPaise} />
                    {mrpSavingsPaise > 0 ? (
                      <View style={styles.billLine}>
                        <Text style={[styles.billLabel, { color: BRAND_COLORS.electricGreen }]}>
                          Total MRP Savings
                        </Text>
                        <Text style={[styles.billValue, { color: BRAND_COLORS.electricGreen }]}>
                          {formatPaise(mrpSavingsPaise)}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.billLine}>
                      <Text style={[styles.billLabel, { color: surface.textSecondary }]}>
                        {t.subtotalLabel}
                      </Text>
                      <Text style={[styles.billValue, { color: surface.textPrimary }]}>
                        {formatPaise(activeTotals.subtotalPaise)}
                      </Text>
                    </View>

                    <View style={styles.billLine}>
                      <Text style={[styles.billLabel, { color: surface.textSecondary }]}>
                        {t.deliveryFeeLabel}
                      </Text>
                      <Text style={[styles.billValue, { color: surface.textPrimary }]}>
                        {activeTotals.deliveryFeePaise === 0
                          ? t.freeLabel
                          : formatPaise(activeTotals.deliveryFeePaise)}
                      </Text>
                    </View>

                    <View style={styles.billLine}>
                      <Text style={[styles.billLabel, { color: surface.textSecondary }]}>
                        {t.handlingFeeLabel}
                      </Text>
                      <Text style={[styles.billValue, { color: surface.textPrimary }]}>
                        {formatPaise(activeTotals.handlingFeePaise)}
                      </Text>
                    </View>

                    {activeTotals.discountPaise > 0 ? (
                      <View style={styles.billLine}>
                        <Text style={[styles.billLabel, { color: BRAND_COLORS.electricGreen }]}>
                          {t.discountLabel}
                        </Text>
                        <Text style={[styles.billValue, { color: BRAND_COLORS.electricGreen }]}>
                          -{formatPaise(activeTotals.discountPaise)}
                        </Text>
                      </View>
                    ) : null}

                    {(walletInfo?.balanceCoins ?? 0) > 0 ? (
                      <Pressable
                        onPress={() => setApplyWallet((v) => !v)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          marginTop: 8,
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          borderRadius: 12,
                          backgroundColor: applyWallet ? 'rgba(30,215,96,0.10)' : 'transparent',
                          borderWidth: 1,
                          borderColor: applyWallet ? BRAND_COLORS.electricGreen : surface.border,
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Apply wallet coins"
                      >
                        <Ionicons
                          name={applyWallet ? 'checkbox' : 'square-outline'}
                          size={18}
                          color={BRAND_COLORS.electricGreen}
                        />
                        <Text
                          style={{
                            flex: 1,
                            fontSize: TYPOGRAPHY.bodySm.fontSize,
                            fontWeight: '700',
                            color: surface.textPrimary,
                          }}
                        >
                          Z-Coins wallet · {walletInfo?.balanceCoins ?? 0} coins
                          {applyWallet && walletDiscountPaise > 0
                            ? ` (−${formatPaise(walletDiscountPaise)})`
                            : ` · save up to ${formatPaise(walletInfo?.usablePaise ?? 0)}`}
                        </Text>
                      </Pressable>
                    ) : null}

                    {walletDiscountPaise > 0 ? (
                      <View style={styles.billLine}>
                        <Text style={[styles.billLabel, { color: BRAND_COLORS.electricGreen }]}>
                          Wallet (Z-Coins)
                        </Text>
                        <Text style={[styles.billValue, { color: BRAND_COLORS.electricGreen }]}>
                          -{formatPaise(walletDiscountPaise)}
                        </Text>
                      </View>
                    ) : null}

                    <View style={[styles.totalDivider, { backgroundColor: surface.border }]} />

                    <View style={styles.billLine}>
                      <Text style={[styles.grandLabel, { color: surface.textPrimary }]}>
                        {t.grandTotalLabel}
                      </Text>
                      <Text style={[styles.grandValue, { color: surface.textPrimary }]}>
                        {formatPaise(payableTotalPaise)}
                      </Text>
                    </View>
                  </View>
                )}

                {/* Payment methods — own file, see PaymentSelector.tsx */}
                <PaymentSelector
                  selected={effectivePaymentMethod}
                  onSelect={setPaymentMethod}
                  payablePaise={activeTotals.subtotalPaise - activeTotals.discountPaise}
                  t={t}
                  codAvailability={codAvailability}
                  onAppealCod={appeal.open}
                  /* Launch policy: orders above the server's COD verification threshold
                   * get an extra confirmation. The threshold is read from
                   * `shield_config`, never hard-coded — retuning it is a config change,
                   * not an app release. */
                  codNeedsConfirmation={
                    codAvailability?.highValueThresholdPaise !== undefined &&
                    activeTotals.subtotalPaise - activeTotals.discountPaise >
                      codAvailability.highValueThresholdPaise
                  }
                />

                <Text style={[styles.idempotencyCaption, { color: surface.textMuted }]}>
                  Idempotency Ref: {idempotencyKey.slice(0, 13)}...
                </Text>
              </ScrollView>

              {/*
                Price movement, directly above the CTA the customer is about to
                press. Somewhere at the top of a long scroll would be missed; this
                is the one place the eye already is. The component owns the copy and
                the colour; this screen only says whether there is anything to say.
              */}
              <PriceDriftBanner drift={priceDrift} formatPaise={formatPaise} />

              {/* Sticky bottom place-order CTA — always visible total (thumb-friendly) */}
              <View
                style={[
                  styles.bottomBar,
                  { backgroundColor: surface.surface1, borderTopColor: surface.border },
                ]}
              >
                <View style={styles.bottomTotalWrap}>
                  <Text style={[styles.bottomTotalLabel, { color: surface.textMuted }]}>
                    {t.grandTotalLabel}
                  </Text>
                  <Text style={[styles.bottomTotalValue, { color: surface.textPrimary }]}>
                    {formatPaise(activeTotals.grandTotalPaise)}
                  </Text>
                </View>
                <View style={styles.bottomCtaWrap}>
                  <PrimaryButton
                    label={t.placeOrderBtn}
                    onPress={handlePlaceOrder}
                    loading={submitting}
                    variant="success"
                    mode="light"
                    icon="bag-check-outline"
                  />
                </View>
              </View>
            </>
          )}
        </View>
      )}
      <CodAppealModal
        visible={appeal.visible}
        t={t}
        message={appeal.message}
        feedback={appeal.feedback}
        sending={appeal.sending}
        onChangeMessage={appeal.changeMessage}
        onSubmit={appeal.submit}
        onClose={appeal.close}
      />

      {celebrate !== null ? (
        <OrderPlacedCelebration
          orderNumber={celebrate.orderNumber}
          onDone={() => {
            const orderId = celebrate.orderId;
            setCelebrate(null);
            navigation.navigate('TrackingTab', { orderId });
          }}
        />
      ) : null}
    </SafeAreaView>
  );
};
