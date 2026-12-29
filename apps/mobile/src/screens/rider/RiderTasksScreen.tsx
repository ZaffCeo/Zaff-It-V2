import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, Switch, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { APP_VARIANT } from '@/core/config/variant';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { registerPushToken } from '@/integrations/notifications/push';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { useRiderTask } from '@/features/rider/hooks/useRiderTask';
import { useRiderPosition } from '@/features/rider/hooks/useRiderPosition';
import { useRiderLocationReporter } from '@/features/rider/hooks/useRiderLocationReporter';
import type { LatLng } from '@/features/map/zaffMapConfig';
import { RiderSosModal, type SosResultUi } from '@/components/RiderSosModal';
/*
 * Lazy, because the map is the one heavy thing on this screen.
 *
 * `LiveRouteMap` pulls in `react-native-webview` and the Leaflet page builder. The
 * export gate caught it: adding this eagerly moved the entry chunk by 17 KB for
 * every cold start — including the customer app's, since the rider screen is
 * reachable from the same tree.
 *
 * A rider only needs the map once they have an assignment, and the map is worth
 * ~120 ms of chunk load at exactly that moment. A rider with no task never pays.
 */
const LiveRouteMap = React.lazy(() =>
  import('@/features/rider/components/LiveRouteMap').then((m) => ({ default: m.LiveRouteMap })),
);
import { useAppStore } from '@/store/useAppStore';

// Shared with the data layer: features -> screens would be a cycle (the arch
// guard rejects it), and the hook needs exactly this vocabulary.
export type { RiderTasksLoadState, TaskPhase, RiderAssignment } from '@/features/rider/types';
import type { RiderAssignment, RiderTasksLoadState } from '@/features/rider/types';
import { styles } from './riderTasksStyles';
import { formatPaise } from '@zaff-it/shared/money';
import { ConfirmSheet, InlineEmptyCard, ScreenErrorState, ScreenSkeleton } from '@/shared/ui';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { ErrorRetryBanner } from '@/components/StateViews';
import { useRiderTaskAction } from '@/features/rider/hooks/useRiderTaskAction';

export interface RiderTasksScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: RiderTasksLoadState;
  initialOnline?: boolean;
  initialAssignment?: RiderAssignment | null;
  onToggleOnline?: (nextOnline: boolean) => Promise<void> | void;
  onAcceptOffer?: (taskId: string) => Promise<void> | void;
  onDeclineOffer?: (taskId: string) => Promise<void> | void;
  onConfirmPickup?: (taskId: string) => Promise<void> | void;
  onProceedToOtp?: (assignment: RiderAssignment) => void;
  /** Opens the rider-only Zaffy chat (tasks and payout questions). */
  onOpenZaffy?: () => void;
  onRefresh?: () => Promise<RiderAssignment | null | void> | void;
  /**
   * The rider's own GPS fix, when the app has one. Optional: a denied permission
   * or a cold fix draws the map exactly as before, just without the dot.
   */
  riderPosition?: LatLng | null;
  actionError?: string | null;
  onClearActionError?: () => void;
}

function formatPaiseToINR(paise: number): string {
  return formatPaise(paise, { fixed: true });
}

/**
 * Presentational view — prop-driven so its offer/pickup/handover states stay
 * reachable in tests without a backend.
 */
