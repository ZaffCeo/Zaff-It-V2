import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { APP_VARIANT } from '@/core/config/variant';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { ErrorRetryBanner } from '@/components/StateViews';
import { useAppStore } from '@/store/useAppStore';
import { useMerchantOrders } from '@/features/merchant/hooks/useMerchantOrders';
import { MerchantOrderRejectModal } from '@/features/merchant/components/MerchantOrderRejectModal';
import { MerchantOrderCard } from '@/features/merchant/components/MerchantOrderCard';

// Shared with the data layer, which must not import from screens/ (that would
// be a features -> screens cycle; the arch guard catches it).
export type {
  OrdersLoadState,
  MerchantOrderStatus,
  MerchantOrderItemLine,
  MerchantOrderRecord,
} from '@/features/merchant/types';
import type { MerchantOrderRecord, OrdersLoadState } from '@/features/merchant/types';
import { InlineEmptyCard, ScreenErrorState, ScreenSkeleton } from '@/shared/ui';

export interface MerchantOrdersScreenProps {
  /** Dictionary — the view never reads English literals itself. */
  t: ReturnType<typeof getTranslation>;
  initialState?: OrdersLoadState;
  initialOrders?: MerchantOrderRecord[];
  onAcceptOrder?: (orderId: string) => Promise<void> | void;
  onRejectOrder?: (orderId: string, reason: string) => Promise<void> | void;
  onTransitionOrder?: (
    orderId: string,
    nextStatus: 'packing' | 'ready_for_pickup',
  ) => Promise<void> | void;
  onRefresh?: () => Promise<MerchantOrderRecord[] | void> | void;
  /**
   * When present, the view renders the live feed's errors and lets the
   * connected wrapper own the data. Omitted in the prop-driven states.
   */
  feed?: {
    error: string | null;
    actionError: string | null;
    reload: () => Promise<void>;
    clearActionError: () => void;
  };
}

/**
 * Presentational view. Kept exported (and prop-driven) so it stays testable and
 * so the storybook-style states — loading, empty, error — remain reachable
 * without a backend.
 */
