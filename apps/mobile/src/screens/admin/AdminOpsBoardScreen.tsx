import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { useOpsBoard } from '@/features/admin/hooks/useOpsBoard';
import { useVerticalOrders } from '@/features/admin/hooks/useVerticalOrders';
import { VerticalOrderQueue } from '@/features/admin/components/VerticalOrderQueue';
import type { VerticalOrder } from '@/features/admin/verticalOrders';

// Shared with the data layer (features -> screens would be a cycle).
export type {
  AdminLoadState,
  ExceptionSeverity,
  OrderExceptionItem,
  MakranaZoneRules,
  DarkStoreReadiness,
} from '@/features/admin/types';
import type {
  AdminLoadState,
  DarkStoreReadiness,
  ExceptionSeverity,
  MakranaZoneRules,
  OrderExceptionItem,
} from '@/features/admin/types';
import { styles } from './adminOpsBoardStyles';
import { formatPaise } from '@zaff-it/shared/money';

export interface AdminOpsBoardScreenProps {
  initialState?: AdminLoadState;
  initialExceptions?: OrderExceptionItem[];
  initialZoneRules?: MakranaZoneRules;
  initialReadiness?: DarkStoreReadiness;
  onResolveException?: (exceptionId: string) => Promise<void> | void;
  onReassignRider?: (exceptionId: string) => Promise<void> | void;
  onSaveZoneRules?: (rules: MakranaZoneRules) => Promise<void> | void;
  onToggleFeatureFlag?: (
    flag: 'enableDarkStore' | 'enableP1Verticals',
    nextValue: boolean,
  ) => Promise<void> | void;
  /**
   * Laundry + medicine orders waiting on an operator. `null` = not wired (the
   * presentational default), which draws nothing; `[]` = wired and genuinely empty.
   */
  verticalOrders?: VerticalOrder[] | null;
  verticalBusyId?: string | null;
  verticalError?: string | null;
  verticalActionError?: string | null;
  onAdvanceVertical?: (order: VerticalOrder, nextStatus: string) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
}

const EMPTY_RULES: MakranaZoneRules = {
  zoneName: '',
  centerLat: '',
  centerLng: '',
  serviceRadiusKm: '',
  etaMinMinutes: '20',
  etaMaxMinutes: '30',
  baseDeliveryFeePaise: '',
  freeDeliveryThresholdPaise: '',
  surgeMultiplier: '1.0',
};

const EMPTY_READINESS: DarkStoreReadiness = {
  currentDailyOrders: 0,
  targetDailyOrders: 500,
  activeMerchantsCount: 0,
  activeRidersCount: 0,
  enableDarkStore: false,
  enableP1Verticals: false,
};

function formatPaisePreview(paiseStr: string): string {
  const num = Number(paiseStr);
  if (!Number.isFinite(num) || num < 0) return '₹0.00';
  return formatPaise(num);
}

/**
 * Presentational view — prop-driven so the empty/error states stay reachable
 * without a backend.
 */
