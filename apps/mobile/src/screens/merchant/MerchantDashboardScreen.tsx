import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackChip } from '@/components/Chrome';
import { APP_VARIANT } from '@/core/config/variant';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { styles } from './merchantDashboardStyles';
import { MerchantInsightsCard } from '@/features/merchant/components/MerchantInsightsCard';
import { MerchantKhataCard } from '@/features/merchant/components/MerchantKhataCard';
import { MerchantSettlementCard } from '@/features/merchant/components/MerchantSettlementCard';
import { SellerPlanCard } from '@/features/merchant/components/SellerPlanCard';
import { SellerDashboardBanner } from '@/features/merchant/components/SellerOnboardingCard';
import {
  useSellerOnboardingStatus,
  type SellerOnboardingStatus,
} from '@/features/merchant/hooks/useSellerOnboardingStatus';

/* The plan ladder is four cards x four terms: a lot of layout that a shopkeeper
   does not need on a cold start. Lazy, like the add-product sheet. */
const SellerPlanSheet = lazy(async () => {
  const mod = await import('@/features/merchant/components/SellerPlanSheet');
  return { default: mod.SellerPlanSheet };
});
import { useMerchantDashboard } from '@/features/merchant/hooks/useMerchantDashboard';

// Shared with the data layer (features -> screens would be a cycle).
export type { ScreenLoadState, MerchantDashboardMetrics } from '@/features/merchant/types';
import type { MerchantDashboardMetrics, ScreenLoadState } from '@/features/merchant/types';
import { formatPaise } from '@zaff-it/shared/money';
import { ScreenEmptyState, ScreenErrorState, ScreenSkeleton } from '@/shared/ui';

export interface MerchantDashboardScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: ScreenLoadState;
  initialMetrics?: MerchantDashboardMetrics;
  onboardingStatus?: SellerOnboardingStatus;
  onToggleStore?: (nextOpen: boolean) => Promise<void> | void;
  onOpenOrders?: () => void;
  onOpenInventory?: () => void;
  onOpenStoreSetup?: () => void;
  onRefresh?: () => Promise<MerchantDashboardMetrics | void> | void;
  onBackToShopping?: () => void;
}

const EMPTY_METRICS: MerchantDashboardMetrics = {
  storeId: '',
  storeName: 'Your store',
  locality: '',
  isOpen: false,
  todayOrdersTotal: 0,
  pendingOrdersCount: 0,
  packingOrdersCount: 0,
  dispatchedOrdersCount: 0,
  deliveredOrdersCount: 0,
  todayRevenuePaise: 0,
  upiRevenuePaise: 0,
  codRevenuePaise: 0,
  activeSlaSecondsRemaining: 0,
  targetPrepMinutes: 12,
  dynamicEtaMin: 22,
  dynamicEtaMax: 28,
  lastUpdatedLabel: 'Never',
};