export const MerchantOrdersView: React.FC<MerchantOrdersScreenProps> = ({
  t,
  initialState = 'ready',
  initialOrders = [],
  onAcceptOrder,
  onRejectOrder,
  onTransitionOrder,
  onRefresh,
  feed,
}) => {
  const navigation = useNavigation<any>();
  const rejectReasons = useMemo(
    () => [t.moRejectOutOfStock, t.moRejectClosing, t.moRejectRush, t.moRejectUnreachable],
    [t.moRejectClosing, t.moRejectOutOfStock, t.moRejectRush, t.moRejectUnreachable],
  );
  const [loadState, setLoadState] = useState<OrdersLoadState>(initialState);
  const [orders, setOrders] = useState<MerchantOrderRecord[]>(initialOrders);
  const [activeTab, setActiveTab] = useState<'active' | 'ready'>('active');
  const [refreshing, setRefreshing] = useState(false);

  // Reject modal state
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(rejectReasons[0]);
  const [customReason, setCustomReason] = useState('');

  useEffect(() => {
    setSelectedReason((curr) => (rejectReasons.includes(curr) ? curr : rejectReasons[0]));
  }, [rejectReasons]);

  // Follow the live feed when it resolves or later orders arrive; optimistic
  // local transitions remain until the parent supplies a newer list.
  useEffect(() => {
    setLoadState(initialState);
    setOrders(initialOrders);
  }, [initialState, initialOrders]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) {
        const updated = await onRefresh();
        if (updated) setOrders(updated);
      }
      setLoadState('ready');
    } catch {
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  const setOrderBusy = useCallback((orderId: string, busy: boolean) => {
    setBusyIds((prev) => {
      if (busy) return { ...prev, [orderId]: true };
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  }, []);

  const handleAccept = useCallback(
    async (orderId: string) => {
      if (busyIds[orderId]) return;
      feed?.clearActionError();
      setOrderBusy(orderId, true);
      let prevOrder: MerchantOrderRecord | undefined;
      setOrders((prev) => {
        prevOrder = prev.find((o) => o.id === orderId);
        return prev.map((o) => (o.id === orderId ? { ...o, status: 'accepted' } : o));
      });
      try {
        if (onAcceptOrder) await onAcceptOrder(orderId);
      } catch {
        if (prevOrder) {
          const restore = prevOrder;
          setOrders((prev) => prev.map((o) => (o.id === orderId ? restore : o)));
        }
      } finally {
        setOrderBusy(orderId, false);
      }
    },
    [busyIds, feed, onAcceptOrder, setOrderBusy],
  );

  const handleTransition = useCallback(
    async (orderId: string, nextStatus: 'packing' | 'ready_for_pickup') => {
      if (busyIds[orderId]) return;
      feed?.clearActionError();
      setOrderBusy(orderId, true);
      let prevOrder: MerchantOrderRecord | undefined;
      setOrders((prev) => {
        prevOrder = prev.find((o) => o.id === orderId);
        return prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o));
      });
      try {
        if (onTransitionOrder) await onTransitionOrder(orderId, nextStatus);
      } catch {
        if (prevOrder) {
          const restore = prevOrder;
          setOrders((prev) => prev.map((o) => (o.id === orderId ? restore : o)));
        }
      } finally {
        setOrderBusy(orderId, false);
      }
    },
    [busyIds, feed, onTransitionOrder, setOrderBusy],
  );

  const confirmReject = useCallback(async () => {
    if (!rejectTargetId || busyIds[rejectTargetId]) return;
    const targetId = rejectTargetId;
    const finalReason = customReason.trim() || selectedReason;
    feed?.clearActionError();
    setOrderBusy(targetId, true);
    let prevOrder: MerchantOrderRecord | undefined;
    setOrders((prev) => {
      prevOrder = prev.find((o) => o.id === targetId);
      return prev.map((o) =>
        o.id === targetId ? { ...o, status: 'cancelled', rejectReason: finalReason } : o,
      );
    });
    try {
      if (onRejectOrder) await onRejectOrder(targetId, finalReason);
      setRejectTargetId(null);
      setCustomReason('');
    } catch {
      if (prevOrder) {
        const restore = prevOrder;
        setOrders((prev) => prev.map((o) => (o.id === targetId ? restore : o)));
      }
    } finally {
      setOrderBusy(targetId, false);
    }
  }, [busyIds, customReason, feed, onRejectOrder, rejectTargetId, selectedReason, setOrderBusy]);

  const visibleOrders = useMemo(() => {
    if (activeTab === 'ready') {
      return orders.filter((o) => o.status === 'ready_for_pickup' || o.status === 'cancelled');
    }
    return orders.filter(
      (o) =>
        o.status === 'pending' ||
        o.status === 'placed' ||
        o.status === 'payment_pending' ||
        o.status === 'accepted' ||
        o.status === 'packing',
    );
  }, [activeTab, orders]);

  if (loadState === 'loading') {
    return <ScreenSkeleton rows={2} rowHeight={260} />;
  }

  if (loadState === 'error') {
    return (
      <ScreenErrorState
        title={t.moFeedDisconnected}
        body={t.moFeedDisconnectedBody}
        retryLabel={t.moRetryConnection}
        onRetry={handleRefresh}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {feed?.error != null ? (
        <ErrorRetryBanner
          message={feed.error}
          retryLabel={t.retryBtn}
          onRetry={() => void feed.reload()}
          mode="dark"
        />
      ) : null}
      {feed?.actionError != null ? (
        <ErrorRetryBanner
          message={feed.actionError}
          retryLabel={t.closeLabel}
          onRetry={feed.clearActionError}
          mode="dark"
        />
      ) : null}
      <View style={styles.topHeader}>
        <ScreenBackChip
          fallback={() => {
            if (APP_VARIANT === 'seller') {
              navigation.navigate('MerchantDashboard');
            } else {
              useAppStore.getState().setActivePersona('customer');
              useAppStore.getState().setRole('customer');
              navigation.getParent()?.navigate('HomeTab');
            }
          }}
        />
        <Text style={styles.screenTitle}>{t.moLiveOrdersTitle}</Text>
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'active' && styles.tabBtnActive]}
            onPress={() => setActiveTab('active')}
            accessibilityRole="button"
            accessibilityLabel={t.moIncomingPacking}
            accessibilityState={{ selected: activeTab === 'active' }}
          >
            <Text style={[styles.tabText, activeTab === 'active' && styles.tabTextActive]}>
              {t.moIncomingPacking}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'ready' && styles.tabBtnActive]}
            onPress={() => setActiveTab('ready')}
            accessibilityRole="button"
            accessibilityLabel={t.a11yReadyClosedOrders}
            accessibilityState={{ selected: activeTab === 'ready' }}
          >
            <Text style={[styles.tabText, activeTab === 'ready' && styles.tabTextActive]}>
              {t.moReadyClosed}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loadState === 'empty' || visibleOrders.length === 0 ? (
        <InlineEmptyCard icon="receipt-outline" title={t.moNoOrdersTitle} body={t.moNoOrdersBody} />
      ) : (
        <FlatList
          data={visibleOrders}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={BRAND_COLORS.goldenYellow}
            />
          }
          renderItem={({ item }) => (
            <MerchantOrderCard
              item={item}
              t={t}
              busy={Boolean(busyIds[item.id])}
              onRejectRequest={setRejectTargetId}
              onAccept={handleAccept}
              onTransition={handleTransition}
            />
          )}
        />
      )}

      <MerchantOrderRejectModal
        visible={Boolean(rejectTargetId)}
        reasons={rejectReasons}
        selectedReason={selectedReason}
        customReason={customReason}
        busy={Boolean(rejectTargetId && busyIds[rejectTargetId])}
        t={t}
        onSelectReason={setSelectedReason}
        onChangeCustomReason={setCustomReason}
        onCancel={() => {
          if (!rejectTargetId || !busyIds[rejectTargetId]) {
            setRejectTargetId(null);
            setCustomReason('');
          }
        }}
        onConfirm={() => void confirmReject()}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: SURFACE_DARK.background },
  topHeader: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: SURFACE_DARK.border,
  },
  screenTitle: { ...TYPOGRAPHY.headlineLg, color: SURFACE_DARK.textPrimary },
  tabRow: { flexDirection: 'row', gap: SPACING.sm },
  tabBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: { backgroundColor: BRAND_COLORS.goldenYellow },
  tabText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textSecondary },
  tabTextActive: { color: SURFACE_DARK.onPrimary },
  listContent: { padding: SPACING.screenPadding, gap: SPACING.md, paddingBottom: SPACING.xxl },
  ctaRow: { flexDirection: 'row', gap: SPACING.md },
  stateContainer: {
    flex: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
  },
  stateTitle: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary, textAlign: 'center' },
  stateBody: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary, textAlign: 'center' },
  skeletonWrap: { padding: SPACING.screenPadding, gap: SPACING.md },
  skeletonCard: { height: 170, borderRadius: RADII.lg, backgroundColor: SURFACE_DARK.surface2 },
});