export const AdminOpsBoardView: React.FC<AdminOpsBoardScreenProps> = ({
  initialState = 'ready',
  initialExceptions = [],
  initialZoneRules = EMPTY_RULES,
  initialReadiness = EMPTY_READINESS,
  verticalOrders = null,
  verticalBusyId = null,
  verticalError = null,
  verticalActionError = null,
  onAdvanceVertical,
  onResolveException,
  onReassignRider,
  onSaveZoneRules,
  onToggleFeatureFlag,
  onRefresh,
}) => {
  const language = useAppStore((s) => s.language);
  /*
   * One dictionary read for the whole console. The supervisor who runs this board at
   * midnight is the same person who reads the ops copy in Marwari; the product nouns
   * (Control Tower, ops board, geofence, surge) stay loanwords because that is what the
   * team calls them out loud.
   */
  const t = getTranslation(language);
  const setRole = useAppStore((s) => s.setRole);
  const [loadState, setLoadState] = useState<AdminLoadState>(initialState);
  const [exceptions, setExceptions] = useState<OrderExceptionItem[]>(initialExceptions);
  const [severityFilter, setSeverityFilter] = useState<'all' | ExceptionSeverity>('all');
  const [zoneRules, setZoneRules] = useState<MakranaZoneRules>(initialZoneRules);
  const [rulesSavedNotice, setRulesSavedNotice] = useState<string | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<DarkStoreReadiness>(initialReadiness);
  const [darkStoreConfirmVisible, setDarkStoreConfirmVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Follow the live board when it resolves after mount. Editing zone rules only
  // changes local state, so a later parent reload remains the sync point.
  useEffect(() => {
    setLoadState(initialState);
    setExceptions(initialExceptions);
    setZoneRules(initialZoneRules);
    setReadiness(initialReadiness);
  }, [initialState, initialExceptions, initialZoneRules, initialReadiness]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) await onRefresh();
      setLoadState('ready');
    } catch {
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const filteredExceptions = useMemo(() => {
    if (severityFilter === 'all') return exceptions;
    return exceptions.filter((e) => e.severity === severityFilter);
  }, [exceptions, severityFilter]);

  const readinessPercent = useMemo(() => {
    const pct = (readiness.currentDailyOrders / Math.max(1, readiness.targetDailyOrders)) * 100;
    return Math.min(100, Math.max(0, Number(pct.toFixed(1))));
  }, [readiness.currentDailyOrders, readiness.targetDailyOrders]);

  const handleResolve = useCallback(
    (id: string) => {
      setExceptions((prev) => prev.filter((item) => item.id !== id));
      if (onResolveException) void onResolveException(id);
    },
    [onResolveException],
  );

  const handleSaveRules = useCallback(() => {
    const minEta = Number(zoneRules.etaMinMinutes);
    const maxEta = Number(zoneRules.etaMaxMinutes);
    const radius = Number(zoneRules.serviceRadiusKm);

    if (!Number.isFinite(radius) || radius <= 0) {
      setRulesError('Service radius must be greater than 0 km.');
      setRulesSavedNotice(null);
      return;
    }
    if (!Number.isFinite(minEta) || !Number.isFinite(maxEta) || minEta < 12 || maxEta < minEta) {
      setRulesError('Dynamic ETA bounds must be >= 12 min and max >= min.');
      setRulesSavedNotice(null);
      return;
    }

    setRulesError(null);
    setRulesSavedNotice(
      onSaveZoneRules
        ? 'Makrana geofence & fee rules saved.'
        : 'Rules not saved — write failed. Retry.',
    );
    if (onSaveZoneRules) void onSaveZoneRules(zoneRules);
  }, [onSaveZoneRules, zoneRules]);

  const handleDarkStoreToggle = useCallback(
    (nextVal: boolean) => {
      if (nextVal && readiness.currentDailyOrders < readiness.targetDailyOrders) {
        setDarkStoreConfirmVisible(true);
        return;
      }
      setReadiness((prev) => ({ ...prev, enableDarkStore: nextVal }));
      if (onToggleFeatureFlag) void onToggleFeatureFlag('enableDarkStore', nextVal);
    },
    [onToggleFeatureFlag, readiness.currentDailyOrders, readiness.targetDailyOrders],
  );

  if (loadState === 'loading') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.skeletonWrap}>
          <View style={styles.skeletonCard} />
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
          <Text style={styles.stateTitle}>{t.opsSyncErrorTitle}</Text>
          <Text style={styles.stateBody}>{t.opsSyncErrorBody}</Text>
          <TouchableOpacity
            style={styles.primaryCta}
            onPress={handleRefresh}
            accessibilityRole="button"
          >
            <Text style={styles.primaryCtaText}>{t.opsRetrySync}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (loadState === 'empty') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.opsNotInitTitle}</Text>
          <Text style={styles.stateBody}>{t.opsNotInitBody}</Text>
          <TouchableOpacity
            style={styles.primaryCta}
            onPress={handleRefresh}
            accessibilityRole="button"
          >
            <Text style={styles.primaryCtaText}>{t.opsReloadTower}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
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
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.topHeader}>
          <Pressable
            onPress={() => setRole('customer')}
            accessibilityRole="button"
            accessibilityLabel={t.opsExitConsoleA11y}
            style={styles.exitConsoleBtn}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={16} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.exitConsoleText}>{t.opsCustomerMode}</Text>
          </Pressable>
          <Text style={styles.eyebrow}>ADMIN CONTROL TOWER</Text>
          <Text style={styles.screenTitle}>{t.opsBoardTitle}</Text>
        </View>

        {/* 1. Dark Store 500 Orders/Day Readiness Meter & Feature Flags */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Dark Store Readiness (500/day Gate)</Text>
            <Text style={styles.readinessPct}>{readinessPercent}%</Text>
          </View>

          <Text style={styles.readinessCount}>
            {readiness.currentDailyOrders} / {readiness.targetDailyOrders} orders/day
          </Text>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${readinessPercent}%` }]} />
          </View>

          <View style={styles.readinessMetaRow}>
            <Text style={styles.metaChip}>{readiness.activeMerchantsCount} Active Merchants</Text>
            <Text style={styles.metaChip}>{readiness.activeRidersCount} Active Riders</Text>
          </View>

          <View style={styles.flagRow}>
            <View style={styles.flagTextCol}>
              <Text style={styles.flagLabel}>enable_dark_store</Text>
              <Text style={styles.flagSub}>
                Unlocks Dark Store & Batch Picker modules (recommended at 500/day)
              </Text>
            </View>
            <View style={styles.switchBox}>
              <Switch
                value={readiness.enableDarkStore}
                onValueChange={handleDarkStoreToggle}
                trackColor={{ false: SURFACE_DARK.surface3, true: BRAND_COLORS.electricGreen }}
                thumbColor={BRAND_COLORS.pureWhite}
                accessibilityLabel={t.opsToggleDarkStoreA11y}
              />
            </View>
          </View>

          <View style={styles.flagRow}>
            <View style={styles.flagTextCol}>
              <Text style={styles.flagLabel}>enable_p1_verticals</Text>
              <Text style={styles.flagSub}>
                Enables Mohalla Group Orders & Request-It reverse bidding
              </Text>
            </View>
            <View style={styles.switchBox}>
              <Switch
                value={readiness.enableP1Verticals}
                onValueChange={(nextVal) => {
                  setReadiness((prev) => ({ ...prev, enableP1Verticals: nextVal }));
                  if (onToggleFeatureFlag) void onToggleFeatureFlag('enableP1Verticals', nextVal);
                }}
                trackColor={{ false: SURFACE_DARK.surface3, true: BRAND_COLORS.electricGreen }}
                thumbColor={BRAND_COLORS.pureWhite}
                accessibilityLabel={t.opsToggleP1A11y}
              />
            </View>
          </View>
        </View>

        {/* 2. Live Order Exception Board */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              Live Order Exceptions ({filteredExceptions.length})
            </Text>
          </View>

          <View style={styles.filterRow}>
            {(['all', 'critical', 'warning'] as const).map((sev) => {
              const selected = severityFilter === sev;
              return (
                <TouchableOpacity
                  key={sev}
                  style={[styles.filterChip, selected && styles.filterChipActive]}
                  onPress={() => setSeverityFilter(sev)}
                  accessibilityRole="button"
                >
                  <Text style={[styles.filterChipText, selected && styles.filterChipTextActive]}>
                    {sev.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {filteredExceptions.length === 0 ? (
            <View style={styles.inlineEmptyBox}>
              <Text style={styles.inlineEmptyText}>{t.opsNoExceptions}</Text>
            </View>
          ) : (
            filteredExceptions.map((exc) => {
              const isCritical = exc.severity === 'critical';
              return (
                <View key={exc.id} style={styles.exceptionCard}>
                  <View style={styles.excHeader}>
                    <Text style={styles.excOrderCode}>
                      #{exc.orderCode} · {exc.type.replace(/_/g, ' ')}
                    </Text>
                    <View
                      style={[
                        styles.sevBadge,
                        {
                          backgroundColor: isCritical
                            ? STATUS_COLORS.errorBgDark
                            : STATUS_COLORS.warningBgDark,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sevBadgeText,
                          {
                            color: isCritical
                              ? STATUS_COLORS.errorBright
                              : STATUS_COLORS.warningBright,
                          },
                        ]}
                      >
                        {exc.elapsedMinutes}m · {exc.severity.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.excLocality}>{exc.locality}</Text>
                  <Text style={styles.excSummary}>{exc.summary}</Text>

                  <View style={styles.excActionRow}>
                    <TouchableOpacity
                      style={styles.excSecondaryBtn}
                      onPress={() => onReassignRider?.(exc.id)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.excSecondaryBtnText}>{t.opsReassignRider}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.excResolveBtn}
                      onPress={() => handleResolve(exc.id)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.excResolveBtnText}>{t.opsMarkResolved}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* 3. Laundry + medicine: orders the operator has to move by hand.
            Before this, `set_laundry_status`/`set_medicine_status` had no caller
            anywhere in the app, so a vertical order sat where it was created. */}
        <VerticalOrderQueue
          title={t.adminVerticalOrders}
          orders={verticalOrders}
          busyId={verticalBusyId}
          error={verticalError}
          actionError={verticalActionError}
          onAdvance={onAdvanceVertical}
        />

        {/* 4. Makrana Geofence & Service Zone Rules Editor */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{t.opsGeofenceTitle}</Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>{t.opsZoneName}</Text>
            <TextInput
              style={styles.textInput}
              value={zoneRules.zoneName}
              onChangeText={(val) => setZoneRules((p) => ({ ...p, zoneName: val }))}
            />
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>{t.opsCenterLat}</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.centerLat}
                keyboardType="decimal-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, centerLat: val }))}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>{t.opsCenterLng}</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.centerLng}
                keyboardType="decimal-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, centerLng: val }))}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>Radius (km)</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.serviceRadiusKm}
                keyboardType="decimal-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, serviceRadiusKm: val }))}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>{t.opsSurgeMultiplier}</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.surgeMultiplier}
                keyboardType="decimal-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, surgeMultiplier: val }))}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>Dynamic ETA Min (min)</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.etaMinMinutes}
                keyboardType="number-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, etaMinMinutes: val }))}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>Dynamic ETA Max (min)</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.etaMaxMinutes}
                keyboardType="number-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, etaMaxMinutes: val }))}
              />
            </View>
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>
                Base Fee (paise · {formatPaisePreview(zoneRules.baseDeliveryFeePaise)})
              </Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.baseDeliveryFeePaise}
                keyboardType="number-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, baseDeliveryFeePaise: val }))}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>
                Free Above (paise · {formatPaisePreview(zoneRules.freeDeliveryThresholdPaise)})
              </Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.freeDeliveryThresholdPaise}
                keyboardType="number-pad"
                onChangeText={(val) =>
                  setZoneRules((p) => ({ ...p, freeDeliveryThresholdPaise: val }))
                }
              />
            </View>
          </View>

          {rulesError ? <Text style={styles.errorText}>{rulesError}</Text> : null}
          {rulesSavedNotice ? <Text style={styles.savedText}>{rulesSavedNotice}</Text> : null}

          <TouchableOpacity
            style={styles.primaryCta}
            onPress={handleSaveRules}
            accessibilityRole="button"
          >
            <Text style={styles.primaryCtaText}>{t.opsSaveZoneRules}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Dark Store Early Activation Guard Modal */}
      <Modal
        visible={darkStoreConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDarkStoreConfirmVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Below 500 Orders/Day Threshold</Text>
            <Text style={styles.modalBody}>
              {translateTemplate(
                'Makrana is currently at {count} orders/day (target: 500/day). Are you sure you want to force-enable Dark Store mode early?',
                language,
                { count: readiness.currentDailyOrders },
              )}
            </Text>
            <View style={styles.excActionRow}>
              <TouchableOpacity
                style={styles.excSecondaryBtn}
                onPress={() => setDarkStoreConfirmVisible(false)}
                accessibilityRole="button"
              >
                <Text style={styles.excSecondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.excResolveBtn}
                onPress={() => {
                  setReadiness((prev) => ({ ...prev, enableDarkStore: true }));
                  if (onToggleFeatureFlag) void onToggleFeatureFlag('enableDarkStore', true);
                  setDarkStoreConfirmVisible(false);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.excResolveBtnText}>{t.opsEnableFlag}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};
/**
 * The screen the admin tab mounts.
 *
 * `AdminOpsBoardView` renders whatever board it is handed. Nothing handed it
 * one, so the Makrana control tower showed two invented incidents (MKR-1038,
 * MKR-1035), an invented polygon, and "342 of 500 orders" — and told the
 * operator that saving rules was local-only. An ops console that invents its
 * own incidents trains the operator to ignore the list, which is how a real
 * SLA breach gets missed.
 */
export const AdminOpsBoardScreen: React.FC = () => {
  const board = useOpsBoard();
  const verticals = useVerticalOrders();

  return (
    <AdminOpsBoardView
      initialState={
        board.loading
          ? 'loading'
          : board.error !== null
            ? 'error'
            : board.data.zoneId === null
              ? 'empty'
              : 'ready'
      }
      initialExceptions={board.data.exceptions}
      initialZoneRules={board.data.zoneRules}
      initialReadiness={board.data.readiness}
      onSaveZoneRules={async (rules) => {
        await board.saveZoneRules(rules);
      }}
      onToggleFeatureFlag={async (flag, next) => {
        await board.toggleFlag(flag, next);
      }}
      /* The read lives in the hook, so this list is whatever the last load or
       * reload returned — no local copy to fall out of step. An error is passed
       * through separately so the section can say "could not load" instead of
       * drawing a calm empty queue. */
      verticalOrders={verticals.orders}
      verticalBusyId={verticals.busyId}
      verticalError={verticals.error}
      verticalActionError={verticals.actionError}
      onAdvanceVertical={async (order, nextStatus) => {
        await verticals.advance(order, nextStatus);
      }}
      onRefresh={async () => {
        await Promise.all([board.reload(), verticals.reload()]);
      }}
    />
  );
};

export default AdminOpsBoardScreen;
