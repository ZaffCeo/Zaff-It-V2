import { translateTemplate } from '@/i18n/phrases';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  BRAND_COLORS,
  ORDER_STATUS_TOKENS,
  RADII,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise, useAppStore, type OrderStatus } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { EmptyState, ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { PulsingDot } from '@/shared/ui';
import type { CustomerTabParamList } from '@/navigation/types';
import { styles } from './orderTrackingStyles';
import { humanizeError } from '@/core/errors/userFacingErrors';

interface TrackedOrder {
  id: string;
  order_number: string;
  status: OrderStatus;
  // AUDIT H17: live column is orders.total_paise (no grand_total_paise, no
  // eta_* columns on orders) — ETA renders as the Zaff Kwick 25-30 window.
  total_paise: number;
  eta_min_minutes: number;
  eta_max_minutes: number;
  delivery_otp: string | null;
  rider_name: string | null;
}

const PIPELINE_STEPS: OrderStatus[] = ['pending', 'accepted', 'packing', 'dispatched', 'delivered'];

/*
 * The live rider card is `React.lazy` on purpose.
 *
 * It is the only customer surface that pulls in ZAFFMAP (the WebView page
 * builder) and the tracking poller, and it is only useful on a dispatched order
 * with a rider. Eagerly imported it put the map into the entry chunk — the bytes
 * a cold start parses before showing anything — which the export weight gate
 * rejected. A lazy chunk costs one extra request the first time an order is in
 * flight, and nothing for the shopper browsing the home screen.
 */
const RiderTrackCard = React.lazy(() =>
  import('@/features/tracking/RiderTrackCard').then((m) => ({ default: m.RiderTrackCard })),
);

export const OrderTrackingScreen: React.FC = () => {
  const navigation = useNavigation<
    BottomTabNavigationProp<CustomerTabParamList> &
      NativeStackNavigationProp<CustomerStackParamList>
  >();
  const language = useAppStore((s) => s.language);
  const activeOrderId = useAppStore((s) => s.activeOrderId);
  const t = getTranslation(language);
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream

  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [escalation, setEscalation] = useState<{
    required: boolean;
    choice: string | null;
    level: number;
  } | null>(null);
  const [escalationBusy, setEscalationBusy] = useState(false);
  const [escalationNotice, setEscalationNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // AUDIT H18 fix: the native Razorpay checkout navigates here with an explicit
  // orderId, but this screen only read the store's activeOrderId — tracking
  // could open the WRONG order. Sync the route param into the store on mount.
  const route = useRoute();
  const routeOrderId = (route.params as { orderId?: string } | undefined)?.orderId;
  const setActiveOrderId = useAppStore((s) => s.setActiveOrderId);

  const statusLabels: Record<OrderStatus, string> = {
    pending: t.statusPending,
    accepted: t.statusAccepted,
    packing: t.statusPacking,
    dispatched: t.statusDispatched,
    delivered: t.statusDelivered,
    cancelled: t.statusCancelled,
  };

  // CR fix: live orders.status enum is richer than the 6 UI pipeline stages —
  // unmapped values (placed/picked_up/out_for_delivery/refunded…) rendered an
  // undefined label and never matched a timeline step. Map onto the pipeline.
  const mapLiveOrderStatus = (raw: string): OrderStatus => {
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
        // No dedicated refund stage in the pipeline — terminal, not "pending".
        return 'cancelled';
      default:
        return 'pending';
    }
  };

  const fetchOrder = useCallback(async () => {
    if (activeOrderId === null) {
      setOrder(null);
      return;
    }

    if (!isSupabaseConfigured()) {
      setOrder({
        id: activeOrderId,
        order_number: 'ZAF-MAKRANA-DEMO',
        status: 'packing',
        total_paise: 27600,
        eta_min_minutes: 25,
        eta_max_minutes: 30,
        delivery_otp: '4821',
        rider_name: 'Salman R.',
      });
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      // AUD-LOW-7: orders table has no delivery_otp column (it lives in the
      // deny-all vault table). Use the customer-scoped security-definer RPC.
      /*
       * Bounded: this is the query the screen waits on. A host that never answers
       * used to leave the tracking page on its spinner with no way out; a timeout
       * now arrives as an error, which the branch below already handles by name.
       */
      const { data, error } = await withTimeout(
        supabase
          .from('orders')
          .select('id, order_number, status, total_paise')
          .eq('id', activeOrderId)
          .single(),
      ).catch(() => ({ data: null, error: new Error('timeout') }));

      if (error) {
        setErrorMsg(humanizeError(error, t.errorGeneric));
        return;
      }

      let deliveryOtp: string | null = null;
      try {
        const { data: otpData, error: otpError } = await withTimeout(
          supabase.rpc('get_my_delivery_otp', { p_order_id: activeOrderId }),
        ).catch(() => ({ data: null, error: new Error('timeout') }));
        if (!otpError && typeof otpData === 'string') {
          deliveryOtp = otpData;
        }
      } catch {
        // OTP display is best-effort; tracking still works without it
      }

      if (data) {
        setOrder({
          id: String(data.id),
          order_number: String(data.order_number ?? activeOrderId),
          status: mapLiveOrderStatus(String(data.status ?? 'pending')),
          total_paise: Math.trunc(Number(data.total_paise ?? 0)),
          // Zaff Kwick promise — ETA engine is a future wave; never fake 22-min.
          eta_min_minutes: 25,
          eta_max_minutes: 30,
          delivery_otp: deliveryOtp,
          rider_name: null,
        });
      }

      // W5 escalation ladder state (pg_cron sweeps delivery_tasks every minute)
      try {
        const { data: task } = await withTimeout(
          supabase
            .from('delivery_tasks')
            .select('escalation_level, customer_choice_required, customer_choice, status')
            .eq('order_id', activeOrderId)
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
  }, [activeOrderId, t.errorGeneric]);

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  // 30s poll: escalation choice_required flips server-side via pg_cron sweep
  useEffect(() => {
    if (activeOrderId === null || !isSupabaseConfigured()) return;
    const id = setInterval(() => {
      fetchOrder();
    }, 30000);
    return () => clearInterval(id);
  }, [activeOrderId, fetchOrder]);

  // AUDIT H18 fix (companion): adopt the explicit orderId passed by the native
  // checkout screen before the fetch effects run.
  useEffect(() => {
    const rid = routeOrderId;
    if (rid && activeOrderId !== rid) {
      setActiveOrderId(rid);
    }
  }, [routeOrderId, activeOrderId, setActiveOrderId]);

  // W5: customer escalation choice — wait / shift-SameDay via RPC, free-cancel
  // through the existing order-lifecycle cancel path (release stock + refund).
  const handleEscalationChoice = useCallback(
    async (choice: 'wait' | 'sameday') => {
      if (activeOrderId === null || escalationBusy) return;
      setEscalationBusy(true);
      setEscalationNotice(null);
      try {
        const { data, error } = await supabase.rpc('resolve_delivery_escalation', {
          p_order_id: activeOrderId,
          p_choice: choice,
        });
        if (error) {
          setEscalationNotice(error.message);
        } else {
          const note = (data as { note?: string } | null)?.note ?? null;
          setEscalationNotice(
            note ??
              (choice === 'wait'
                ? 'Waiting for a rider — about 10 more minutes'
                : 'SameDay shift request recorded'),
          );
        }
      } catch {
        setEscalationNotice(t.errorGeneric);
      } finally {
        setEscalationBusy(false);
        fetchOrder();
      }
    },
    [activeOrderId, escalationBusy, fetchOrder, t.errorGeneric],
  );

  const handleEscalationFreeCancel = useCallback(() => {
    if (activeOrderId === null || order === null || escalationBusy) return;
    Alert.alert(
      translateTemplate('Free cancel', language, {}),
      translateTemplate(
        'No rider was assigned. The order will be cancelled and the full amount refunded to your wallet.',
        language,
        {},
      ),
      [
        { text: 'Nahi', style: 'cancel' },
        {
          text: 'Cancel order',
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
                  order_id: activeOrderId,
                  action: 'cancel',
                  reason: 'escalation_no_rider_free_cancel',
                }),
              });
              const json = (await res.json()) as { error?: { message?: string } };
              if (!res.ok) {
                setEscalationNotice(json.error?.message ?? 'Cancel failed');
              } else {
                setEscalationNotice('Order cancelled — refund is being processed.');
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
  }, [activeOrderId, order, escalationBusy, fetchOrder, t.errorGeneric, language]);

  // Live Supabase Realtime subscription for order status state machine
  useEffect(() => {
    if (activeOrderId === null || !isSupabaseConfigured()) {
      return;
    }

    const channel = supabase
      .channel(`order-tracking-${activeOrderId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${activeOrderId}`,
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
  }, [activeOrderId]);

  const activeStepIndex = order !== null ? PIPELINE_STEPS.indexOf(order.status) : -1;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.trackingTitle}</Text>
        <View style={styles.livePill}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{t.liveStatusBadge}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.pad}>
          <LoadingSkeleton rows={3} mode="light" />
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
          {/* Live rider card — only renders once a rider is assigned and has
              pinged; one cheap RPC per 15 s while dispatched, none when done. */}
          <Suspense fallback={null}>
            <RiderTrackCard orderId={activeOrderId} status={order.status} language={language} />
          </Suspense>

          {/* Summary Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <View style={styles.summaryTopRow}>
              <View>
                <Text style={[styles.orderNumLabel, { color: surface.textMuted }]}>
                  {t.orderNumberLabel} #{order.order_number}
                </Text>
                <Text style={[styles.statusHeadline, { color: surface.textPrimary }]}>
                  {statusLabels[order.status]}
                </Text>
              </View>
              <View style={styles.etaBox}>
                <View style={styles.etaLabelRow}>
                  <PulsingDot />
                  <Text style={styles.etaBoxLabel}>{t.estimatedArrival}</Text>
                </View>
                <Text style={styles.etaBoxValue}>
                  {order.eta_min_minutes}-{order.eta_max_minutes} {t.etaUnit}
                </Text>
              </View>
            </View>

            <View style={styles.metaRow}>
              <Text style={[styles.metaText, { color: surface.textSecondary }]}>
                {t.grandTotalLabel}: {formatPaise(order.total_paise)}
              </Text>
              {order.delivery_otp !== null ? (
                <View style={styles.otpBadge}>
                  <Text style={styles.otpBadgeText}>
                    {t.deliveryOtpLabel}: {order.delivery_otp}
                  </Text>
                </View>
              ) : null}
            </View>
            {order.delivery_otp !== null ? (
              <Text style={[styles.otpHint, { color: surface.textMuted }]}>{t.trackPinHint}</Text>
            ) : null}
          </View>

          {/* W5: Rider escalation ladder — customer choice when no rider accepts */}
          {order.status !== 'delivered' &&
          order.status !== 'cancelled' &&
          escalation !== null &&
          escalation.required ? (
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: BRAND_COLORS.goldenYellow },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: RADII.full,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="bicycle" size={18} color={BRAND_COLORS.charcoalBlack} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: TYPOGRAPHY.bodyMd.fontSize,
                      fontWeight: '900',
                      color: surface.textPrimary,
                    }}
                  >
                    {t.trackNoRider}
                  </Text>
                  <Text
                    style={{
                      fontSize: TYPOGRAPHY.bodySm.fontSize,
                      color: surface.textMuted,
                      marginTop: 1,
                    }}
                  >
                    You choose — we will follow
                  </Text>
                </View>
              </View>

              {escalationNotice !== null ? (
                <Text
                  style={{
                    fontSize: TYPOGRAPHY.bodySm.fontSize,
                    color: surface.textSecondary,
                    marginTop: 10,
                  }}
                >
                  {escalationNotice}
                </Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <Pressable
                  onPress={() => handleEscalationChoice('wait')}
                  disabled={escalationBusy}
                  style={{
                    flex: 1,
                    minWidth: 100,
                    paddingVertical: 10,
                    borderRadius: RADII.md,
                    backgroundColor: BRAND_COLORS.charcoalBlack,
                    alignItems: 'center',
                    opacity: escalationBusy ? 0.6 : 1,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t.trackWait10A11y}
                >
                  <Text
                    style={{
                      color: BRAND_COLORS.pureWhite,
                      fontWeight: '800',
                      fontSize: TYPOGRAPHY.bodySm.fontSize,
                    }}
                  >
                    {t.trackWait10}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleEscalationChoice('sameday')}
                  disabled={escalationBusy}
                  style={{
                    flex: 1,
                    minWidth: 100,
                    paddingVertical: 10,
                    borderRadius: RADII.md,
                    backgroundColor: surface.surface2,
                    alignItems: 'center',
                    opacity: escalationBusy ? 0.6 : 1,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t.trackRequestSameDayA11y}
                >
                  <Text
                    style={{
                      color: surface.textPrimary,
                      fontWeight: '800',
                      fontSize: TYPOGRAPHY.bodySm.fontSize,
                    }}
                  >
                    {t.trackSameDayShift}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleEscalationFreeCancel}
                  disabled={escalationBusy}
                  style={{
                    flex: 1,
                    minWidth: 100,
                    paddingVertical: 10,
                    borderRadius: RADII.md,
                    backgroundColor: 'transparent',
                    borderWidth: 1,
                    borderColor: surface.border,
                    alignItems: 'center',
                    opacity: escalationBusy ? 0.6 : 1,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t.trackFreeCancelA11y}
                >
                  <Text
                    style={{
                      color: surface.textSecondary,
                      fontWeight: '800',
                      fontSize: TYPOGRAPHY.bodySm.fontSize,
                    }}
                  >
                    {t.trackFreeCancel}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* W3: Rate & Tip (delivered orders, Stitch rating_rider_tip design) */}
          {order.status === 'delivered' ? (
            <Pressable
              onPress={() => navigation.navigate('RatingTip', { orderId: order.id })}
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t.trackRateA11y}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: RADII.full,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="star" size={18} color={BRAND_COLORS.charcoalBlack} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: TYPOGRAPHY.bodyMd.fontSize,
                      fontWeight: '900',
                      color: surface.textPrimary,
                    }}
                  >
                    {t.rtRateHero}
                  </Text>
                  <Text
                    style={{
                      fontSize: TYPOGRAPHY.bodySm.fontSize,
                      color: surface.textMuted,
                      marginTop: 1,
                    }}
                  >
                    Give stars and a tip — you earn +20 Z-Coins
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={surface.textMuted} />
              </View>
            </Pressable>
          ) : null}

          {/* State Machine Timeline */}
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            {PIPELINE_STEPS.map((stepStatus, idx) => {
              const isCompleted = order.status !== 'cancelled' && activeStepIndex >= idx;
              const isCurrent = order.status === stepStatus;
              const token = ORDER_STATUS_TOKENS[stepStatus];

              return (
                <View key={stepStatus} style={styles.stepRow}>
                  <View style={styles.stepIndicatorCol}>
                    <View
                      style={[
                        styles.stepCircle,
                        {
                          backgroundColor: isCompleted ? token.color : surface.surface3,
                        },
                      ]}
                    >
                      <Ionicons
                        name={isCompleted ? 'checkmark' : 'ellipse-outline'}
                        size={14}
                        color={isCompleted ? BRAND_COLORS.charcoalBlack : surface.textMuted}
                      />
                    </View>
                    {idx < PIPELINE_STEPS.length - 1 ? (
                      <View
                        style={[
                          styles.stepLine,
                          {
                            backgroundColor: isCompleted
                              ? BRAND_COLORS.electricGreen
                              : surface.border,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                  <View style={styles.stepTextCol}>
                    <Text
                      style={[
                        styles.stepTitle,
                        {
                          color: isCurrent
                            ? surface.textPrimary
                            : isCompleted
                              ? surface.textSecondary
                              : surface.textMuted,
                          fontWeight: isCurrent ? '800' : '600',
                        },
                      ]}
                    >
                      {statusLabels[stepStatus]}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};
