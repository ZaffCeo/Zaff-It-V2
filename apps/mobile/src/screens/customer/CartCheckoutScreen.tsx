import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/RootNavigator';
import {
  BRAND_COLORS,
  pickProductArt,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import {
  computeLocalCartTotalsPaise,
  formatPaise,
  useAppStore,
  type CartTotalsPaise,
} from '@/store/useAppStore';
import { getTranslation } from '@/i18n/translations';
import {
  isSupabaseConfigured,
  supabase,
  SUPABASE_FUNCTIONS_URL,
} from '@/services/supabase';
import { openRazorpayCheckout } from '@/services/razorpayCheckout';
import { reportFunctionError, track } from '@/services/telemetry';
import { UnserviceableState } from '@/components/EdgeStates';
import {
  ErrorRetryBanner,
  LoadingSkeleton,
  PrimaryButton,
} from '@/components/StateViews';
import { EmptyCartPremium } from '@/components/EdgeStates';
import { OrderPlacedCelebration } from '@/components/Celebration';
import { useAutoHideBar } from '@/components/nav/useAutoHideBar';
import {
  FreeDeliveryProgressBar,
  SavingsChip,
} from '@/components/ui/PremiumKit';
import type { CustomerTabParamList } from '@/navigation/RootNavigator';

type PaymentMethod = 'razorpay' | 'cod';

/** W33 Phase 1: "Did you forget?" — same store ke live catalogue se ek
 * add-on suggestion. Sirf real rows, koi fabricated discount/rating nahi. */
interface ForgotSuggestion {
  productId: string;
  name: string;
  unitLabel: string;
  unitPricePaise: number;
  mrpPaise: number;
  imageUrl: string | null;
}

function generateUuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export const CartCheckoutScreen: React.FC = () => {
  const navigation =
    useNavigation<
      BottomTabNavigationProp<CustomerTabParamList> & NativeStackNavigationProp<CustomerStackParamList>
    >();
  const language = useAppStore((s) => s.language);
  /** Bottom bar hides on forward scroll, returns on back-scroll. */
  const onScrollChrome = useAutoHideBar();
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
  const [applyWallet, setApplyWallet] = useState(false);
  const [walletInfo, setWalletInfo] = useState<{ balanceCoins: number; usablePaise: number } | null>(
    null,
  );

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
  }, [cartSignature, paymentMethod, selectedAddressId, promoCode, applyWallet]);

  // Display-only fallback while the server preview is in flight or offline.
  // Deliberately NO promo math here: a hardcoded client discount is a total the
  // server never priced (expired / wrong store / wrong zone / already used).
  const localTotals = useMemo(
    () => computeLocalCartTotalsPaise(cartItems, zone),
    [cartItems, zone],
  );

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
            typeof row.image_url === 'string' && row.image_url.length > 0
              ? row.image_url
              : null,
        }))
        .filter(
          (row) =>
            row.availableToSell > 0 &&
            row.unitPricePaise > 0 &&
            !inCart.has(row.productId),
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
        promo_error?: string;
        error?: { message?: string; code?: string };
      };

      if (seq !== previewSeqRef.current) return;
      if (!response.ok) {
        reportFunctionError('cart-preview', response.status, json.error?.code ?? json.error?.message);
        const errCode = json.error?.code ?? '';
        if (['STORE_CLOSED', 'OUT_OF_SERVICE_ZONE'].includes(errCode)) {
          // Store-level blocker: friendly "store closed / outside zone" card instead
          // of a scary error banner. NOT_FOUND deliberately EXCLUDED — it also
          // fires for a missing address or a removed product (not store-level).
          setStoreIssue({ code: errCode, message: json.error?.message ?? t.errorGeneric });
          setErrorMsg(null);
        } else {
          setErrorMsg(json.error?.message ?? t.errorGeneric);
        }
        setServerTotals(localTotals);
        return;
      }

      if (seq !== previewSeqRef.current) return;
      setServerTotals({
        subtotalPaise: Math.trunc(json.subtotal_paise ?? localTotals.subtotalPaise),
        deliveryFeePaise: Math.trunc(
          json.delivery_fee_paise ?? localTotals.deliveryFeePaise,
        ),
        handlingFeePaise: Math.trunc(
          json.handling_fee_paise ?? localTotals.handlingFeePaise,
        ),
        discountPaise: Math.trunc(json.discount_paise ?? 0),
        grandTotalPaise: Math.trunc(
          json.grand_total_paise ?? localTotals.grandTotalPaise,
        ),
      });
      if (seq === previewSeqRef.current) {
        setWalletInfo({
          balanceCoins: Math.trunc(json.wallet?.balance_coins ?? 0),
          usablePaise: Math.trunc(json.wallet?.usable_paise ?? 0),
        });
      }
      // AUDIT H6: surface the server's promo verdict — no more stuck
      // "Validating…" when the code is rejected; clear the dead code.
      if (json.promo_error) {
        setPromoFeedback(`⚠️ ${json.promo_error}`);
        setPromoInput('');
        setPromoCode(null);
      } else if (promoCode && seq === previewSeqRef.current) {
        setPromoFeedback(`${promoCode} applied ✅`);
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
    if (!isSupabaseConfigured()) {
      // No server, no discount: showing one here would be a fabricated total.
      setPromoFeedback('Promo codes are priced online — connect and retry to apply this code.');
    } else {
      setPromoFeedback(`Validating ${cleaned}...`);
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
    const parent = navigation.getParent() as
      | { navigate: (name: never) => void }
      | undefined;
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
      setErrorMsg(
        `${t.outsideServiceArea} — change the delivery address and try again.`,
      );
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

    track('checkout_start', {
      store_id: cartStoreId,
      payment_method: paymentMethod,
      items_count: cartItems.length,
      use_wallet: applyWallet,
      has_coupon: promoCode !== null,
    });

    setSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const response = await fetch(
        `${SUPABASE_FUNCTIONS_URL}/checkout-create-order`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            store_id: cartStoreId,
            address_id: selectedAddressId,
            payment_method: paymentMethod,
            coupon_code: promoCode,
            use_wallet: applyWallet,
            items: cartItems.map((i) => ({
              product_id: i.productId,
              quantity: i.quantity,
            })),
          }),
        },
      );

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
        reportFunctionError(
          'checkout-create-order',
          response.status,
          json.error?.message,
        );
        setErrorMsg(json.error?.message ?? t.errorGeneric);
        return;
      }

      track('order_place', {
        order_id: json.order_id,
        payment_method: paymentMethod,
        payment_provider: json.payment?.provider ?? 'unknown',
        amount_paise: json.payment?.amount_paise ?? 0,
      });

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
          if (result.outcome !== 'success') {
            // The order exists but is UNPAID. Keep the basket and the same
            // Idempotency-Key so a retry replays this order instead of
            // creating a second one — and never show "order placed".
            setActiveOrderId(json.order_id);
            setErrorMsg(
              result.outcome === 'failed'
                ? result.description
                  ? `Payment failed: ${result.description}. Order ${json.order_number ?? ''} saved — retry payment from Orders.`
                  : `Payment failed. Order ${json.order_number ?? ''} saved — retry payment from Orders.`
                : `Payment window closed. Order ${json.order_number ?? ''} saved — retry payment from Orders.`,
            );
            return;
          }
        } catch {
          setActiveOrderId(json.order_id);
          setErrorMsg('Could not open the payment window. Order saved — retry from Orders.');
          return;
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
  const hasSelectedAddress =
    selectedAddressId !== null && selectedAddressLabel.trim().length > 0;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <View style={styles.headerTextCol}>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
            {t.cartTitle}
          </Text>
          {cartStoreName !== null ? (
            <Text style={[styles.storeSub, { color: surface.textMuted }]}>
              {cartStoreName}
            </Text>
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
          contentContainerStyle={styles.scrollContent}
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
                <Ionicons name="storefront-outline" size={20} color={BRAND_COLORS.charcoalBlack} />
              </View>
              <View style={styles.addressTextWrap}>
                <Text style={[styles.addressLabelTitle, { color: surface.textPrimary }]} numberOfLines={2}>
                  {cartStoreName ?? 'This store'} {t.storeIssueTitle}
                </Text>
                <Text style={[styles.addressSubText, { color: surface.textMuted }]} numberOfLines={3}>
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
              <Ionicons
                name="location"
                size={20}
                color={BRAND_COLORS.charcoalBlack}
              />
            </View>
            <View style={styles.addressTextWrap}>
              <Text style={[styles.addressLabelTitle, { color: surface.textPrimary }]}>
                {hasSelectedAddress ? 'Delivering to' : 'Select Delivery Address'}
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
                    <Text style={styles.itemThumbEmoji}>
                      {pickProductArt(item.name)}
                    </Text>
                  </View>
                )}
                <View style={styles.itemText}>
                  <Text
                    style={[styles.itemName, { color: surface.textPrimary }]}
                    numberOfLines={2}
                  >
                    {item.name}
                  </Text>
                  <Text style={[styles.itemMeta, { color: surface.textMuted }]}>
                    {item.unitLabel} • {formatPaise(item.unitPricePaise)}
                  </Text>
                </View>

                <View style={styles.stepperBox}>
                  <Pressable
                    onPress={() => updateItemQuantity(item.productId, -1)}
                    accessibilityRole="button"
                    accessibilityLabel={`Decrease ${item.name}`}
                    style={styles.stepperBtn}
                  >
                    <Ionicons name="remove" size={16} color={BRAND_COLORS.pureWhite} />
                  </Pressable>
                  <Text style={styles.stepperQty}>{item.quantity}</Text>
                  <Pressable
                    onPress={() => updateItemQuantity(item.productId, 1)}
                    accessibilityRole="button"
                    accessibilityLabel={`Increase ${item.name}`}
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

          {/* W33 Phase 1: Did you forget? — same store ke live catalogue se */}
          {forgotItems.length > 0 ? (
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>Did you forget? 🛒</Text>
              <Text style={[styles.forgotSub, { color: surface.textMuted }]}>
                From this store — add to cart in one tap
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.forgotScroll}
              >
                {forgotItems.map((item) => (
                  <View
                    key={item.productId}
                    style={[
                      styles.forgotCard,
                      { backgroundColor: surface.surface2, borderColor: surface.border },
                    ]}
                  >
                    {item.imageUrl ? (
                      <Image
                        source={{ uri: item.imageUrl }}
                        style={styles.forgotThumb}
                        resizeMode="contain"
                        accessibilityLabel={item.name}
                      />
                    ) : (
                      <Text style={styles.forgotThumbEmoji}>
                        {pickProductArt(item.name)}
                      </Text>
                    )}
                    <Text
                      style={[styles.forgotName, { color: surface.textPrimary }]}
                      numberOfLines={2}
                    >
                      {item.name}
                    </Text>
                    <Text style={[styles.forgotMeta, { color: surface.textMuted }]}>
                      {item.unitLabel}
                    </Text>
                    <View style={styles.forgotBottomRow}>
                      <Text style={[styles.forgotPrice, { color: surface.textPrimary }]}>
                        {formatPaise(item.unitPricePaise)}
                      </Text>
                      <Pressable
                        onPress={() => handleAddSuggested(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${item.name}`}
                        style={styles.forgotAddBtn}
                        hitSlop={TOUCH_TARGETS.hitSlopDefault}
                      >
                        <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* Coupon / Promo Input */}
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              Promo & Coupon Code
            </Text>
            <View style={styles.promoRow}>
              <TextInput
                value={promoInput}
                onChangeText={setPromoInput}
                placeholder="Try ZAFFMAKRANA"
                placeholderTextColor={surface.textMuted}
                autoCapitalize="characters"
                style={[
                  styles.promoInput,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              {promoCode !== null ? (
                <Pressable
                  onPress={handleRemovePromo}
                  accessibilityRole="button"
                  accessibilityLabel="Remove promo code"
                  style={[
                    styles.promoBtn,
                    { backgroundColor: STATUS_COLORS.errorBgLight },
                  ]}
                >
                  <Text
                    style={[
                      styles.promoBtnText,
                      { color: STATUS_COLORS.errorTextLight },
                    ]}
                  >
                    Remove
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={handleApplyPromo}
                  accessibilityRole="button"
                  accessibilityLabel="Apply promo code"
                  style={[
                    styles.promoBtn,
                    { backgroundColor: BRAND_COLORS.goldenYellow },
                  ]}
                >
                  <Text
                    style={[
                      styles.promoBtnText,
                      { color: BRAND_COLORS.charcoalBlack },
                    ]}
                  >
                    Apply
                  </Text>
                </Pressable>
              )}
            </View>
            {promoFeedback !== null ? (
              <Text
                style={[
                  styles.promoFeedback,
                  {
                    color:
                      activeTotals.discountPaise > 0
                        ? BRAND_COLORS.electricGreen
                        : surface.textMuted,
                  },
                ]}
              >
                {promoFeedback}
              </Text>
            ) : null}
          </View>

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

              {activeTotals.deliveryFeePaise > 0 ? (
                <FreeDeliveryProgressBar
                  currentPaise={activeTotals.subtotalPaise - activeTotals.discountPaise}
                  thresholdPaise={
                    activeTotals.subtotalPaise + activeTotals.deliveryFeePaise
                  }
                />
              ) : null}
              <SavingsChip savedPaise={activeTotals.discountPaise} />
              {mrpSavingsPaise > 0 ? (
                <View style={styles.billLine}>
                  <Text
                    style={[
                      styles.billLabel,
                      { color: BRAND_COLORS.electricGreen },
                    ]}
                  >
                    Total MRP Savings
                  </Text>
                  <Text
                    style={[
                      styles.billValue,
                      { color: BRAND_COLORS.electricGreen },
                    ]}
                  >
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
                    borderRadius: 10,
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

          {/* Payment Method Selector */}
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              {t.paymentMethodTitle}
            </Text>

            {(
              [
                {
                  id: 'razorpay' as PaymentMethod,
                  title: t.razorpayTitle,
                  subtitle: t.razorpaySubtitle,
                  icon: 'card-outline' as const,
                  badge:
                    activeTotals.subtotalPaise - activeTotals.discountPaise <=
                    100000
                      ? 'UPI Lite · PIN-free ≤ ₹1,000'
                      : 'UPI · Fastest checkout',
                },
                {
                  id: 'cod' as PaymentMethod,
                  title: t.codTitle,
                  subtitle: t.codSubtitle,
                  icon: 'cash-outline' as const,
                  badge: null,
                },
              ] as const
            ).map((option) => {
              const selected = paymentMethod === option.id;
              return (
                <Pressable
                  key={option.id}
                  onPress={() => setPaymentMethod(option.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={[
                    styles.paymentOption,
                    {
                      backgroundColor: selected
                        ? BRAND_COLORS.goldenYellowGlow
                        : surface.surface2,
                      borderColor: selected
                        ? BRAND_COLORS.goldenYellow
                        : surface.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={22}
                    color={surface.textPrimary}
                  />
                  <View style={styles.paymentTextWrap}>
                    <Text style={[styles.paymentTitle, { color: surface.textPrimary }]}>
                      {option.title}
                    </Text>
                    <Text style={[styles.paymentSub, { color: surface.textMuted }]}>
                      {option.subtitle}
                    </Text>
                    {option.badge ? (
                      <View style={styles.upiBadge}>
                        <Text style={styles.upiBadgeText}>{option.badge}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={
                      selected
                        ? BRAND_COLORS.electricGreen
                        : surface.textMuted
                    }
                  />
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.idempotencyCaption, { color: surface.textMuted }]}>
            Idempotency Ref: {idempotencyKey.slice(0, 13)}...
          </Text>
        </ScrollView>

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

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  headerTextCol: {
    flex: 1,
  },
  cartCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  storeSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  addressCard: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  addressIconCircle: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addressTextWrap: {
    flex: 1,
  },
  addressLabelTitle: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  addressSubText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  storeIssueBrowseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  storeIssueActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storeIssueBrowseText: {
    color: BRAND_COLORS.charcoalBlack,
    fontWeight: '800',
    fontSize: 12,
  },
  changeLinkText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
    color: BRAND_COLORS.electricGreen,
  },
  sectionCard: {
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: SPACING.md,
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  promoRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  promoInput: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  promoBtn: {
    minWidth: 88,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoBtnText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  promoFeedback: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
  },
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  itemText: {
    flex: 1,
  },
  itemName: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  itemMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.electricGreen,
    borderRadius: RADII.sm,
    minHeight: TOUCH_TARGETS.minSize,
  },
  stepperBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    minWidth: 18,
    textAlign: 'center',
  },
  lineTotal: {
    minWidth: 56,
    textAlign: 'right',
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  billHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.electricGreenSurface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  verifiedText: {
    color: BRAND_COLORS.electricGreen,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
  billLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  billLabel: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  billValue: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  totalDivider: {
    height: 1,
  },
  contentWrap: {
    flex: 1,
  },
  itemThumb: {
    width: 56,
    height: 56,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  itemThumbFallback: {
    width: 56,
    height: 56,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemThumbEmoji: {
    fontSize: 30,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
  },
  bottomTotalWrap: {
    flexShrink: 1,
  },
  bottomTotalLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
  },
  bottomTotalValue: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    letterSpacing: TYPOGRAPHY.headlineMd.letterSpacing,
  },
  bottomCtaWrap: {
    flex: 1,
    maxWidth: 220,
  },
  grandLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  grandValue: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
  },
  paymentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    gap: SPACING.md,
  },
  paymentTextWrap: {
    flex: 1,
  },
  paymentTitle: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  upiBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: 'rgba(255,199,3,0.12)',
    borderColor: 'rgba(255,199,3,0.4)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  upiBadgeText: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  paymentSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
  idempotencyCaption: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    textAlign: 'center',
  },
  forgotSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
  forgotScroll: {
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    paddingRight: SPACING.sm,
  },
  forgotCard: {
    width: 116,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: 2,
  },
  forgotThumb: {
    width: '100%',
    height: 52,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  forgotThumbEmoji: {
    fontSize: 30,
    textAlign: 'center',
    height: 52,
  },
  forgotName: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    minHeight: 32,
  },
  forgotMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
  },
  forgotBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  forgotPrice: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  forgotAddBtn: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
});
