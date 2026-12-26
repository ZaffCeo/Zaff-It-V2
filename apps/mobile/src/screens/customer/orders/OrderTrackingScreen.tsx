import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Text } from '@/components/LocalizedText';
import { EmptyState, ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { isSupabaseConfigured, SUPABASE_FUNCTIONS_URL, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { humanizeError } from '@/core/errors/userFacingErrors';
import { useSupportTicket } from '@/features/customer/hooks/useSupportTicket';
import { OrderMiniMapCard } from '@/features/map/OrderMiniMapCard';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';
import { formatPaise, useAppStore, type OrderStatus } from '@/store/useAppStore';
import { TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

import type { BillCustomer, InvoiceOrder } from './invoiceBill';
import {
  TrackingHeader,
  TrackingHeroCard,
  TrackingReassuranceStrip,
  TrackingReceiptCard,
  TrackingRiderCard,
} from './OrderTrackingSections';
import { styles } from './orderTrackingStyles';
import { SupportTicketModal } from './SupportTicketModal';

interface OrderItemLine {
  product_name_snapshot: string;
  unit_label_snapshot: string;
  qty: number;
  unit_price_paise: number;
  line_total_paise: number;
}

interface TrackedOrder {
  id: string;
  order_number: string;
  status: OrderStatus;
  store_name: string;
  store_address: string | null;
  payment_method: 'razorpay' | 'cod';
  subtotal_paise: number;
  delivery_fee_paise: number;
  handling_fee_paise: number;
  discount_paise: number;
  tax_paise: number;
  total_paise: number;
  eta_min_minutes: number;
  eta_max_minutes: number;
  distance_km: number | null;
  delivery_otp: string | null;
  rider_name: string | null;
  rider_rating: string | null;
  rider_phone: string | null;
  delivery_address: string;
  item_count: number;
  created_at: string;
  delivered_at: string | null;
  items: ReadonlyArray<OrderItemLine>;
}

const RiderTrackCard = React.lazy(() =>
  import('@/features/tracking/RiderTrackCard').then((m) => ({ default: m.RiderTrackCard })),
);

const InvoiceModal = React.lazy(() =>
  import('./InvoiceModal').then((m) => ({ default: m.InvoiceModal })),
);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapLiveOrderStatus(raw: string): OrderStatus {
  switch (raw) {
    case 'created':
    case 'payment_pending':
    case 'placed':
      return 'pending';
    case 'accepted':
      return 'accepted';
    case 'preparing':
    case 'ready_for_pickup':
      return 'packing';
    case 'rider_assigned':
    case 'picked_up':
    case 'out_for_delivery':
    case 'dispatched':
      return 'dispatched';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
    case 'refund_pending':
    case 'refunded':
      return 'cancelled';
    default:
      return 'pending';
  }
}

function stageIndexForOrder(order: TrackedOrder): number {
  if (order.status === 'delivered') return 4;
  if (order.status === 'dispatched') {
    const isNear =
      (order.distance_km !== null && order.distance_km <= 0.35) || order.eta_min_minutes <= 3;
    return isNear ? 3 : 2;
  }
  if (order.status === 'packing') return 1;
  return 0;
}

function formatDeliveryAddress(
  raw: unknown,
  fallbackSelected: string,
  storeAddress: string | null,
): string {
  if (raw && typeof raw === 'object') {
    const addr = raw as { label?: string | null; line1?: string | null; city?: string | null };
    const street = [addr.line1, addr.city]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .join(', ');
    if (street.length > 0) {
      return addr.label ? `${addr.label} • ${street}` : street;
    }
  }
  if (fallbackSelected.trim().length > 0) return fallbackSelected;
  if (storeAddress && storeAddress.trim().length > 0) return storeAddress;
  return 'Home • Near Marble Mandi Road, Makrana';
}

function toInvoiceOrder(order: TrackedOrder): InvoiceOrder {
  return {
    order_number: order.order_number,
    store_name: order.store_name,
    store_address: order.store_address,
    payment_method: order.payment_method,
    subtotal_paise: order.subtotal_paise,
    delivery_fee_paise: order.delivery_fee_paise,
    handling_fee_paise: order.handling_fee_paise,
    discount_paise: order.discount_paise,
    tax_paise: order.tax_paise,
    total_paise: order.total_paise,
    created_at: order.created_at,
    delivered_at: order.delivered_at,
    items: order.items,
  };
}

export const OrderTrackingScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const language = useAppStore((s) => s.language);
  const activeOrderId = useAppStore((s) => s.activeOrderId);
  const setActiveOrderId = useAppStore((s) => s.setActiveOrderId);
  const userId = useAppStore((s) => s.userId);
  const userPhone = useAppStore((s) => s.phone);
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);
  const t = getTranslation(language);

  const route = useRoute();
  const routeOrderId = (route.params as { orderId?: string } | undefined)?.orderId;
  const effectiveOrderId = routeOrderId ?? activeOrderId;

  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [supportNotice, setSupportNotice] = useState<string | null>(null);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [billCustomer, setBillCustomer] = useState<BillCustomer>(() => ({
    name: null,
    phone: userPhone,
  }));

  const [escalation, setEscalation] = useState<{
    required: boolean;
    choice: string | null;
    level: number;
  } | null>(null);
  const [escalationBusy, setEscalationBusy] = useState(false);
  const [escalationNotice, setEscalationNotice] = useState<string | null>(null);

  const supportTicket = useSupportTicket({
    userId,
    setScreenError: setSupportError,
    onNotice: setSupportNotice,
  });

  useEffect(() => {
    if (routeOrderId && activeOrderId !== routeOrderId) {
      setActiveOrderId(routeOrderId);
    }
  }, [routeOrderId, activeOrderId, setActiveOrderId]);

  const fetchOrder = useCallback(async () => {
    if (effectiveOrderId === null) {
      setOrder(null);
      return;
    }

    if (
      !isSupabaseConfigured() ||
      effectiveOrderId.startsWith('demo-') ||
      effectiveOrderId.startsWith('ord_local_')
    ) {
      setErrorMsg(null);
      setOrder({
        id: effectiveOrderId,
        order_number: 'ZF-4092',
        status: 'dispatched',
        store_name: 'Shree Kirana Store',
        store_address: 'Marble Mandi Road, Makrana 341505',
        payment_method: 'razorpay',
        subtotal_paise: 34800,
        delivery_fee_paise: 0,
        handling_fee_paise: 900,
        discount_paise: 0,
        tax_paise: 0,
        total_paise: 35700,
        eta_min_minutes: 14,
        eta_max_minutes: 14,
        distance_km: 1.2,
        delivery_otp: '4821',
        rider_name: 'Ramesh S.',
        rider_rating: '4.9',
        rider_phone: null,
        delivery_address: selectedAddressLabel || 'Home • Near Marble Mandi Road, Makrana',
        item_count: 3,
        created_at: new Date().toISOString(),
        delivered_at: null,
        items: [
          {
            product_name_snapshot: 'Fresh Chakki Atta',
            unit_label_snapshot: '5 kg',
            qty: 1,
            unit_price_paise: 21500,
            line_total_paise: 21500,
          },
          {
            product_name_snapshot: 'Full Cream Milk',
            unit_label_snapshot: '500 ml',
            qty: 1,
            unit_price_paise: 3300,
            line_total_paise: 3300,
          },
          {
            product_name_snapshot: 'Fresh Tomatoes',
            unit_label_snapshot: '1 kg',
            qty: 1,
            unit_price_paise: 10000,
            line_total_paise: 10000,
          },
        ],
      });
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('orders')
          .select(
            `id, order_number, status, payment_method, subtotal_paise, delivery_fee_paise,
             handling_fee_paise, discount_paise, tax_paise, total_paise, created_at,
             delivered_at, delivery_address,
             stores:store_id ( name, address_line1, city, pincode ),
             order_items ( product_name_snapshot, unit_label_snapshot, qty, unit_price_paise, line_total_paise )`,
          )
          .eq('id', effectiveOrderId)
          .single(),
      ).catch(() => ({ data: null, error: new Error('timeout') }));

      if (error) {
        setErrorMsg(humanizeError(error, t.errorGeneric));
        return;
      }

      let deliveryOtp: string | null = null;
      try {
        const { data: otpData, error: otpError } = await withTimeout(
          supabase.rpc('get_my_delivery_otp', { p_order_id: effectiveOrderId }),
        ).catch(() => ({ data: null, error: new Error('timeout') }));
        if (!otpError && typeof otpData === 'string') {
          deliveryOtp = otpData;
        }
      } catch {
        // OTP display is best-effort; tracking still works without it
      }

      let riderName: string | null = null;
      try {
        const { data: trackRpc } = await withTimeout(
          supabase.rpc('get_order_rider_track', { p_order_id: effectiveOrderId }),
        ).catch(() => ({ data: null }));
        if (trackRpc && typeof trackRpc === 'object') {
          const rObj = (trackRpc as { rider?: { name?: string | null } | null }).rider;
          if (typeof rObj?.name === 'string' && rObj.name.trim().length > 0) {
            riderName = rObj.name.trim();
          }
        }
      } catch {
        // Live rider card polls telemetry independently
      }

      if (userId && UUID_RE.test(userId)) {
        try {
          const { data: prof } = await withTimeout(
            supabase.from('profiles').select('full_name, phone').eq('id', userId).maybeSingle(),
          ).catch(() => ({ data: null }));
          if (prof) {
            const p = prof as { full_name?: string | null; phone?: string | null };
            setBillCustomer((prev) => ({
              name: p.full_name ?? prev.name,
              phone: p.phone ?? prev.phone ?? userPhone,
            }));
          }
        } catch {
          // Bill customer falls back to session phone
        }
      }

      if (data) {
        const storeObj = data.stores as unknown as {
          name?: string | null;
          address_line1?: string | null;
          city?: string | null;
          pincode?: string | null;
        } | null;
        const storeAddr = [storeObj?.address_line1, storeObj?.city, storeObj?.pincode]
          .filter((x): x is string => typeof x === 'string' && x.length > 0)
          .join(', ');
        const itemsRaw = Array.isArray(data.order_items)
          ? (data.order_items as OrderItemLine[])
          : [];
        const itemCount = itemsRaw.reduce(
          (sum, item) => sum + Math.max(1, Number(item.qty || 1)),
          0,
        );

        setOrder({
          id: String(data.id),
          order_number: String(data.order_number ?? effectiveOrderId),
          status: mapLiveOrderStatus(String(data.status ?? 'pending')),
          store_name: storeObj?.name ?? t.pdVerifiedStore,
          store_address: storeAddr.length > 0 ? storeAddr : null,
          payment_method: data.payment_method === 'cod' ? 'cod' : 'razorpay',
          subtotal_paise: Math.trunc(Number(data.subtotal_paise ?? 0)),
          delivery_fee_paise: Math.trunc(Number(data.delivery_fee_paise ?? 0)),
          handling_fee_paise: Math.trunc(Number(data.handling_fee_paise ?? 0)),
          discount_paise: Math.trunc(Number(data.discount_paise ?? 0)),
          tax_paise: Math.trunc(Number(data.tax_paise ?? 0)),
          total_paise: Math.trunc(Number(data.total_paise ?? 0)),
          eta_min_minutes: 25,
          eta_max_minutes: 30,
          distance_km: null,
          delivery_otp: deliveryOtp,
          rider_name: riderName,
          rider_rating: null,
          rider_phone: null,
          delivery_address: formatDeliveryAddress(
            data.delivery_address,
            selectedAddressLabel,
            storeAddr.length > 0 ? storeAddr : null,
          ),
          item_count: Math.max(1, itemCount),
          created_at: String(data.created_at ?? new Date().toISOString()),
          delivered_at: data.delivered_at ? String(data.delivered_at) : null,
          items: itemsRaw,
        });
      }

      try {
        const { data: task } = await withTimeout(
          supabase
            .from('delivery_tasks')
            .select('escalation_level, customer_choice_required, customer_choice, status')
            .eq('order_id', effectiveOrderId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ).catch(() => ({ data: null }));
        setEscalation(
          task && task.status === 'unassigned'
            ? {
                required: task.customer_choice_required === true,
                choice: (task.customer_choice as string | null) ?? null,
                level: Math.trunc(Number(task.escalation_level ?? 0)),
              }
            : null,
        );
      } catch {
        setEscalation(null);
      }
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [
    effectiveOrderId,
    selectedAddressLabel,
    t.errorGeneric,
    t.pdVerifiedStore,
    userId,
    userPhone,
  ]);

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  useEffect(() => {
    if (effectiveOrderId === null || !isSupabaseConfigured() || !UUID_RE.test(effectiveOrderId)) {
      return;
    }
    const id = setInterval(() => {
      fetchOrder();
    }, 30000);
    return () => clearInterval(id);
  }, [effectiveOrderId, fetchOrder]);

  useEffect(() => {
    if (effectiveOrderId === null || !isSupabaseConfigured() || !UUID_RE.test(effectiveOrderId)) {
      return;
    }
    const channel = supabase
      .channel(`order-tracking-${effectiveOrderId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${effectiveOrderId}`,
        },
        (payload) => {
          const updated = payload.new as Partial<TrackedOrder>;
          setOrder((prev) =>
            prev
              ? {
                  ...prev,
                  status: updated.status ? mapLiveOrderStatus(String(updated.status)) : prev.status,
                  eta_min_minutes: updated.eta_min_minutes ?? prev.eta_min_minutes,
                  eta_max_minutes: updated.eta_max_minutes ?? prev.eta_max_minutes,
                }
              : prev,
          );
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [effectiveOrderId]);

  const handleEscalationChoice = useCallback(
    async (choice: 'wait' | 'sameday') => {
      if (effectiveOrderId === null || escalationBusy) return;
      setEscalationBusy(true);
      setEscalationNotice(null);
      try {
        const { data, error } = await supabase.rpc('resolve_delivery_escalation', {
          p_order_id: effectiveOrderId,
          p_choice: choice,
        });
        if (error) {
          setEscalationNotice(humanizeError(error, t.errorGeneric));
        } else {
          const note = (data as { note?: string } | null)?.note ?? null;
          setEscalationNotice(
            note ?? (choice === 'wait' ? t.trackWait10A11y : t.trackRequestSameDayA11y),
          );
        }
      } catch {
        setEscalationNotice(t.errorGeneric);
      } finally {
        setEscalationBusy(false);
        fetchOrder();
      }
    },
    [
      effectiveOrderId,
      escalationBusy,
      fetchOrder,
      t.errorGeneric,
      t.trackRequestSameDayA11y,
      t.trackWait10A11y,
    ],
  );

  const handleEscalationFreeCancel = useCallback(() => {
    if (effectiveOrderId === null || order === null || escalationBusy) return;
    Alert.alert(
      translateTemplate('Free cancel', language, {}),
      translateTemplate(
        'No rider was assigned. The order will be cancelled and the full amount refunded to your wallet.',
        language,
        {},
      ),
      [
        { text: t.cancelBtn, style: 'cancel' },
        {
          text: t.trackFreeCancel,
          style: 'destructive',
          onPress: async () => {
            setEscalationBusy(true);
            setEscalationNotice(null);
            try {
              const { data: sessionData } = await supabase.auth.getSession();
              const token = sessionData.session?.access_token ?? '';
              const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/order-lifecycle`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  order_id: effectiveOrderId,
                  action: 'cancel',
                  reason: 'escalation_no_rider_free_cancel',
                }),
              });
              const json = (await res.json()) as { error?: { message?: string } };
              if (!res.ok) {
                setEscalationNotice(humanizeError(json.error?.message ?? null, t.errorGeneric));
              } else {
                setEscalationNotice(t.statusCancelled);
              }
            } catch {
              setEscalationNotice(t.errorGeneric);
            } finally {
              setEscalationBusy(false);
              fetchOrder();
            }
          },
        },
      ],
    );
  }, [
    effectiveOrderId,
    order,
    escalationBusy,
    fetchOrder,
    t.cancelBtn,
    t.errorGeneric,
    t.statusCancelled,
    t.trackFreeCancel,
    language,
  ]);

  const handleCallRider = useCallback(() => {
    if (order?.rider_phone) {
      Linking.openURL(`tel:${order.rider_phone}`).catch(() => {
        Alert.alert(order.rider_name ?? t.otDefaultRider, t.otCallUnavailableMsg);
      });
      return;
    }
    Alert.alert(order?.rider_name ?? t.otDefaultRider, t.otCallUnavailableMsg);
  }, [order, t.otCallUnavailableMsg, t.otDefaultRider]);

  const handleBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('HomeTab');
    }
  }, [navigation]);

  const headerTitle = order ? `${t.orderNumberLabel} #${order.order_number}` : t.trackingTitle;
  const stageLabels: readonly [string, string, string, string, string] = [
    t.otStepPlaced,
    t.otStepPacked,
    t.otStepOnTheWay,
    t.otStepNearYou,
    t.otStepDelivered,
  ];

  const heroBadge =
    order?.status === 'cancelled'
      ? t.statusCancelled
      : order?.status === 'delivered'
        ? t.statusDelivered
        : t.otLiveTrackingBadge;

  const heroHeadline = !order
    ? t.trackingTitle
    : order.status === 'cancelled'
      ? t.statusCancelled
      : order.status === 'delivered'
        ? t.statusDelivered
        : order.eta_min_minutes <= 2
          ? t.otArrivingSoon
          : translateTemplate(t.otArrivingIn, language, { min: String(order.eta_min_minutes) });

  const heroSubtitle = !order
    ? ''
    : order.status === 'dispatched'
      ? translateTemplate(t.otOnWayFrom, language, { store: order.store_name })
      : order.status === 'delivered' || order.status === 'cancelled'
        ? order.store_name
        : translateTemplate(t.otPreparingAt, language, { store: order.store_name });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <TrackingHeader
        title={headerTitle}
        helpLabel={t.otHelpBtn}
        backA11y={t.cartBackA11y}
        onBack={handleBack}
        onHelp={() => supportTicket.open(order?.id ?? null, 'order_issue')}
      />

      {loading ? (
        <View style={styles.pad}>
          <LoadingSkeleton rows={4} mode="light" />
        </View>
      ) : errorMsg !== null ? (
        <View style={styles.pad}>
          <ErrorRetryBanner
            message={errorMsg}
            retryLabel={t.retryBtn}
            onRetry={fetchOrder}
            mode="light"
          />
        </View>
      ) : order === null ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="navigate-outline"
            title={t.trackingTitle}
            subtitle={t.emptyCartSubtitle}
            ctaLabel={t.browseStoresBtn}
            onCtaPress={() => navigation.navigate('HomeTab')}
            mode="light"
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {supportNotice !== null ? (
            <View style={styles.noticePill}>
              <Text style={styles.noticeText}>{supportNotice}</Text>
              <Pressable
                onPress={() => setSupportNotice(null)}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
                accessibilityRole="button"
                accessibilityLabel={t.stCloseA11y}
              >
                <Ionicons name="close" size={16} color={WARM.mintInk} />
              </Pressable>
            </View>
          ) : null}

          {supportError !== null ? (
            <View style={styles.errorStrip}>
              <Text style={[styles.noticeText, { color: WARM.ink }]}>{supportError}</Text>
              <Pressable
                onPress={() => setSupportError(null)}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
                accessibilityRole="button"
                accessibilityLabel={t.stCloseA11y}
              >
                <Ionicons name="close" size={16} color={WARM.ink} />
              </Pressable>
            </View>
          ) : null}

          <TrackingHeroCard
            headline={heroHeadline}
            subtitle={heroSubtitle}
            liveBadgeLabel={heroBadge}
            deliveryOtp={order.delivery_otp}
            otpLabel={t.deliveryOtpLabel}
            otpHint={t.trackPinHint}
            isCancelled={order.status === 'cancelled'}
            activeStageIndex={stageIndexForOrder(order)}
            stageLabels={stageLabels}
          />

          {order.status !== 'cancelled' && order.status !== 'delivered' ? (
            isSupabaseConfigured() &&
            effectiveOrderId !== null &&
            UUID_RE.test(effectiveOrderId) ? (
              <Suspense
                fallback={
                  order.status === 'dispatched' ? (
                    <OrderMiniMapCard
                      storeName={order.store_name}
                      riderName={order.rider_name ?? t.otDefaultRider}
                      distanceKm={order.distance_km ?? 1.2}
                      etaMinutes={order.eta_min_minutes}
                      language={language}
                    />
                  ) : null
                }
              >
                <RiderTrackCard
                  orderId={effectiveOrderId}
                  status={order.status}
                  language={language}
                  variant="cream"
                  storeName={order.store_name}
                />
              </Suspense>
            ) : (
              <OrderMiniMapCard
                storeName={order.store_name}
                riderName={order.rider_name ?? t.otDefaultRider}
                distanceKm={order.distance_km ?? 1.2}
                etaMinutes={order.eta_min_minutes}
                language={language}
              />
            )
          ) : null}

          {order.status !== 'cancelled' ? (
            <TrackingReassuranceStrip label={t.otReassurance} />
          ) : null}

          {order.rider_name !== null && order.status !== 'cancelled' ? (
            <TrackingRiderCard
              riderName={order.rider_name}
              rating={order.rider_rating}
              language={language}
              onCall={handleCallRider}
              onChat={() => navigation.navigate('ZaffyChat', { fromScreen: 'orders' })}
            />
          ) : null}

          {order.status !== 'delivered' &&
          order.status !== 'cancelled' &&
          escalation !== null &&
          escalation.required ? (
            <View style={[styles.card, styles.escalationCard]}>
              <View style={styles.cardRow}>
                <View style={styles.goldBadgeCircle}>
                  <Ionicons name="bicycle" size={18} color={WARM.ink} />
                </View>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.cardTitle}>{t.trackNoRider}</Text>
                  <Text style={styles.cardSubtitle}>You choose — we will follow</Text>
                </View>
              </View>

              {escalationNotice !== null ? (
                <Text style={styles.escalationNotice}>{escalationNotice}</Text>
              ) : null}

              <View style={styles.escalationActions}>
                <Pressable
                  onPress={() => handleEscalationChoice('wait')}
                  disabled={escalationBusy}
                  accessibilityState={{ disabled: escalationBusy, busy: escalationBusy }}
                  style={[styles.escPrimaryBtn, escalationBusy ? styles.btnDisabled : null]}
                  accessibilityRole="button"
                  accessibilityLabel={t.trackWait10A11y}
                >
                  <Text style={styles.escPrimaryText}>{t.trackWait10}</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleEscalationChoice('sameday')}
                  disabled={escalationBusy}
                  accessibilityState={{ disabled: escalationBusy, busy: escalationBusy }}
                  style={[styles.escSecondaryBtn, escalationBusy ? styles.btnDisabled : null]}
                  accessibilityRole="button"
                  accessibilityLabel={t.trackRequestSameDayA11y}
                >
                  <Text style={styles.escSecondaryText}>{t.trackSameDayShift}</Text>
                </Pressable>
                <Pressable
                  onPress={handleEscalationFreeCancel}
                  disabled={escalationBusy}
                  accessibilityState={{ disabled: escalationBusy, busy: escalationBusy }}
                  style={[styles.escCancelBtn, escalationBusy ? styles.btnDisabled : null]}
                  accessibilityRole="button"
                  accessibilityLabel={t.trackFreeCancelA11y}
                >
                  <Text style={styles.escCancelText}>{t.trackFreeCancel}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {order.status === 'delivered' ? (
            <Pressable
              onPress={() => navigation.navigate('RatingTip', { orderId: order.id })}
              style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
              accessibilityRole="button"
              accessibilityLabel={t.trackRateA11y}
            >
              <View style={styles.cardRow}>
                <View style={styles.goldBadgeCircle}>
                  <Ionicons name="star" size={18} color={WARM.ink} />
                </View>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.cardTitle}>{t.rtRateHero}</Text>
                  <Text style={styles.cardSubtitle}>{t.rtSayThanksTip}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={WARM.muted} />
              </View>
            </Pressable>
          ) : null}

          <TrackingReceiptCard
            itemCount={order.item_count}
            amountLabel={formatPaise(order.total_paise)}
            address={order.delivery_address}
            language={language}
            onViewReceipt={() => setInvoiceOpen(true)}
          />
        </ScrollView>
      )}

      <SupportTicketModal state={supportTicket} />

      {invoiceOpen && order !== null ? (
        <Suspense fallback={null}>
          <InvoiceModal
            order={toInvoiceOrder(order)}
            billCustomer={billCustomer}
            onClose={() => setInvoiceOpen(false)}
          />
        </Suspense>
      ) : null}
    </SafeAreaView>
  );
};