export const RiderTasksView: React.FC<RiderTasksScreenProps> = ({
  t,
  initialState = 'ready',
  initialOnline = true,
  initialAssignment = null,
  riderPosition = null,
  onToggleOnline,
  onAcceptOffer,
  onDeclineOffer,
  onConfirmPickup,
  onProceedToOtp,
  onOpenZaffy,
  onRefresh,
  actionError = null,
  onClearActionError,
}) => {
  const navigation = useNavigation<any>();
  const dockHeight = useBottomBarHeight();
  const [loadState, setLoadState] = useState<RiderTasksLoadState>(initialState);
  const [isOnline, setIsOnline] = useState(isSupabaseConfigured() ? false : initialOnline);
  const [dutyAlertOpen, setDutyAlertOpen] = useState(false);
  const [sosSending, setSosSending] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [sosResult, setSosResult] = useState<SosResultUi | null>(null);
  const releasedTaskIdRef = useRef<string | null>(null);
  const dutyWriteChainRef = useRef<Promise<void>>(Promise.resolve());
  const dutyToggledRef = useRef(false);

  // CR-W22 r3: load stored duty state on mount before showing any status.
  useEffect(() => {
    void (async () => {
      if (!isSupabaseConfigured()) return;
      try {
        const { data: sess } = await withTimeout(supabase.auth.getSession());
        const uid = sess.session?.user?.id;
        if (!uid) return;
        const { data, error } = await supabase
          .from('rider_duty_state')
          .select('is_on_duty')
          .eq('rider_id', uid)
          .maybeSingle();
        if (!error && !dutyToggledRef.current) setIsOnline(Boolean(data?.is_on_duty));
      } catch {
        // leave Offline — safe default, matches allocator's missing-row rule
      }
    })();
  }, []);
  const [assignment, setAssignment] = useState<RiderAssignment | null>(initialAssignment);
  const [refreshing, setRefreshing] = useState(false);

  // Follow the task feed when it resolves after mount, without resurrecting a
  // task this screen has already released through SOS.
  useEffect(() => {
    setLoadState(initialState);
    if (initialAssignment?.taskId !== releasedTaskIdRef.current) {
      setAssignment(initialAssignment);
    }
  }, [initialState, initialAssignment]);

  // W26 #10: push token registration (order pushes matter to riders most)
  useEffect(() => {
    void registerPushToken();
  }, []);

  // Countdown depends on the PHASE, not the assignment object: the tick replaces
  // the object every second, so depending on `assignment` would restart the
  // interval on every tick and the offer would never count down.
  const assignmentPhase = assignment?.phase;
  useEffect(() => {
    if (assignmentPhase !== 'offer') return;
    const timer = setInterval(() => {
      setAssignment((prev) =>
        prev && prev.phase === 'offer'
          ? { ...prev, offerSecondsLeft: Math.max(0, prev.offerSecondsLeft - 1) }
          : prev,
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [assignmentPhase]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) {
        const next = await onRefresh();
        if (next !== undefined && next?.taskId !== releasedTaskIdRef.current) {
          setAssignment(next);
        }
      }
      setLoadState('ready');
    } catch {
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const handleOnlineToggle = useCallback(
    (nextVal: boolean) => {
      dutyToggledRef.current = true;
      setIsOnline(nextVal);
      if (onToggleOnline) void onToggleOnline(nextVal);
      // CR-W22 r2: persist duty — the backup allocator only assigns on-duty
      // riders, so a silent persistence failure would make the rider
      // invisible to SOS handover. CR-W22 r3: writes chain in toggle order so
      // the latest toggle is persisted last.
      const previousWrite = dutyWriteChainRef.current;
      const write = (async () => {
        await previousWrite;
        if (!isSupabaseConfigured()) return;
        const { data: sess } = await withTimeout(supabase.auth.getSession());
        if (!sess.session?.user?.id) return;
        const { error } = await withTimeout(supabase.rpc('rider_set_duty', { p_on_duty: nextVal }));
        if (error) {
          setDutyAlertOpen(true);
        }
      })();
      dutyWriteChainRef.current = write.catch(() => undefined);
    },
    [onToggleOnline],
  );

  const { actionBusy, handleAccept, handleDecline, handleConfirmPickup } = useRiderTaskAction({
    assignment,
    setAssignment,
    actionError,
    onClearActionError,
    onAcceptOffer,
    onDeclineOffer,
    onConfirmPickup,
  });

  const handleOpenOsmNavigation = useCallback(() => {
    if (!assignment) return;
    const isToStore = assignment.phase === 'pickup_en_route' || assignment.phase === 'offer';
    const destLat = isToStore ? assignment.storeLat : assignment.customerLat;
    const destLng = isToStore ? assignment.storeLng : assignment.customerLng;
    const url = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${destLat}%2C${destLng}`;
    void Linking.openURL(url);
  }, [assignment]);


  const handleSos = () => {
    setSosResult(null);
    setSosOpen(true);
  };

  const closeSos = useCallback(() => {
    setSosOpen(false);
    setSosResult(null);
  }, []);

  const sendSos = useCallback(
    async (note: string | null) => {
      if (sosSending) return;
      setSosSending(true);
      try {
        const { data: sess } = await withTimeout(supabase.auth.getSession());
        const uid = sess.session?.user?.id;
        if (!uid || !isSupabaseConfigured()) {
          setSosResult({
            ok: false,
            title: 'Offline',
            fact: 'No network. Call the store or control room directly.',
          });
          return;
        }
        // Wave-22: atomic RPC (062) — control-room ticket + active order
        // released to the backup-rider pool in ONE transaction.
        const screenNote =
          assignment?.orderCode && note
            ? `${note} · Last assignment: ${assignment.orderCode}`
            : (note ?? (assignment?.orderCode ? `Last assignment: ${assignment.orderCode}` : null));
        const { data, error } = await supabase.rpc('rider_trigger_sos', {
          p_online: isOnline,
          p_note: screenNote,
        });
        if (error) {
          setSosResult({
            ok: false,
            title: t.rtSosFail,
            fact: 'Could not send. Call the control room immediately.',
          });
          return;
        }
        const res = data as {
          ticket_number?: string | null;
          active_task_released?: boolean;
          custody_retained?: boolean;
          released_task_id?: string | null;
          backup_assigned?: boolean;
          handover_outcome?: string | null;
        } | null;
        // CR-W22: released task must vanish from the screen — but only
        // if it still matches (a newer assignment may have arrived while
        // the RPC was pending); on failure keep the current assignment.
        if (
          res?.active_task_released &&
          res.released_task_id &&
          assignment?.taskId === res.released_task_id
        ) {
          releasedTaskIdRef.current = res.released_task_id;
          setAssignment(null);
        }
        // CR-W22 r2: facts only — SOS recorded + what happened to the
        // task; direct-call instruction in EVERY branch (no promises).
        setSosResult({
          ok: true,
          title: t.rtSosRecorded,
          ticketNumber: res?.ticket_number ?? null,
          fact: res?.active_task_released
            ? res.backup_assigned
              ? t.rtSosTransferred
              : t.rtSosReleasedPool
            : res?.custody_retained
              ? t.rtSosGoodsWithYou
              : t.rtSosRecordedForRoom,
        });
      } catch {
        setSosResult({
          ok: false,
          title: t.rtSosFail,
          fact: t.rtSosCallNow,
        });
      } finally {
        setSosSending(false);
      }
    },
    [assignment, isOnline, sosSending, t],
  );

  if (loadState === 'loading') {
    return <ScreenSkeleton rows={2} rowHeight={180} />;
  }

  if (loadState === 'error') {
    return (
      <ScreenErrorState
        title={t.rtRadarOffline}
        body={t.rtRadarOfflineBody}
        retryLabel={t.rtRetryDispatch}
        onRetry={handleRefresh}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Floating SOS — emergency alert to control room */}
      <TouchableOpacity
        style={[styles.sosFab, { bottom: dockHeight + 16 }, sosSending && { opacity: 0.6 }]}
        onPress={handleSos}
        disabled={sosSending}
        accessibilityState={{ disabled: sosSending, busy: sosSending }}
        accessibilityRole="button"
        accessibilityLabel={t.rtSosA11y}
      >
        <Text style={styles.sosFabText}>SOS</Text>
      </TouchableOpacity>
      {actionError ? (
        <ErrorRetryBanner
          mode="dark"
          message={actionError}
          retryLabel={t.closeLabel}
          onRetry={() => onClearActionError?.()}
        />
      ) : null}
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        {APP_VARIANT !== 'rider' || navigation.canGoBack?.() ? (
          <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        ) : null}
        {onOpenZaffy ? (
          <TouchableOpacity
            style={styles.zaffyEntry}
            onPress={onOpenZaffy}
            accessibilityRole="button"
            accessibilityLabel={t.rzEntryA11y}
          >
            <Ionicons name="sparkles-outline" size={16} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.zaffyEntryText}>{t.rzEntryLabel}</Text>
          </TouchableOpacity>
        ) : null}
        {/* Online / Offline Duty Toggle Bar */}
        <View style={styles.dutyBar}>
          <View style={styles.dutyTextCol}>
            <Text style={styles.dutyLabel}>RIDER DUTY STATUS</Text>
            <Text
              style={[
                styles.dutyStateText,
                { color: isOnline ? BRAND_COLORS.electricGreenLight : STATUS_COLORS.errorBright },
              ]}
            >
              {isOnline ? 'ONLINE · Makrana Zone' : 'OFFLINE · Not Receiving Tasks'}
            </Text>
          </View>
          <View style={styles.switchBox}>
            <Switch
              value={isOnline}
              onValueChange={handleOnlineToggle}
              trackColor={{ false: SURFACE_DARK.surface3, true: BRAND_COLORS.electricGreen }}
              thumbColor={BRAND_COLORS.pureWhite}
              accessibilityLabel={t.rtToggleDutyA11y}
            />
          </View>
        </View>

        {!isOnline ? (
          <InlineEmptyCard icon="moon-outline" title={t.rtYouAreOffline} body={t.rtOfflineBody} />
        ) : loadState === 'empty' || !assignment ? (
          <InlineEmptyCard
            icon="radio-outline"
            title={t.rtWaitingNextOrder}
            body={t.rtWaitingBody}
            ctaLabel={t.rtRefreshRadar}
            onCtaPress={handleRefresh}
          />
        ) : (
          <View style={styles.taskCard}>
            {/* Offer / Active Header */}
            <View style={styles.taskHeader}>
              <View>
                <Text style={styles.taskEyebrow}>
                  {assignment.phase === 'offer' ? 'NEW DELIVERY OFFER' : 'ACTIVE DELIVERY'}
                </Text>
                <Text style={styles.orderCode}>#{assignment.orderCode}</Text>
              </View>
              {assignment.phase === 'offer' ? (
                <View style={styles.countdownBadge}>
                  <Text style={styles.countdownText}>{assignment.offerSecondsLeft}s</Text>
                </View>
              ) : (
                <View style={styles.activeBadge}>
                  <Text style={styles.activeBadgeText}>
                    {assignment.phase === 'pickup_en_route' ? 'GO TO STORE' : 'EN ROUTE DROP'}
                  </Text>
                </View>
              )}
            </View>

            {/* Payout & Distance */}
            <View style={styles.payoutRow}>
              <View style={styles.payoutCell}>
                <Text style={styles.cellLabel}>EST. PAYOUT</Text>
                <Text style={styles.payoutValue}>{formatPaiseToINR(assignment.payoutPaise)}</Text>
              </View>
              <View style={styles.payoutCell}>
                <Text style={styles.cellLabel}>DISTANCE</Text>
                <Text style={styles.metricValue}>{assignment.distanceKm.toFixed(1)} km</Text>
              </View>
              <View style={styles.payoutCell}>
                <Text style={styles.cellLabel}>ETA WINDOW</Text>
                <Text style={styles.metricValue}>
                  {assignment.etaMin}–{assignment.etaMax}m
                </Text>
              </View>
            </View>

            {/* Pickup & Drop Locations */}
            <View style={styles.routeBox}>
              <View style={styles.routeStop}>
                <Text style={styles.stopTag}>PICKUP</Text>
                <Text style={styles.stopTitle}>{assignment.storeName}</Text>
                <Text style={styles.stopAddress}>{assignment.storeAddress}</Text>
              </View>
              <View style={styles.routeDivider} />
              <View style={styles.routeStop}>
                <Text style={styles.stopTag}>DROP</Text>
                <Text style={styles.stopTitle}>{assignment.customerLocality}</Text>
                <Text style={styles.stopAddress}>
                  {assignment.paymentMode === 'COD'
                    ? `Collect COD: ${formatPaiseToINR(assignment.codAmountPaise)}`
                    : 'Prepaid via UPI — do not collect cash'}
                </Text>
              </View>
            </View>

            {/*
              The live map, where the external browser link used to be the only
              way to see where you were going.

              It shows the store and the drop, whichever leg the rider is on
              highlighted by order — but the *Navigate* button below still hands
              off to the phone's own maps app, because a rider steering with one
              hand at 30 km/h should get turn-by-turn from a real navigator, not
              from a WebView. The map answers "where is this", the button answers
              "which way do I ride".
            */}
            <React.Suspense fallback={<View style={[styles.liveMap, styles.liveMapSkeleton]} />}>
              <LiveRouteMap
                points={[
                  {
                    lat: assignment.storeLat,
                    lng: assignment.storeLng,
                    label: assignment.storeName,
                    tone: 'store' as const,
                  },
                  {
                    lat: assignment.customerLat,
                    lng: assignment.customerLng,
                    label: assignment.customerLocality,
                    tone: 'customer' as const,
                  },
                ]}
                distanceKm={assignment.distanceKm}
                rider={riderPosition}
                height={190}
                style={styles.liveMap}
                unavailableLabel={t.rtMapUnavailable}
              />
            </React.Suspense>

            {/* 56dp High-Contrast Rider CTAs */}
            {assignment.phase === 'offer' ? (
              <View style={styles.offerCtaRow}>
                <TouchableOpacity
                  style={[styles.declineBtn56, actionBusy && { opacity: 0.55 }]}
                  onPress={handleDecline}
                  disabled={actionBusy}
                  accessibilityState={{ disabled: actionBusy, busy: actionBusy }}
                  accessibilityRole="button"
                  accessibilityLabel={t.rtDeclineOffer}
                >
                  <Text style={styles.declineBtn56Text}>{t.rtDeclineOffer}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.acceptBtn56, actionBusy && { opacity: 0.55 }]}
                  onPress={handleAccept}
                  disabled={actionBusy}
                  accessibilityState={{ disabled: actionBusy, busy: actionBusy }}
                  accessibilityRole="button"
                  accessibilityLabel={t.rtAcceptOffer}
                >
                  <Text style={styles.acceptBtn56Text}>{t.rtAcceptOffer}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.activeCtaStack}>
                <TouchableOpacity
                  style={styles.osmNavBtn56}
                  onPress={handleOpenOsmNavigation}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.rtNavigate} · ${
                    assignment.phase === 'pickup_en_route' ? t.rtToStore : t.rtToCustomer
                  }`}
                >
                  <Text style={styles.osmNavBtn56Text}>
                    {t.rtNavigate} ·{' '}
                    {assignment.phase === 'pickup_en_route' ? t.rtToStore : t.rtToCustomer}
                  </Text>
                </TouchableOpacity>

                {assignment.phase === 'pickup_en_route' ? (
                  <TouchableOpacity
                    style={[styles.acceptBtn56, actionBusy && { opacity: 0.55 }]}
                    onPress={handleConfirmPickup}
                    disabled={actionBusy}
                    accessibilityState={{ disabled: actionBusy, busy: actionBusy }}
                    accessibilityRole="button"
                    accessibilityLabel={t.rtConfirmPickup}
                  >
                    <Text style={styles.acceptBtn56Text}>{t.rtConfirmPickup}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.ctaPrimary56}
                    onPress={() => onProceedToOtp?.(assignment)}
                    accessibilityRole="button"
                    accessibilityLabel={t.rtArrivedHandover}
                  >
                    <Text style={styles.ctaPrimary56Text}>{t.rtArrivedHandover}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>
      <RiderSosModal
        visible={sosOpen}
        sending={sosSending}
        result={sosResult}
        onClose={closeSos}
        onSend={(note) => void sendSos(note)}
      />
      <ConfirmSheet
        visible={dutyAlertOpen}
        mode="dark"
        tone="danger"
        hideCancel
        title={t.rtDutySaveFailedTitle}
        body={t.rtDutySaveFailedBody}
        confirmLabel={t.retryBtn}
        closeLabel={t.cancelBtn}
        onConfirm={() => setDutyAlertOpen(false)}
        onCancel={() => setDutyAlertOpen(false)}
      />
    </SafeAreaView>
  );
};
/**
 * The screen the navigator mounts.
 *
 * `RiderTasksView` renders whatever assignment it is given. Before this
 * wrapper existed nothing gave it one, so every rider saw the same invented
 * task (tsk_mkr_701 / MKR-1042) while their duty toggle and SOS button were
 * already talking to the real database — a mock that looked live.
 */
export const RiderTasksScreen: React.FC<{
  onProceedToOtp?: (a: RiderAssignment) => void;
  onOpenZaffy?: () => void;
}> = ({ onProceedToOtp, onOpenZaffy }) => {
  const t = getTranslation(useAppStore((st) => st.language));
  const feed = useRiderTask();
  /* One fix per mount — see the hook for why this is not a watcher. */
  const riderPosition = useRiderPosition();
  /*
   * The customer's map needs a stream, and a stream is only honest while a
   * delivery is in hand: not while an offer is counting down (the rider may
   * decline), and nothing at all once the app leaves the foreground. `taskId` is
   * the whole switch — null stops the watcher and the writes with it.
   */
  const reportingTaskId =
    feed.assignment !== null && feed.assignment.phase !== 'offer' ? feed.assignment.taskId : null;
  useRiderLocationReporter(reportingTaskId);

  return (
    <RiderTasksView
      t={t}
      riderPosition={riderPosition}
      actionError={feed.actionError}
      onClearActionError={feed.clearActionError}
      initialState={
        feed.loading
          ? 'loading'
          : feed.error !== null
            ? 'error'
            : feed.assignment === null
              ? 'empty'
              : 'ready'
      }
      initialAssignment={feed.assignment}
      onProceedToOtp={onProceedToOtp}
      onOpenZaffy={onOpenZaffy}
      onAcceptOffer={async (id) => {
        await feed.acceptOffer(id);
      }}
      /*
       * A5 — this was NOT passed, which is why Decline only ever hid the card.
       * `handleDecline` cleared local state and called `onDeclineOffer` only if
       * it existed; the screen never supplied it, so the task stayed assigned to
       * this rider and the offer did not return to the pool. The rider believed
       * they had refused and the order sat waiting for them.
       *
       * `feed.reload()` inside `declineOffer` then either shows the next offer
       * or the empty state, so the optimistic `setAssignment(null)` in
       * `handleDecline` is corrected by the server either way.
       */
      onDeclineOffer={async (id) => {
        await feed.declineOffer(id);
      }}
      onConfirmPickup={(id) => feed.confirmPickup(id).then(() => undefined)}
      onRefresh={feed.reload}
    />
  );
};

export default RiderTasksScreen;
