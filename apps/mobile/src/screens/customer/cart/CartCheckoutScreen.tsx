import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

import { TabHeader } from '@/components/customer/TabHeader';
import { styles } from './styles';
import { BasketEmptyView } from './BasketEmptyView';
import { CartBillCard } from './CartBillCard';
import { CartHeader } from './CartHeader';
import { CartItemsCard } from './CartItemsCard';
import { computePriceDrift, type PriceDrift } from './priceDrift';
import { trackCheckoutStarted, trackOrderPlaced } from '@/core/analytics';
import { PromoCodeCard } from './PromoCodeCard';
import { PaymentSelector, type PaymentMethod, type CodAvailability } from './PaymentSelector';
import { PaymentMethodsPage } from './PaymentMethodsPage';
import { usePaymentSheetChoice } from './usePaymentSheetChoice';
import { codAvailabilityFor } from '@/features/checkout/codAvailability';
import { useShieldCodStatus } from '@/features/customer/hooks/useShieldCodStatus';
import { CodAppealModal } from './CodAppealModal';
import { useCodAppeal } from '@/features/customer/hooks/useCodAppeal';
import { ForgotRail, type ForgotSuggestion } from './ForgotRail';
import { applyLocalPromoTotals } from './cartPromo';
import {
  postCheckoutCartPreview,
  useAddressBookPress,
  useCartPromoActions,
} from './useCartPromoActions';
import {
  computeLocalCartTotalsPaise,
  formatPaise,
  useAppStore,
  type CartTotalsPaise,
} from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { UnserviceableState } from '@/components/EdgeStates';
import { ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { OrderPlacedCelebration } from '@/components/Celebration';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { ScreenShell } from '@/shared/ui';
import { FreeDeliveryMeter } from '@/features/cart/components/FreeDeliveryMeter';
import type { CustomerTabParamList } from '@/navigation/types';
import { FLAGS } from '@/core/flags/flagNames';
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags';
import { generateUuidV4 } from '@/shared/utils/idempotencyKey';
import { humanizeError } from '@/core/errors/userFacingErrors';
import type { CheckoutPriceChange } from '@/features/checkout/quote';
import { PriceChangeNotice } from './PriceChangeNotice';
import { placeOrderFlow } from './placeOrderFlow';
import { CheckoutFooter } from './CheckoutFooter';
import { groupCartByStore } from '@/features/cart';
import { AddressCard } from './AddressCard';
import { CheckoutAddressNudge } from './AddressDriftBar';
import { StorePausedCard } from './StorePausedCard';
import { DeliveryPromiseBanner, SplitPayNote } from './BasketPromise';
import { placeBasketFlow } from './placeBasketOrder';

export const CartCheckoutScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const language = useAppStore((s) => s.language);
  /** Bottom bar hides on forward scroll, returns on back-scroll. */
  const onScrollChrome = useAutoHideBar();
  const [sendSimilar, setSendSimilar] = useState(true);
  const listBottomPadding = SPACING.xl;
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const selectedAddressId = useAppStore((s) => s.selectedAddressId);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  const cartStoreId = useAppStore((s) => s.cartStoreId);
  const cartItems = useAppStore((s) => s.cartItems);
  const itemCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  );
  const promoCode = useAppStore((s) => s.promoCode);
  const removeCartStore = useAppStore((s) => s.removeCartStore);
  /*
   * The basket is one list; the shops inside it are a fulfilment detail. This is
   * the only place the screen looks at them, and it looks at them to *hide* them:
   * one card, one bill, one promise, one button.
   */
  const storeGroups = useMemo(() => groupCartByStore(cartItems), [cartItems]);
  const basketSpansShops = storeGroups.length > 1;
  const setPromoCode = useAppStore((s) => s.setPromoCode);
  const updateItemQuantity = useAppStore((s) => s.updateItemQuantity);
  const addToCart = useAppStore((s) => s.addToCart);
  const setActiveOrderId = useAppStore((s) => s.setActiveOrderId);
  const t = getTranslation(language);
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  /** Selected address sits outside the live delivery zone — no order can be placed. */
  const outsideZone = !zone.serviceable;

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('razorpay');
  /* The kill switch (`payments.cod`), read above the order-intent effect because
   * the method is part of the intent. See docs/FEATURE_FLAGS.md. */
  const flags = useFeatureFlags();
  const codSwitchedOff = !flags.isEnabled(FLAGS.codPayments);
  /* Derived, not written back into state: an effect that "corrected" the method
   * would re-render the screen to compute one expression. */
  /*
   * A basket from more than one shop is paid on delivery for now.
   *
   * Each shop's pack becomes its own order (the platform's `checkout_groups`),
   * and an online charge is per order — two Razorpay orders would be two charges.
   * Cash at the door is one handover, so that is what a split basket offers until
   * the group payment lands. The selector says so in one line; nothing is hidden.
   */
  const forcedCashForSplit = basketSpansShops && !codSwitchedOff;
  const effectivePaymentMethod: PaymentMethod = forcedCashForSplit
    ? 'cod'
    : codSwitchedOff && paymentMethod === 'cod'
      ? 'razorpay'
      : paymentMethod;
  const [promoInput, setPromoInput] = useState(promoCode ?? '');
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [launchCoupon, setLaunchCoupon] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // W30 founder: order-placed celebration (real success only, <=600ms burst)
  const [celebrate, setCelebrate] = useState<{
    orderNumber: string | null;
    orderId: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  /* A refused charge, not a failure — see PriceChangeNotice. */
  const [priceChange, setPriceChange] = useState<CheckoutPriceChange | null>(null);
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
  /*
   * Zaff Coins stay OFF until the customer turns them on, **every order**. This is a
   * deliberate refusal to remember the choice: redeeming coins is spending balance, and
   * a switch that stays on spends it again next time without being asked. Local state is
   * what makes that guarantee — never lift this into the persisted store.
   */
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
  /*
   * One stable key PER STORE, not per basket: the basket loop places one order
   * per shop, and the server binds a key to a single payload. Reusing the
   * basket key for the second shop 409'd ("already used with different
   * payload"); a fresh key per tap would lose retry-safety for that shop.
   */
  const idempotencyKeysByStoreRef = useRef<Map<string, string>>(new Map());
  const keyForStore = useCallback((storeId: string) => {
    const existing = idempotencyKeysByStoreRef.current.get(storeId);
    if (existing) return existing;
    const key = generateUuidV4();
    idempotencyKeysByStoreRef.current.set(storeId, key);
    return key;
  }, []);

  useEffect(() => {
    idempotencyKeysByStoreRef.current.clear();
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
    if (
      !isSupabaseConfigured() ||
      cartStoreId === null ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cartStoreId) ||
      cartItems.length === 0
    ) {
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
      /*
       * A suggestion comes from the basket's own shop when it has one; a mixed
       * basket has no "its shop", so the suggestion joins the first pack — the
       * same pack whose prices the rail was built from.
       */
      const host = storeGroups[0];
      if (!host) return;
      addToCart({
        productId: item.productId,
        storeId: host.storeId,
        storeName: host.storeName,
        name: item.name,
        unitLabel: item.unitLabel,
        unitPricePaise: item.unitPricePaise,
        mrpPaise: item.mrpPaise,
        imageUrl: item.imageUrl,
      });
      setForgotItems((prev) => prev.filter((p) => p.productId !== item.productId));
    },
    [addToCart, storeGroups],
  );

  const validateCartTotals = useCallback(async () => {
    // CR fix: capture the sequence FIRST — even the empty-cart and
    // unconfigured early-return paths must invalidate any in-flight preview.
    const seq = ++previewSeqRef.current;
    setStoreIssue(null);
    if (cartItems.length === 0 || cartStoreId === null) {
      /*
       * A basket that spans shops has no single server quote to fetch — the
       * quote is a shop's prices and its delivery fee. Until the routing engine
       * answers with one group total, the bill is the basket's own arithmetic,
       * marked "≈" like every other unconfirmed number, and the server still
       * prices each pack when the order is created.
       */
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
      if (!token) {
        if (seq === previewSeqRef.current) {
          setServerTotals(null);
          setErrorMsg(null);
          setLaunchCoupon(null);
          setWalletInfo(null);
        }
        return;
      }
      const { ok, json } = await postCheckoutCartPreview(token, {
        store_id: cartStoreId,
        address_id: selectedAddressId,
        coupon_code: promoCode,
        use_wallet: applyWallet,
        items: cartItems.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
      });

      if (seq !== previewSeqRef.current) return;
      if (!ok) {
        const errCode = json.error?.code ?? '';
        if (errCode === 'NOT_FOUND') {
          /*
           * The preview refuses the basket when any line is no longer sold by this store
           * (catalogue churn is normal: 462 SKUs, most of them unverified). That is not a
           * server fault and "Something went wrong" is the wrong sentence for it — the
           * customer's job is to remove a line, so say so, and say it as a fixable state.
           */
          setStoreIssue({
            code: 'NOT_FOUND',
            message: humanizeError(json.error?.message, t.errorGeneric),
          });
          setErrorMsg(null);
        } else if (['STORE_CLOSED', 'OUT_OF_SERVICE_ZONE'].includes(errCode)) {
          // Store-level blocker: friendly "store closed / outside zone" card instead
          // of a scary error banner. NOT_FOUND deliberately EXCLUDED — it also
          // fires for a missing address or a removed product (not store-level).
          setStoreIssue({ code: errCode, message: json.error?.message ?? t.errorGeneric });
          setErrorMsg(null);
        } else {
          /*
           * Keep the server's own code on screen. The banner used to show only the
           * generic sentence, so a real failure arrived as "Something went wrong" with
           * nothing to act on — no way to tell a missing configuration from a stale
           * cart from a deployed function that never shipped. The code is one word and
           * it is the difference between a mystery and a bug report.
           */
          const message = humanizeError(json.error?.message, t.errorGeneric);
          setErrorMsg(message);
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
      setLaunchCoupon(typeof json.launch_coupon === 'string' ? json.launch_coupon : null);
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
    applyWallet,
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

  /* Two reasons cash can be unavailable — the platform switch and this customer's
   * own cash behaviour. The precedence lives in `codAvailabilityFor`. */
  const codAvailability: CodAvailability | undefined = codAvailabilityFor(
    codSwitchedOff,
    shieldCod.status,
  );

  // AUDIT H3: monotonic sequence so a SLOW older cart-preview response can
  // never overwrite newer totals (display-only guard; server always re-prices).
  const previewSeqRef = useRef(0);

  const { handleApplyPromo, handleRemovePromo } = useCartPromoActions({
    promoInput,
    cartItems,
    zone,
    setPromoInput,
    setPromoCode,
    setPromoFeedback,
  });

  const handleSelectAddressPress = useAddressBookPress(navigation, setErrorMsg);
  /* The screen owns the callbacks; `placeOrderFlow` owns the order. */
  const placeOrderForGroup = async (
    group: (typeof storeGroups)[number],
    isLast: boolean,
  ): Promise<{ ok: boolean; orderId: string | null }> => {
    let failure: string | null = null;
    let placedOrderId: string | null = null;
    await placeOrderFlow({
      items: group.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      storeId: group.storeId,
      userId,
      addressId: selectedAddressId,
      outsideZone,
      promoCode,
      useWallet: applyWallet,
      razorpayPrefill: paySheet.pendingPrefillRef.current,
      paymentMethod: paySheet.pendingMethodRef.current ?? effectivePaymentMethod,
      idempotencyKey: keyForStore(group.storeId),
      supabaseConfigured: isSupabaseConfigured(),
      dev: __DEV__,
      setErrorMsg: (message) => {
        failure = message;
        setErrorMsg(message);
      },
      setSubmitting,
      setActiveOrderId: (orderId) => {
        placedOrderId = orderId;
        setActiveOrderId(orderId);
      },
      setCelebrate: (value) => {
        if (isLast) setCelebrate(value);
      },
      setPriceChange,
      setIdempotencyKey: (key) => {
        idempotencyKeysByStoreRef.current.set(group.storeId, key);
      },
      clearCart: () => removeCartStore(group.storeId),
      onRequireLogin: () => navigation.navigate('LoginOtp'),
      onNativeRazorpay: (handoff) => navigation.navigate('RazorpayCheckout', handoff),
      t,
    });
    if (failure === null && placedOrderId !== null) {
      trackOrderPlaced(group.items.reduce((sum, item) => sum + item.quantity, 0));
    }
    return { ok: failure === null, orderId: placedOrderId };
  };

  /* One tap, one basket — the split and its stopping rule live in placeBasketOrder.ts. */
  const handlePlaceOrder = async () => {
    await placeBasketFlow(storeGroups, (group, isLast) => placeOrderForGroup(group, isLast));
  };

  /* The slide opens the sheet; the sheet's choice becomes the payment method and starts
   * the same place-order flow the selector used to start. */
  const paySheet = usePaymentSheetChoice((method) => {
    setPaymentMethod(method);
    void handlePlaceOrder();
  });

  const activeTotals = serverTotals ?? localTotals;

  const checkoutTrackedRef = useRef(false);
  useEffect(() => {
    if (checkoutTrackedRef.current || itemCount === 0) return;
    checkoutTrackedRef.current = true;
    trackCheckoutStarted(itemCount, activeTotals.subtotalPaise);
  }, [itemCount, activeTotals.subtotalPaise]);

  // W6 wallet: server-authoritative at checkout; here only a display estimate
  // (usable <= 10% of product payable; fees are never wallet-paid).
  const walletDiscountPaise = applyWallet
    ? Math.min(
        walletInfo?.usablePaise ?? 0,
        Math.max(0, activeTotals.subtotalPaise - activeTotals.discountPaise),
      )
    : 0;
  /* Row 28: with a server quote the wallet is ALREADY inside grandTotalPaise
     (the preview now prices the same use_wallet flag the order carries), so
     subtracting the estimate again discounted twice. The local estimate only
     applies to the offline/local bill. */
  const payableTotalPaise =
    serverTotals !== null
      ? activeTotals.grandTotalPaise
      : Math.max(0, activeTotals.grandTotalPaise - walletDiscountPaise);
  // True savings vs MRP (independent of promo discounts) — shown in bill summary.
  const mrpSavingsPaise = cartItems.reduce(
    (sum, i) => sum + Math.max(0, i.mrpPaise - i.unitPricePaise) * i.quantity,
    0,
  );
  const hasSelectedAddress = selectedAddressId !== null && selectedAddressLabel.trim().length > 0;
  const isGuest = userId === null;

  return (
    <ScreenShell>
      {cartItems.length === 0 ? (
        <>
          <TabHeader title={t.cartTitle} />
          <BasketEmptyView
            onBrowse={() => navigation.navigate('HomeTab')}
            onExplore={() => navigation.navigate('CategoryDeepDive')}
            onOrders={() => navigation.navigate('TrackingTab', {})}
            onDiscover={() => navigation.navigate('ExploreTab')}
            onList={() => navigation.navigate('ShoppingList')}
          />
        </>
      ) : (
        <>
          <CartHeader
            title={t.cartTitle}
            etaChipLabel={translateTemplate(t.cartItemsEtaChip, language, { n: String(itemCount) })}
            backLabel={t.cartBackA11y}
            onBack={() =>
              navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HomeTab')
            }
          />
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
                  contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: listBottomPadding },
                  ]}
                  onScroll={onScrollChrome}
                  scrollEventThrottle={16}
                >
                  {/* One promise for the whole basket — fulfilment stays behind the screen. */}
                  <DeliveryPromiseBanner promise={t.cartDeliveryPromise} language={language} />

                  <FreeDeliveryMeter
                    subtotalPaise={Math.max(
                      0,
                      activeTotals.subtotalPaise - activeTotals.discountPaise,
                    )}
                    surface={surface}
                  />

                  {errorMsg !== null ? (
                    <ErrorRetryBanner
                      message={errorMsg}
                      retryLabel={t.retryBtn}
                      onRetry={validateCartTotals}
                      mode="light"
                    />
                  ) : null}

                  {priceChange !== null ? (
                    <PriceChangeNotice
                      change={priceChange}
                      title={t.checkoutPriceUpdatedTitle}
                      body={t.checkoutPriceUpdatedBody}
                      walletBody={t.checkoutPriceUpdatedWalletBody}
                    />
                  ) : null}

                  {storeIssue !== null ? (
                    <StorePausedCard
                      code={storeIssue.code}
                      title={t.cartPausedTitle}
                      closedNote={t.storeIssueClosedNote}
                      zoneNote={t.storeIssueZoneNote}
                      retryLabel={t.retryBtn}
                      browseLabel={t.storeIssueBrowse}
                      onRetry={() => {
                        setStoreIssue(null);
                        validateCartTotals();
                      }}
                      onBrowse={() => navigation.navigate('HomeTab')}
                      surface={surface}
                    />
                  ) : null}

                  <CartItemsCard
                    items={cartItems}
                    priceDrift={priceDrift}
                    onUpdateQty={updateItemQuantity}
                    sendSimilar={sendSimilar}
                    onToggleSendSimilar={setSendSimilar}
                    formatPaise={formatPaise}
                    t={t}
                    surface={surface}
                  />

                  <ForgotRail items={forgotItems} onAdd={handleAddSuggested} />

                  <PromoCodeCard
                    value={promoInput}
                    onChangeText={setPromoInput}
                    appliedCode={promoCode}
                    onApply={handleApplyPromo}
                    onRemove={handleRemovePromo}
                    feedback={promoFeedback}
                    discountApplied={activeTotals.discountPaise > 0}
                    launchCoupon={launchCoupon}
                    onFillPromo={setPromoInput}
                    surface={surface}
                  />

                  {storeIssue === null || storeIssue.code === 'OUT_OF_SERVICE_ZONE' ? (
                    <AddressCard
                      hasAddress={hasSelectedAddress}
                      label={selectedAddressLabel}
                      titleWithAddress={t.deliveringTo}
                      titleWithoutAddress={isGuest ? t.guestSignInTitle : t.selectDeliveryAddress}
                      hint={isGuest ? t.guestSignInSubtitle : t.cartPickAddressHint}
                      changeLabel={t.cartEditAddress}
                      selectLabel={isGuest ? t.guestSignInCta : t.cartAddressSelect}
                      a11yLabel={isGuest ? t.guestSignInTitle : t.cartAddressA11y}
                      onPress={
                        isGuest ? () => navigation.navigate('LoginOtp') : handleSelectAddressPress
                      }
                      surface={surface}
                    />
                  ) : null}
                  {!isGuest ? (
                    <CheckoutAddressNudge
                      addressId={selectedAddressId}
                      t={t}
                      onChange={handleSelectAddressPress}
                    />
                  ) : null}

                  {validating ? (
                    <LoadingSkeleton rows={2} mode="light" />
                  ) : (
                    <CartBillCard
                      t={t}
                      mrpSavingsPaise={mrpSavingsPaise}
                      subtotalPaise={activeTotals.subtotalPaise}
                      deliveryFeePaise={activeTotals.deliveryFeePaise}
                      handlingFeePaise={activeTotals.handlingFeePaise}
                      discountPaise={activeTotals.discountPaise}
                      walletDiscountPaise={walletDiscountPaise}
                      payableTotalPaise={payableTotalPaise}
                      formatPaise={formatPaise}
                      verified={serverTotals !== null && !errorMsg}
                    />
                  )}

                  {basketSpansShops ? (
                    <SplitPayNote note={t.cartSplitPayNote} color={surface.textMuted} />
                  ) : null}

                  <PaymentSelector
                    selected={effectivePaymentMethod}
                    onSelect={(method) => {
                      paySheet.pendingMethodRef.current = null;
                      setPaymentMethod(method);
                    }}
                    payablePaise={payableTotalPaise}
                    t={t}
                    codAvailability={codAvailability}
                    onAppealCod={appeal.open}
                    onMoreOptions={paySheet.openSheet}
                  />

                  <View style={styles.safeGuaranteeRow}>
                    <Ionicons name="shield-checkmark-outline" size={16} color={WARM.mintInk} />
                    <Text style={styles.safeGuaranteeText}>{t.cartSafeGuarantee}</Text>
                  </View>
                </ScrollView>

                <CheckoutFooter
                  amountLabel={formatPaise(payableTotalPaise)}
                  ctaLabel={
                    isGuest
                      ? t.guestSignInCta
                      : effectivePaymentMethod === 'cod'
                        ? t.payPlaceCodCta
                        : t.payProceedCta
                  }
                  subLabel={
                    isGuest
                      ? t.guestSignInTitle
                      : effectivePaymentMethod === 'cod'
                        ? t.codTitle
                        : t.razorpayTitle
                  }
                  waitingLabel={t.payProcessingCta}
                  mode={isGuest ? 'guest' : effectivePaymentMethod === 'cod' ? 'cod' : 'online'}
                  confirmedLabel={t.swipeToPayConfirmed}
                  onSubmit={
                    isGuest
                      ? () => navigation.navigate('LoginOtp')
                      : effectivePaymentMethod === 'cod'
                        ? handlePlaceOrder
                        : paySheet.openSheet
                  }
                  submitting={submitting}
                  paid={celebrate !== null}
                  blocked={validating || (!isGuest && !hasSelectedAddress)}
                  drift={priceDrift}
                  formatPaise={formatPaise}
                  bottomInset={0}
                  blockedReason={
                    validating
                      ? t.cartVerifyingPrices
                      : !isGuest && !hasSelectedAddress
                        ? t.cartNeedAddress
                        : null
                  }
                  surface={surface}
                />
              </>
            )}
          </View>
        </>
      )}

      <PaymentMethodsPage
        visible={paySheet.open}
        amountLabel={formatPaise(payableTotalPaise)}
        selectedMethod={effectivePaymentMethod}
        codEnabled={codAvailability?.available !== false}
        codBlockedReason={codAvailability?.reason ?? null}
        submitting={submitting}
        updatingTotal={validating}
        t={t}
        coins={
          (walletInfo?.balanceCoins ?? 0) > 0
            ? {
                availableLabel: formatPaise(walletInfo?.usablePaise ?? 0),
                applied: applyWallet,
                onToggle: setApplyWallet,
              }
            : undefined
        }
        onClose={paySheet.closeSheet}
        onChoose={paySheet.choose}
      />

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
            navigation.navigate('OrderTracking', { orderId });
          }}
        />
      ) : null}
    </ScreenShell>
  );
};
