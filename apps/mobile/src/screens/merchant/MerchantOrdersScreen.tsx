import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { FlatList, Modal, RefreshControl, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BRAND_COLORS,
  ORDER_STATUS_TOKENS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { ErrorRetryBanner } from '@/components/StateViews';
import { useAppStore } from '@/store/useAppStore';
import { useMerchantOrders } from '@/features/merchant/hooks/useMerchantOrders';

// Shared with the data layer, which must not import from screens/ (that would
// be a features -> screens cycle; the arch guard catches it).
export type {
  OrdersLoadState,
  MerchantOrderStatus,
  MerchantOrderItemLine,
  MerchantOrderRecord,
} from '@/features/merchant/types';
import type { MerchantOrderRecord, OrdersLoadState } from '@/features/merchant/types';
import { formatPaise } from '@zaff-it/shared/money';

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

const REJECT_REASONS = [
  'Item Out of Stock',
  'Store Closing Soon',
  'High Rush / Cannot Meet Prep SLA',
  'Customer Unreachable / Address Issue',
];

function formatPaiseToINR(paise: number): string {
  return formatPaise(paise, { fixed: true });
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
  const language = useAppStore((s) => s.language);
  const [loadState, setLoadState] = useState<OrdersLoadState>(initialState);
  const [orders, setOrders] = useState<MerchantOrderRecord[]>(initialOrders);
  const [activeTab, setActiveTab] = useState<'active' | 'ready'>('active');
  const [refreshing, setRefreshing] = useState(false);

  // Reject modal state
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(REJECT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');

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

  const handleAccept = useCallback(
    (orderId: string) => {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'accepted' } : o)));
      if (onAcceptOrder) void onAcceptOrder(orderId);
    },
    [onAcceptOrder],
  );

  const handleTransition = useCallback(
    (orderId: string, nextStatus: 'packing' | 'ready_for_pickup') => {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)));
      if (onTransitionOrder) void onTransitionOrder(orderId, nextStatus);
    },
    [onTransitionOrder],
  );

  const confirmReject = useCallback(() => {
    if (!rejectTargetId) return;
    const finalReason = customReason.trim() || selectedReason;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === rejectTargetId ? { ...o, status: 'cancelled', rejectReason: finalReason } : o,
      ),
    );
    if (onRejectOrder) void onRejectOrder(rejectTargetId, finalReason);
    setRejectTargetId(null);
    setCustomReason('');
  }, [customReason, onRejectOrder, rejectTargetId, selectedReason]);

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
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.skeletonWrap}>
          <View style={styles.skeletonCard} />
          <View style={styles.skeletonCard} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadState === 'error') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.moFeedDisconnected}</Text>
          <Text style={styles.stateBody}>{t.moFeedDisconnectedBody}</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleRefresh}
            accessibilityRole="button"
            accessibilityLabel={t.moRetryConnection}
          >
            <Text style={styles.primaryBtnText}>{t.moRetryConnection}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
      {feed?.error != null ? (
        <ErrorRetryBanner
          message={feed.error}
          retryLabel="Retry"
          onRetry={() => void feed.reload()}
          mode="dark"
        />
      ) : null}
      {feed?.actionError != null ? (
        <ErrorRetryBanner
          message={feed.actionError}
          retryLabel="Dismiss"
          onRetry={feed.clearActionError}
          mode="dark"
        />
      ) : null}
      <View style={styles.topHeader}>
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
              Ready / Closed
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loadState === 'empty' || visibleOrders.length === 0 ? (
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.moNoOrdersTitle}</Text>
          <Text style={styles.stateBody}>{t.moNoOrdersBody}</Text>
        </View>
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
          renderItem={({ item }) => {
            const statusToken =
              item.status === 'ready_for_pickup'
                ? ORDER_STATUS_TOKENS.dispatched
                : ORDER_STATUS_TOKENS[item.status];

            return (
              <View style={styles.orderCard}>
                <View style={styles.orderHeaderRow}>
                  <View>
                    <Text style={styles.orderCode}>#{item.orderCode}</Text>
                    <Text style={styles.orderLocality}>{item.customerLocality}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: statusToken.bgDark }]}>
                    <Text style={[styles.statusBadgeText, { color: statusToken.color }]}>
                      {item.status.replace(/_/g, ' ').toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.itemsBox}>
                  {item.items.map((line, idx) => (
                    <Text key={`${item.id}-${idx}`} style={styles.itemLine}>
                      {line.qty}× {line.name} ({line.unitLabel})
                    </Text>
                  ))}
                </View>

                <View style={styles.metaRow}>
                  <Text style={styles.totalText}>{formatPaiseToINR(item.totalPaise)}</Text>
                  <Text style={styles.paymentPill}>{item.paymentMode}</Text>
                  {item.status !== 'cancelled' && item.status !== 'ready_for_pickup' && (
                    <Text style={styles.slaText}>SLA {item.prepMinutesRemaining}m left</Text>
                  )}
                </View>

                {item.rejectReason ? (
                  <Text style={styles.rejectNote}>Rejected: {item.rejectReason}</Text>
                ) : null}

                {/* State Transition CTAs (>=44dp / 52dp) */}
                {item.status === 'placed' && (
                  <View style={styles.ctaRow}>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() => setRejectTargetId(item.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Reject order ${item.orderCode ?? ''}`.trim()}
                    >
                      <Text style={styles.rejectBtnText}>Reject</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() => handleAccept(item.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t.moAcceptOrder} ${item.orderCode ?? ''}`.trim()}
                    >
                      <Text style={styles.acceptBtnText}>{t.moAcceptOrder}</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {item.status === 'payment_pending' ? (
                  <Text style={styles.slaText}>Awaiting payment — accept once paid</Text>
                ) : null}

                {item.status === 'accepted' && (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => handleTransition(item.id, 'packing')}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.moStartPacking} ${item.orderCode ?? ''}`.trim()}
                  >
                    <Text style={styles.primaryBtnText}>{t.moStartPacking}</Text>
                  </TouchableOpacity>
                )}

                {item.status === 'packing' && (
                  <TouchableOpacity
                    style={styles.readyBtn}
                    onPress={() => handleTransition(item.id, 'ready_for_pickup')}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.moMarkReady} ${item.orderCode ?? ''}`.trim()}
                  >
                    <Text style={styles.readyBtnText}>{t.moMarkReady}</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
        />
      )}

      {/* Reject Reason Modal */}
      <Modal
        visible={Boolean(rejectTargetId)}
        transparent
        animationType="slide"
        onRequestClose={() => setRejectTargetId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.moSelectRejection}</Text>
            <View style={styles.reasonList}>
              {REJECT_REASONS.map((reason) => {
                const selected = selectedReason === reason;
                return (
                  <TouchableOpacity
                    key={reason}
                    style={[styles.reasonBtn, selected && styles.reasonBtnActive]}
                    onPress={() => setSelectedReason(reason)}
                    accessibilityRole="button"
                    accessibilityLabel={translateTemplate('Rejection reason: {x0}', language, {
                      x0: reason,
                    })}
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.reasonText, selected && styles.reasonTextActive]}>
                      {reason}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              style={styles.customInput}
              value={customReason}
              onChangeText={setCustomReason}
              placeholder={t.moRejectNotePlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
            />
            <View style={styles.ctaRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setRejectTargetId(null)}
                accessibilityRole="button"
                accessibilityLabel={t.a11yBackToOrders}
              >
                <Text style={styles.modalCancelText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmRejectBtn}
                onPress={confirmReject}
                accessibilityRole="button"
                accessibilityLabel={t.moConfirmReject}
              >
                <Text style={styles.modalConfirmRejectText}>{t.moConfirmReject}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  orderCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  orderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderCode: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  orderLocality: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  statusBadgeText: { ...TYPOGRAPHY.captionMin },
  itemsBox: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  itemLine: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  totalText: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  paymentPill: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textSecondary,
    backgroundColor: SURFACE_DARK.surface3,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  slaText: {
    ...TYPOGRAPHY.labelMd,
    color: STATUS_COLORS.warningBright,
    marginLeft: 'auto',
    fontVariant: ['tabular-nums'],
  },
  rejectNote: { ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright },
  ctaRow: { flexDirection: 'row', gap: SPACING.md },
  rejectBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: STATUS_COLORS.errorBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: { ...TYPOGRAPHY.labelLg, color: STATUS_COLORS.errorBright },
  acceptBtn: {
    flex: 2,
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
  primaryBtn: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  primaryBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  readyBtn: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: SURFACE_DARK.surface3,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modalTitle: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary },
  reasonList: { gap: SPACING.sm },
  reasonBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
  },
  reasonBtnActive: {
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
  },
  reasonText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  reasonTextActive: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.brandOnDark },
  customInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface1,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.bodyMd,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  modalConfirmRejectBtn: {
    flex: 2,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmRejectText: { ...TYPOGRAPHY.labelLg, color: BRAND_COLORS.pureWhite },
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
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.skeletonWrap}>
          <View style={styles.skeletonCard} />
          <View style={styles.skeletonCard} />
        </View>
      </SafeAreaView>
    );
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
        clearActionError: () => void 0,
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