function formatPaiseToINR(paise: number): string {
  return formatPaise(paise, { fixed: true });
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Presentational view — prop-driven so loading/error/empty states stay
 * reachable without a backend.
 */
export const MerchantDashboardView: React.FC<MerchantDashboardScreenProps> = ({
  t,
  initialState = 'ready',
  initialMetrics = EMPTY_METRICS,
  onboardingStatus,
  onToggleStore,
  onOpenOrders,
  onOpenInventory,
  onOpenStoreSetup,
  onRefresh,
  onBackToShopping,
}) => {
  const language = useAppStore((s) => s.language);
  const navigation = useNavigation<any>();
  const [loadState, setLoadState] = useState<ScreenLoadState>(initialState);
  const [metrics, setMetrics] = useState<MerchantDashboardMetrics>(initialMetrics);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingStore, setTogglingStore] = useState(false);
  const [closeModalVisible, setCloseModalVisible] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>(
    'Unable to sync store dashboard with server. Check your connection and retry.',
  );

  // The wrapper's feed resolves after mount; follow its later values instead of
  // freezing the loading placeholder in local state.
  useEffect(() => {
    setLoadState(initialState);
    setMetrics(initialMetrics);
  }, [initialState, initialMetrics]);

  // Live SLA countdown tick
  useEffect(() => {
    if (loadState !== 'ready' || !metrics.isOpen) return;
    const timer = setInterval(() => {
      setMetrics((prev) => ({
        ...prev,
        activeSlaSecondsRemaining:
          prev.activeSlaSecondsRemaining > 0 ? prev.activeSlaSecondsRemaining - 1 : 0,
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, [loadState, metrics.isOpen]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) {
        const updated = await onRefresh();
        if (updated) setMetrics(updated);
      }
      setLoadState('ready');
    } catch {
      setErrorMessage('Could not refresh merchant metrics. Please try again.');
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const commitStoreToggle = useCallback(
    async (nextOpen: boolean) => {
      setTogglingStore(true);
      try {
        if (onToggleStore) {
          await onToggleStore(nextOpen);
        }
        setMetrics((prev) => ({ ...prev, isOpen: nextOpen }));
      } catch {
        setErrorMessage('Failed to update store open/close status.');
        setLoadState('error');
      } finally {
        setTogglingStore(false);
        setCloseModalVisible(false);
      }
    },
    [onToggleStore],
  );

  const handleStoreSwitchPress = useCallback(
    (nextValue: boolean) => {
      if (!nextValue && metrics.isOpen) {
        setCloseModalVisible(true);
      } else {
        void commitStoreToggle(true);
      }
    },
    [commitStoreToggle, metrics.isOpen],
  );

  const slaUrgency = useMemo(() => {
    if (metrics.activeSlaSecondsRemaining <= 120) return 'critical';
    if (metrics.activeSlaSecondsRemaining <= 300) return 'warning';
    return 'healthy';
  }, [metrics.activeSlaSecondsRemaining]);

  if (loadState === 'loading') {
    return <ScreenSkeleton variant="dashboard" back={false} />;
  }

  if (loadState === 'error') {
    return (
      <ScreenErrorState
        badge={t.mdSyncErrorBadge}
        title={t.mdUnavailable}
        body={errorMessage}
        retryLabel={t.mdRetrySync}
        retryA11yLabel={t.mdRetryA11y}
        onRetry={handleRefresh}
        back={false}
      />
    );
  }

  if (loadState === 'empty') {
    return (
      <ScreenEmptyState
        badge={t.mdEmptyBadge}
        title={t.mdEmptyTitle}
        body={t.mdEmptyBody}
        ctaLabel={t.mdReviewInventory}
        ctaA11yLabel={t.mdCheckInvA11y}
        onCtaPress={onOpenInventory ?? handleRefresh}
        back={false}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {onBackToShopping ? <ScreenBackChip tone="dark" fallback={onBackToShopping} /> : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={BRAND_COLORS.goldenYellow}
          />
        }
      >
        {/* Store Header + Open/Close Toggle */}
        <View style={styles.headerCard}>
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
          <View style={styles.headerLogoTile}>
            <Image
              source={require('../../../assets/zaff-logo-mark.webp')}
              style={styles.headerLogoImage}
              resizeMode="contain"
              accessibilityLabel={t.mdPartnerLogoA11y}
            />
          </View>
          <View style={styles.headerTextCol}>
            <View style={styles.headerTitleRow}>
              <Text style={styles.storeName} numberOfLines={1}>
                {metrics.storeName}
              </Text>
              {metrics.isOpen ? (
                <View style={styles.livePill}>
                  <View style={styles.liveDot} />
                  <Text style={styles.livePillText}>LIVE</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.storeLocality} numberOfLines={1}>
              {metrics.locality}
            </Text>
          </View>

          <View style={styles.toggleWrapper}>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: metrics.isOpen
                    ? BRAND_COLORS.electricGreen
                    : STATUS_COLORS.error,
                },
              ]}
            >
              <Text style={styles.statusPillText}>{metrics.isOpen ? 'OPEN' : 'CLOSED'}</Text>
            </View>
            <View style={styles.switchTouchBox}>
              {togglingStore ? (
                <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
              ) : (
                <Switch
                  value={metrics.isOpen}
                  onValueChange={handleStoreSwitchPress}
                  trackColor={{
                    false: SURFACE_DARK.surface3,
                    true: BRAND_COLORS.electricGreen,
                  }}
                  thumbColor={BRAND_COLORS.pureWhite}
                  accessibilityLabel={t.mdToggleStoreA11y}
                />
              )}
            </View>
          </View>
        </View>

        {/* Plan & trial — what the 5% becomes once a plan is on */}
        <SellerPlanCard storeId={metrics.storeId} onOpen={() => setPlanOpen(true)} />
        {onboardingStatus && onOpenStoreSetup ? (
          <SellerDashboardBanner status={onboardingStatus} onPress={onOpenStoreSetup} />
        ) : null}

        {/* Today ledger (live settlement + order summary) */}
        <MerchantKhataCard />
        <MerchantSettlementCard />

        {/* Today's intelligence (live RPC + demo fallback) */}
        <MerchantInsightsCard />

        {/* Active SLA Timer Banner */}
        <View
          style={[
            styles.slaCard,
            slaUrgency === 'critical' && styles.slaCardCritical,
            slaUrgency === 'warning' && styles.slaCardWarning,
          ]}
        >
          <View style={styles.slaLeft}>
            <Text style={styles.slaEyebrow}>ACTIVE PREP SLA TIMER</Text>
            <Text style={styles.slaSubtext}>
              Target {metrics.targetPrepMinutes} min prep · Customer ETA {metrics.dynamicEtaMin}–
              {metrics.dynamicEtaMax} min
            </Text>
          </View>
          <View style={styles.slaTimerBox}>
            <Text
              style={[
                styles.slaTimerText,
                slaUrgency === 'critical' && { color: STATUS_COLORS.errorBright },
                slaUrgency === 'warning' && { color: STATUS_COLORS.warningBright },
              ]}
            >
              {metrics.isOpen ? formatCountdown(metrics.activeSlaSecondsRemaining) : '--:--'}
            </Text>
            <Text style={styles.slaTimerCaption}>MM:SS</Text>
          </View>
        </View>

        {/* Revenue Card (Paise formatted cleanly) */}
        <View style={styles.revenueCard}>
          <View style={styles.revenueHeader}>
            <Text style={styles.sectionLabel}>TODAY&apos;S GROSS REVENUE</Text>
            <Text style={styles.updatedText}>Updated {metrics.lastUpdatedLabel}</Text>
          </View>
          <Text style={styles.revenueValue}>{formatPaiseToINR(metrics.todayRevenuePaise)}</Text>
          <View style={styles.splitRow}>
            <View style={styles.splitPill}>
              <Text style={styles.splitLabel}>UPI / Online</Text>
              <Text style={styles.splitValue}>{formatPaiseToINR(metrics.upiRevenuePaise)}</Text>
            </View>
            <View style={styles.splitPill}>
              <Text style={styles.splitLabel}>{t.mdCashOnDelivery}</Text>
              <Text style={styles.splitValue}>{formatPaiseToINR(metrics.codRevenuePaise)}</Text>
            </View>
          </View>
        </View>

        {/* Today's Orders Breakdown */}
        <View style={styles.ordersSummaryCard}>
          <View style={styles.ordersHeader}>
            <Text style={styles.sectionLabel}>TODAY&apos;S ORDERS</Text>
            <Text style={styles.totalOrdersBadge}>{metrics.todayOrdersTotal} Total</Text>
          </View>

          <View style={styles.kpiGrid}>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNumber, { color: STATUS_COLORS.warningBright }]}>
                {metrics.pendingOrdersCount}
              </Text>
              <Text style={styles.kpiLabel}>Pending</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNumber, { color: SURFACE_DARK.brandOnDark }]}>
                {metrics.packingOrdersCount}
              </Text>
              <Text style={styles.kpiLabel}>Packing</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNumber, { color: STATUS_COLORS.info }]}>
                {metrics.dispatchedOrdersCount}
              </Text>
              <Text style={styles.kpiLabel}>{t.mdDispatched}</Text>
            </View>
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNumber, { color: BRAND_COLORS.electricGreenLight }]}>
                {metrics.deliveredOrdersCount}
              </Text>
              <Text style={styles.kpiLabel}>{t.mdDelivered}</Text>
            </View>
          </View>
        </View>

        {/* Primary Quick Actions (>=52dp CTAs) */}
        <View style={styles.actionsColumn}>
          <TouchableOpacity
            style={styles.primaryCta}
            onPress={onOpenOrders}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t.mdOpenOrdersA11y}
          >
            <Text style={styles.primaryCtaText}>
              Manage Live Orders ({metrics.pendingOrdersCount} Pending)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryCta}
            onPress={onOpenInventory}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t.mdUpdateStockA11y}
          >
            <Text style={styles.secondaryCtaText}>{t.mdQuickStock}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {planOpen ? (
        <Suspense fallback={null}>
          <SellerPlanSheet
            visible={planOpen}
            storeId={metrics.storeId}
            onClose={() => setPlanOpen(false)}
            onChanged={() => void onRefresh?.()}
          />
        </Suspense>
      ) : null}

      {/* Store Pause / Close Confirmation Modal */}
      <Modal
        visible={closeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCloseModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.mdCloseStoreTitle}</Text>
            <Text style={styles.modalBody}>
              {translateTemplate(
                'Customers in Makrana will not be able to place new orders while your store is closed. You must still fulfill {count} active orders.',
                language,
                { count: metrics.pendingOrdersCount + metrics.packingOrdersCount },
              )}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setCloseModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t.mdKeepOpen}
              >
                <Text style={styles.modalCancelText}>{t.mdKeepOpen}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={() => commitStoreToggle(false)}
                accessibilityRole="button"
                accessibilityLabel={t.mdCloseStore}
              >
                <Text style={styles.modalConfirmText}>{t.mdCloseStore}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export const MerchantDashboardScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);
  const feed = useMerchantDashboard();
  const onboarding = useSellerOnboardingStatus();

  return (
    <MerchantDashboardView
      t={t}
      initialState={feed.loading ? 'loading' : feed.error !== null ? 'error' : 'ready'}
      initialMetrics={feed.metrics}
      onboardingStatus={onboarding}
      onToggleStore={async (nextOpen) => {
        await feed.toggleStore(nextOpen);
        await onboarding.reload();
      }}
      onOpenOrders={() => navigation.navigate('MerchantOrders')}
      onOpenInventory={() => navigation.navigate('MerchantCatalog')}
      onOpenStoreSetup={() => navigation.navigate('MerchantStore')}
      onRefresh={async () => {
        await Promise.all([feed.reload(), onboarding.reload()]);
      }}
      onBackToShopping={
        APP_VARIANT === 'seller'
          ? undefined
          : () => {
              useAppStore.getState().setActivePersona('customer');
              useAppStore.getState().setRole('customer');
              navigation.getParent()?.navigate('HomeTab');
            }
      }
    />
  );
};

export default MerchantDashboardScreen;