/**
 * The screen the navigator mounts.
 *
 * `MerchantOrdersView` above is deliberately dumb — it renders whatever rows it
 * is handed and reports taps. This wrapper is the only place that knows where
 * rows come from. Before it existed, nothing passed any props, so the view fell
 * back to `DEFAULT_ORDERS`: three invented orders shown to every merchant under
 * a "Demo data" banner.
 */
export const MerchantOrdersScreen: React.FC = () => {
  const t = getTranslation(useAppStore((st) => st.language));
  const feed = useMerchantOrders();

  if (feed.loading && feed.orders.length === 0) {
    return <ScreenSkeleton rows={2} rowHeight={260} />;
  }

  return (
    <MerchantOrdersView
      t={t}
      initialState={
        feed.loading && feed.orders.length === 0
          ? 'loading'
          : feed.error !== null && feed.orders.length === 0
            ? 'error'
            : feed.orders.length === 0
              ? 'empty'
              : 'ready'
      }
      initialOrders={feed.orders}
      feed={{
        error: feed.error,
        actionError: feed.actionError,
        reload: feed.reload,
        clearActionError: feed.clearActionError,
      }}
      onAcceptOrder={async (id) => {
        await feed.accept(id);
      }}
      onRejectOrder={async (id, reason) => {
        await feed.reject(id, reason);
      }}
      onTransitionOrder={async (id, next) => {
        await feed.transition(id, next);
      }}
      onRefresh={async () => {
        await feed.reload();
      }}
    />
  );
};
