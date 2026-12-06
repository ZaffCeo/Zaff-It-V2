import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { DemoDataBanner, ScreenBackChip } from '@/components/Chrome';
import { isSupabaseConfigured, supabase } from '@/services/supabase';

export type AdminLoadState = 'ready' | 'loading' | 'empty' | 'error';
export type ExceptionSeverity = 'critical' | 'warning';

export interface OrderExceptionItem {
  id: string;
  orderCode: string;
  type: 'SLA_BREACH' | 'RIDER_UNASSIGNED' | 'MERCHANT_REJECT' | 'COD_DISCREPANCY';
  severity: ExceptionSeverity;
  locality: string;
  elapsedMinutes: number;
  summary: string;
}

export interface MakranaZoneRules {
  zoneName: string;
  centerLat: string;
  centerLng: string;
  serviceRadiusKm: string;
  etaMinMinutes: string;
  etaMaxMinutes: string;
  baseDeliveryFeePaise: string;
  freeDeliveryThresholdPaise: string;
  surgeMultiplier: string;
}

export interface DarkStoreReadiness {
  currentDailyOrders: number;
  targetDailyOrders: number; // 500 orders/day trigger
  activeMerchantsCount: number;
  activeRidersCount: number;
  enableDarkStore: boolean;
  enableP1Verticals: boolean;
}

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
    nextValue: boolean
  ) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
}

const DEFAULT_EXCEPTIONS: OrderExceptionItem[] = [
  {
    id: 'exc_01',
    orderCode: 'MKR-1038',
    type: 'RIDER_UNASSIGNED',
    severity: 'critical',
    locality: 'Jain Nagar, Makrana',
    elapsedMinutes: 8,
    summary: 'No rider accepted offer after 2 broadcast rounds.',
  },
  {
    id: 'exc_02',
    orderCode: 'MKR-1035',
    type: 'SLA_BREACH',
    severity: 'warning',
    locality: 'Station Road, Makrana',
    elapsedMinutes: 16,
    summary: 'Merchant prep exceeded 12m target SLA.',
  },
];

const DEFAULT_ZONE_RULES: MakranaZoneRules = {
  zoneName: 'Makrana Pilot Polygon v1',
  centerLat: '27.0418',
  centerLng: '74.7186',
  serviceRadiusKm: '4.5',
  etaMinMinutes: '20',
  etaMaxMinutes: '30',
  baseDeliveryFeePaise: '2500',
  freeDeliveryThresholdPaise: '19900',
  surgeMultiplier: '1.0',
};

const DEFAULT_READINESS: DarkStoreReadiness = {
  currentDailyOrders: 342,
  targetDailyOrders: 500,
  activeMerchantsCount: 28,
  activeRidersCount: 19,
  enableDarkStore: false,
  enableP1Verticals: false,
};

function formatPaisePreview(paiseStr: string): string {
  const num = Number(paiseStr);
  if (!Number.isFinite(num) || num < 0) return '₹0.00';
  const rupees = num / 100;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(rupees);
  } catch {
    return `₹${rupees.toFixed(2)}`;
  }
}

export const AdminOpsBoardScreen: React.FC<AdminOpsBoardScreenProps> = ({
  initialState = 'ready',
  initialExceptions = DEFAULT_EXCEPTIONS,
  initialZoneRules = DEFAULT_ZONE_RULES,
  initialReadiness = DEFAULT_READINESS,
  onResolveException,
  onReassignRider,
  onSaveZoneRules,
  onToggleFeatureFlag,
  onRefresh,
}) => {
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
  const [live, setLive] = useState(false);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [flagError, setFlagError] = useState<string | null>(null);
  const [savingRules, setSavingRules] = useState(false);

  /**
   * Control-tower truth: get_dark_store_readiness_metrics() for volume/gate,
   * feature_flags for the two rollout switches, service_zones for the Makrana
   * geofence/fee profile. Exception feed has no server table yet, so it stays
   * sample data and the banner says so.
   */
  const loadLive = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.user) return; // no admin session -> keep defaults

      const { data: metrics, error: metricsError } = await supabase.rpc(
        'get_dark_store_readiness_metrics'
      );
      if (metricsError) return;
      const m = (metrics ?? {}) as {
        orders_last_24h?: number;
        dark_store_daily_order_threshold?: number;
        dark_store_enabled?: boolean;
      };
      setReadiness((prev) => ({
        ...prev,
        currentDailyOrders: m.orders_last_24h ?? 0,
        targetDailyOrders: m.dark_store_daily_order_threshold ?? prev.targetDailyOrders,
        enableDarkStore: Boolean(m.dark_store_enabled),
      }));

      const { data: flags } = await supabase
        .from('feature_flags')
        .select('key, is_enabled')
        .in('key', ['dark_store_enabled', 'enable_p1_verticals']);
      if (flags) {
        const flagMap = new Map(
          (flags as { key: string; is_enabled: boolean }[]).map((f) => [f.key, f.is_enabled])
        );
        setReadiness((prev) => ({
          ...prev,
          enableDarkStore: flagMap.get('dark_store_enabled') ?? prev.enableDarkStore,
          enableP1Verticals: flagMap.get('enable_p1_verticals') ?? false,
        }));
      }

      const [{ data: zoneRow }, { data: storeRows }, { data: riderRows }] = await Promise.all([
        supabase
          .from('service_zones')
          .select(
            'id, name, center_lat, center_lng, radius_meters, base_delivery_fee_paise, free_delivery_threshold_paise'
          )
          .eq('is_active', true)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle(),
        supabase.from('stores').select('merchant_id').eq('is_active', true),
        supabase
          .from('rider_locations')
          .select('rider_id')
          .gte('recorded_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
          .limit(500),
      ]);

      const zone = zoneRow as
        | {
            id: string;
            name: string;
            center_lat: number;
            center_lng: number;
            radius_meters: number;
            base_delivery_fee_paise: number;
            free_delivery_threshold_paise: number;
          }
        | null;
      if (zone) {
        setZoneId(zone.id);
        setZoneRules((prev) => ({
          ...prev,
          zoneName: zone.name,
          centerLat: String(zone.center_lat),
          centerLng: String(zone.center_lng),
          serviceRadiusKm: (zone.radius_meters / 1000).toFixed(1),
          baseDeliveryFeePaise: String(zone.base_delivery_fee_paise),
          freeDeliveryThresholdPaise: String(zone.free_delivery_threshold_paise),
        }));
      }

      const merchants = new Set(
        (storeRows ?? []).map((s) => (s as { merchant_id: string }).merchant_id)
      ).size;
      const riders = new Set(
        (riderRows ?? []).map((r) => (r as { rider_id: string }).rider_id)
      ).size;
      setReadiness((prev) => ({
        ...prev,
        activeMerchantsCount: merchants,
        activeRidersCount: riders,
      }));
      setLive(true);
    } catch {
      // keep the defaults; the banner already discloses sample data
    }
  }, []);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) await onRefresh();
      await loadLive();
      setLoadState('ready');
    } catch {
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [loadLive, onRefresh]);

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
    [onResolveException]
  );

  const handleSaveRules = useCallback(async () => {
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

    const lat = Number(zoneRules.centerLat);
    const lng = Number(zoneRules.centerLng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setRulesError('Center latitude must be between -90 and 90.');
      setRulesSavedNotice(null);
      return;
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setRulesError('Center longitude must be between -180 and 180.');
      setRulesSavedNotice(null);
      return;
    }

    setRulesError(null);
    if (onSaveZoneRules) void onSaveZoneRules(zoneRules);

    if (!live || !zoneId) {
      // No admin session yet: apply locally and say so.
      setRulesSavedNotice('Demo mode — rules applied locally only; sign in as admin to save.');
      return;
    }

    setSavingRules(true);
    const { error } = await supabase
      .from('service_zones')
      .update({
        name: zoneRules.zoneName,
        center_lat: lat,
        center_lng: lng,
        radius_meters: Math.round(radius * 1000),
        base_delivery_fee_paise: Math.round(Number(zoneRules.baseDeliveryFeePaise)),
        free_delivery_threshold_paise: Math.round(
          Number(zoneRules.freeDeliveryThresholdPaise)
        ),
        updated_at: new Date().toISOString(),
      })
      .eq('id', zoneId);
    setSavingRules(false);

    if (error) {
      setRulesSavedNotice(null);
      setRulesError(`Could not save zone rules: ${error.message}`);
      return;
    }
    setRulesSavedNotice('Makrana geofence, radius & delivery fees saved.');
  }, [live, onSaveZoneRules, zoneId, zoneRules]);

  /**
   * Flip a rollout flag: optimistic locally, then persisted to feature_flags
   * (admin-write RLS) when a real admin session is loaded. A failed write is
   * rolled back instead of leaving the board lying about server state.
   */
  const applyFlag = useCallback(
    async (flag: 'enableDarkStore' | 'enableP1Verticals', nextVal: boolean) => {
      setFlagError(null);
      setReadiness((prev) => ({ ...prev, [flag]: nextVal }));
      if (onToggleFeatureFlag) void onToggleFeatureFlag(flag, nextVal);
      if (!live) return; // demo mode: local only

      const key = flag === 'enableDarkStore' ? 'dark_store_enabled' : 'enable_p1_verticals';
      const { data: sessionData } = await supabase.auth.getSession();
      const { error } = await supabase.from('feature_flags').upsert(
        {
          key,
          is_enabled: nextVal,
          updated_by: sessionData.session?.user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
      if (error) {
        setReadiness((prev) => ({ ...prev, [flag]: !nextVal }));
        setFlagError(`Could not save ${key}: ${error.message}`);
      }
    },
    [live, onToggleFeatureFlag]
  );

  const handleDarkStoreToggle = useCallback(
    (nextVal: boolean) => {
      if (nextVal && readiness.currentDailyOrders < readiness.targetDailyOrders) {
        setDarkStoreConfirmVisible(true);
        return;
      }
      void applyFlag('enableDarkStore', nextVal);
    },
    [applyFlag, readiness.currentDailyOrders, readiness.targetDailyOrders]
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
          <Text style={styles.stateTitle}>Control Tower Sync Error</Text>
          <Text style={styles.stateBody}>
            Unable to load live Makrana ops board, geofence rules, or feature flags.
          </Text>
          <TouchableOpacity style={styles.primaryCta} onPress={handleRefresh} accessibilityRole="button">
            <Text style={styles.primaryCtaText}>Retry Ops Sync</Text>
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
          <Text style={styles.stateTitle}>Ops Board Not Initialized</Text>
          <Text style={styles.stateBody}>
            Configure the Makrana service polygon and merchant zones to start monitoring.
          </Text>
          <TouchableOpacity style={styles.primaryCta} onPress={handleRefresh} accessibilityRole="button">
            <Text style={styles.primaryCtaText}>Reload Control Tower</Text>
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
        <DemoDataBanner
          note={
            live
              ? 'Exceptions are sample data; readiness, flags and zone fees are live'
              : 'Demo data — no admin session, so every value here is local'
          }
        />
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.topHeader}>
          <Pressable
            onPress={() => setRole('customer')}
            accessibilityRole="button"
            accessibilityLabel="Exit admin console, back to customer mode"
            style={styles.exitConsoleBtn}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={16} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.exitConsoleText}>Customer Mode</Text>
          </Pressable>
          <Text style={styles.eyebrow}>ADMIN CONTROL TOWER</Text>
          <Text style={styles.screenTitle}>Makrana Live Ops Board</Text>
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
            <Text style={styles.metaChip}>
              {readiness.activeMerchantsCount} Active Merchants
            </Text>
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
                accessibilityLabel="Toggle enable_dark_store feature flag"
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
                  void applyFlag('enableP1Verticals', nextVal);
                }}
                trackColor={{ false: SURFACE_DARK.surface3, true: BRAND_COLORS.electricGreen }}
                thumbColor={BRAND_COLORS.pureWhite}
                accessibilityLabel="Toggle enable_p1_verticals feature flag"
              />
            </View>
          </View>
          {flagError ? <Text style={styles.errorText}>{flagError}</Text> : null}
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
              <Text style={styles.inlineEmptyText}>
                No active exceptions in this filter. Operations are running smoothly.
              </Text>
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
                      <Text style={styles.excSecondaryBtnText}>Reassign Rider</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.excResolveBtn}
                      onPress={() => handleResolve(exc.id)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.excResolveBtnText}>Mark Resolved</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* 3. Makrana Geofence & Service Zone Rules Editor */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Makrana Geofence & Zone Rules</Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>Service Zone Name</Text>
            <TextInput
              style={styles.textInput}
              value={zoneRules.zoneName}
              onChangeText={(val) => setZoneRules((p) => ({ ...p, zoneName: val }))}
            />
          </View>

          <View style={styles.twoColRow}>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>Center Lat</Text>
              <TextInput
                style={styles.textInput}
                value={zoneRules.centerLat}
                keyboardType="decimal-pad"
                onChangeText={(val) => setZoneRules((p) => ({ ...p, centerLat: val }))}
              />
            </View>
            <View style={styles.halfCol}>
              <Text style={styles.inputLabel}>Center Lng</Text>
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
              <Text style={styles.inputLabel}>Surge Multiplier</Text>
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

          <Text style={styles.ruleFootnote}>
            Dynamic ETA bounds & surge multiplier are display-only — no server column yet.
          </Text>

          {rulesError ? <Text style={styles.errorText}>{rulesError}</Text> : null}
          {rulesSavedNotice ? <Text style={styles.savedText}>{rulesSavedNotice}</Text> : null}

          <TouchableOpacity
            style={styles.primaryCta}
            onPress={() => void handleSaveRules()}
            disabled={savingRules}
            accessibilityRole="button"
          >
            <Text style={styles.primaryCtaText}>
              {savingRules ? 'Saving…' : 'Save Makrana Zone Rules'}
            </Text>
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
              Makrana is currently at {readiness.currentDailyOrders} orders/day (target: 500/day).
              Are you sure you want to force-enable Dark Store mode early?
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
                  void applyFlag('enableDarkStore', true);
                  setDarkStoreConfirmVisible(false);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.excResolveBtnText}>Enable Flag</Text>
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
  container: { padding: SPACING.screenPadding, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  topHeader: { gap: SPACING.xxs },
  exitConsoleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    marginBottom: SPACING.xs,
  },
  exitConsoleText: {
    ...TYPOGRAPHY.labelMd,
    color: BRAND_COLORS.goldenYellow,
  },
  eyebrow: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.goldenYellow, letterSpacing: 0.8 },
  screenTitle: { ...TYPOGRAPHY.headlineLg, color: SURFACE_DARK.textPrimary },
  sectionCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  readinessPct: {
    ...TYPOGRAPHY.headlineMd,
    color: BRAND_COLORS.goldenYellow,
    fontVariant: ['tabular-nums'],
  },
  readinessCount: {
    ...TYPOGRAPHY.bodyMd,
    color: SURFACE_DARK.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 12,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
  },
  readinessMetaRow: { flexDirection: 'row', gap: SPACING.sm },
  metaChip: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textSecondary,
    backgroundColor: SURFACE_DARK.surface2,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  flagTextCol: { flex: 1, gap: SPACING.xxs },
  flagLabel: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  flagSub: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  switchBox: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { flexDirection: 'row', gap: SPACING.sm },
  filterChip: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: { backgroundColor: BRAND_COLORS.goldenYellow },
  filterChipText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textSecondary },
  filterChipTextActive: { color: SURFACE_DARK.onPrimary },
  inlineEmptyBox: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  inlineEmptyText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  exceptionCard: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    gap: SPACING.sm,
  },
  excHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  excOrderCode: {
    ...TYPOGRAPHY.labelLg,
    color: SURFACE_DARK.textPrimary,
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  sevBadge: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: RADII.sm },
  sevBadgeText: { ...TYPOGRAPHY.captionMin },
  excLocality: { ...TYPOGRAPHY.bodySm, color: BRAND_COLORS.goldenYellow },
  excSummary: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  excActionRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  excSecondaryBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excSecondaryBtnText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary },
  excResolveBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excResolveBtnText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.onSuccess },
  fieldGroup: { gap: SPACING.xs },
  twoColRow: { flexDirection: 'row', gap: SPACING.md },
  halfCol: { flex: 1, gap: SPACING.xs },
  inputLabel: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textSecondary },
  textInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.bodyMd,
    fontVariant: ['tabular-nums'],
  },
  errorText: { ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright },
  ruleFootnote: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  savedText: { ...TYPOGRAPHY.bodySm, color: BRAND_COLORS.electricGreenLight },
  primaryCta: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  primaryCtaText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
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
  skeletonCard: { height: 180, borderRadius: RADII.lg, backgroundColor: SURFACE_DARK.surface2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    backgroundColor: SURFACE_DARK.surface3,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modalTitle: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary },
  modalBody: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
});

export default AdminOpsBoardScreen;
