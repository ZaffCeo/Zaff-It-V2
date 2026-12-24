import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { useRiderKyc } from '@/features/rider/hooks/useRiderKyc';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { styles } from './RiderShiftKycScreenStyles';

// Shared with the data layer (features -> screens would be a cycle).
export type { KycLoadState, DocVerifyStatus, RiderKycProfile } from '@/features/rider/kyc-types';
import type { KycLoadState, RiderKycProfile } from '@/features/rider/kyc-types';
import { formatPaise } from '@zaff-it/shared/money';

export interface RiderShiftKycScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: KycLoadState;
  initialProfile?: RiderKycProfile;
  onCaptureSelfie?: () => Promise<{ verified: boolean; timestamp: string }> | void;
  onGoOnline?: () => Promise<void> | void;
  onRefresh?: () => Promise<RiderKycProfile | void> | void;
}

const EMPTY_PROFILE: RiderKycProfile = {
  riderId: '',
  riderName: '',
  vehicleNumber: '',
  zoneName: 'Makrana Zone',
  documents: [],
  shiftSelfieVerified: false,
  shiftSelfieTimestamp: null,
  isOnline: false,
};

/**
 * RiderEarningsCard — live payout summary from my_rider_earnings() (032 W-Rider).
 * Shows today/week/total payout, pending COD and overdue flag. Real RPC, no fake data.
 */
type EarningsState = {
  todayPaise: number | null;
  weekPaise: number | null;
  totalPaise: number | null;
  pendingCodPaise: number | null;
  todayTasks: number | null;
  overdue: boolean;
  load: 'idle' | 'loading' | 'error';
};

const rupees = (paise: number | null): string =>
  paise === null ? '—' : formatPaise(paise, { fixed: true });

const RiderEarningsCard: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const [state, setState] = useState<EarningsState>({
    todayPaise: null,
    weekPaise: null,
    totalPaise: null,
    pendingCodPaise: null,
    todayTasks: null,
    overdue: false,
    load: 'idle',
  });

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    setState((s) => ({ ...s, load: 'loading' }));
    void (async () => {
      try {
        const { data, error } = await withTimeout(supabase.rpc('my_rider_earnings')).catch(() => ({
          data: null,
          error: new Error('timeout'),
        }));
        if (error !== null || data === null || typeof data !== 'object') {
          setState((s) => ({ ...s, load: 'error' }));
          return;
        }
        const d = data as Record<string, unknown>;
        setState({
          todayPaise: Number(d.today_payout_paise ?? 0),
          weekPaise: Number(d.week_payout_paise ?? 0),
          totalPaise: Number(d.total_payout_paise ?? 0),
          pendingCodPaise: Number(d.pending_cod_paise ?? 0),
          todayTasks: Number(d.today_tasks ?? 0),
          overdue: d.overdue_cod === true,
          load: 'idle',
        });
      } catch {
        setState((s) => ({ ...s, load: 'error' }));
      }
    })();
  }, []);

  return (
    <View style={earningsStyles.card}>
      <View style={earningsStyles.topRow}>
        <Text style={earningsStyles.title}>EARNINGS TODAY</Text>
        {state.overdue ? (
          <View style={earningsStyles.overdueChip}>
            <Text style={earningsStyles.overdueText}>COD DEPOSIT DUE</Text>
          </View>
        ) : null}
      </View>
      {state.load === 'loading' ? (
        <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
      ) : state.load === 'error' ? (
        <Text style={earningsStyles.meta}>Earnings are not live — refresh duty to retry.</Text>
      ) : (
        <>
          <View style={earningsStyles.statRow}>
            <View style={earningsStyles.stat}>
              <Text style={earningsStyles.statValue}>{rupees(state.todayPaise)}</Text>
              <Text style={earningsStyles.statLabel}>
                {translateTemplate('aaj · {count} drops', language, {
                  count: state.todayTasks ?? 0,
                })}
              </Text>
            </View>
            <View style={earningsStyles.stat}>
              <Text style={earningsStyles.statValue}>{rupees(state.weekPaise)}</Text>
              <Text style={earningsStyles.statLabel}>
                {translateTemplate('this week', language, {})}
              </Text>
            </View>
            <View style={earningsStyles.stat}>
              <Text style={earningsStyles.statValue}>{rupees(state.totalPaise)}</Text>
              <Text style={earningsStyles.statLabel}>total</Text>
            </View>
            <View style={earningsStyles.stat}>
              <Text
                style={[
                  earningsStyles.statValue,
                  {
                    color: state.overdue ? STATUS_COLORS.warningBright : BRAND_COLORS.goldenYellow,
                  },
                ]}
              >
                {rupees(state.pendingCodPaise)}
              </Text>
              <Text style={earningsStyles.statLabel}>pending COD</Text>
            </View>
          </View>
          <Text style={earningsStyles.meta}>
            Distance-tier payout: ₹8 / ₹12 / ₹16 / ₹20 per drop + escalation bonus.
          </Text>
        </>
      )}
    </View>
  );
};

const earningsStyles = StyleSheet.create({
  card: {
    backgroundColor: brandAlpha(0.08),
    borderColor: brandAlpha(0.45),
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    gap: SPACING.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.brandOnDark,
    fontWeight: '900',
  },
  overdueChip: {
    backgroundColor: STATUS_COLORS.warningBgDark,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  overdueText: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 11,
    color: STATUS_COLORS.warningBright,
    fontWeight: '900',
  },
  statRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 1,
  },
  statValue: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.brandOnDark,
    fontWeight: '900',
  },
  statLabel: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 11,
    color: SURFACE_DARK.textMuted,
  },
  meta: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
  },
});

/**
 * Presentational view — prop-driven so the pending/rejected/verified states
 * stay reachable without a backend.
 */
export const RiderShiftKycView: React.FC<RiderShiftKycScreenProps> = ({
  t,
  initialState = 'ready',
  initialProfile = EMPTY_PROFILE,
  onCaptureSelfie,
  onGoOnline,
  onRefresh,
}) => {
  const navigation = useNavigation<any>();
  const [loadState, setLoadState] = useState<KycLoadState>(initialState);
  const [profile, setProfile] = useState<RiderKycProfile>(initialProfile);
  const [refreshing, setRefreshing] = useState(false);
  const [capturingSelfie, setCapturingSelfie] = useState(false);
  const [goingOnline, setGoingOnline] = useState(false);

  // Follow the KYC feed when it resolves after mount instead of freezing the
  // initial loading profile in local state.
  useEffect(() => {
    setLoadState(initialState);
    setProfile(initialProfile);
  }, [initialState, initialProfile]);

  const allDocsVerified = useMemo(
    () => profile.documents.length > 0 && profile.documents.every((d) => d.status === 'verified'),
    [profile.documents],
  );

  const canGoOnline = allDocsVerified && profile.shiftSelfieVerified;

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) {
        const updated = await onRefresh();
        if (updated) setProfile(updated);
      }
      setLoadState('ready');
    } catch {
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const handleSelfieGate = useCallback(async () => {
    setCapturingSelfie(true);
    try {
      if (onCaptureSelfie) {
        const res = await onCaptureSelfie();
        if (res) {
          setProfile((prev) => ({
            ...prev,
            shiftSelfieVerified: res.verified,
            shiftSelfieTimestamp: res.timestamp,
          }));
          return;
        }
      }
      const nowLabel = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      });
      setProfile((prev) => ({
        ...prev,
        shiftSelfieVerified: true,
        shiftSelfieTimestamp: `Verified today at ${nowLabel}`,
      }));
    } catch {
      setLoadState('error');
    } finally {
      setCapturingSelfie(false);
    }
  }, [onCaptureSelfie]);

  const handleGoOnline = useCallback(async () => {
    if (!canGoOnline) return;
    setGoingOnline(true);
    try {
      if (onGoOnline) await onGoOnline();
      setProfile((prev) => ({ ...prev, isOnline: true }));
    } catch {
      setLoadState('error');
    } finally {
      setGoingOnline(false);
    }
  }, [canGoOnline, onGoOnline]);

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
          <Text style={styles.stateTitle}>KYC Verification Unavailable</Text>
          <Text style={styles.stateBody}>
            Unable to load rider KYC profile or selfie check service. Check network and retry.
          </Text>
          <TouchableOpacity
            style={styles.riderPrimaryBtn}
            onPress={handleRefresh}
            accessibilityRole="button"
          >
            <Text style={styles.riderPrimaryBtnText}>{t.rkRetryVerification}</Text>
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
          <Text style={styles.stateTitle}>{t.rkNoKycDocs}</Text>
          <Text style={styles.stateBody}>
            Complete your Rider onboarding documents (DL, RC, Aadhaar, UPI) to unlock shifts.
          </Text>
          <TouchableOpacity
            style={styles.riderPrimaryBtn}
            onPress={handleRefresh}
            accessibilityRole="button"
          >
            <Text style={styles.riderPrimaryBtnText}>{t.rkRefreshKyc}</Text>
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
        {/* Rider Identity Header */}
        <View style={styles.headerCard}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t.rkBackToDuty}
            style={styles.backChip}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={18} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <Text style={styles.eyebrow}>RIDER SHIFT & KYC GATE</Text>
          <Text style={styles.riderName}>{profile.riderName}</Text>
          <Text style={styles.riderMeta}>
            {profile.vehicleNumber} · {profile.zoneName}
          </Text>
        </View>

        {/* Live earnings (032 W-Rider payouts) */}
        <RiderEarningsCard />

        {/* KYC Documents Checklist */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>1. KYC Verification Status</Text>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: allDocsVerified
                    ? STATUS_COLORS.successBgDark
                    : STATUS_COLORS.warningBgDark,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color: allDocsVerified
                      ? BRAND_COLORS.electricGreenLight
                      : STATUS_COLORS.warningBright,
                  },
                ]}
              >
                {allDocsVerified ? 'ALL VERIFIED' : 'ACTION NEEDED'}
              </Text>
            </View>
          </View>

          {profile.documents.map((doc) => {
            const isVerified = doc.status === 'verified';
            const isRejected = doc.status === 'rejected';
            return (
              <View key={doc.id} style={styles.docRow}>
                <View style={styles.docInfo}>
                  <Text style={styles.docLabel}>{doc.label}</Text>
                  <Text style={styles.docDetail}>{doc.detail}</Text>
                </View>
                <View
                  style={[
                    styles.docPill,
                    {
                      backgroundColor: isVerified
                        ? STATUS_COLORS.successBgDark
                        : isRejected
                          ? STATUS_COLORS.errorBgDark
                          : STATUS_COLORS.warningBgDark,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.docPillText,
                      {
                        color: isVerified
                          ? BRAND_COLORS.electricGreenLight
                          : isRejected
                            ? STATUS_COLORS.errorBright
                            : STATUS_COLORS.warningBright,
                      },
                    ]}
                  >
                    {doc.status.toUpperCase()}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Shift Selfie Gate */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>2. Live Shift Selfie Gate</Text>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: profile.shiftSelfieVerified
                    ? STATUS_COLORS.successBgDark
                    : BRAND_COLORS.goldenYellowGlow,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color: profile.shiftSelfieVerified
                      ? BRAND_COLORS.electricGreenLight
                      : BRAND_COLORS.goldenYellow,
                  },
                ]}
              >
                {profile.shiftSelfieVerified ? 'SELFIE PASSED' : 'REQUIRED'}
              </Text>
            </View>
          </View>

          <Text style={styles.gateDescription}>
            A live selfie with helmet/vest check is mandatory once per shift before going online.
          </Text>

          {profile.shiftSelfieTimestamp ? (
            <View style={styles.selfieVerifiedBox}>
              <Text style={styles.selfieVerifiedText}>{profile.shiftSelfieTimestamp}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.selfieCta, profile.shiftSelfieVerified && styles.selfieCtaRetake]}
            onPress={handleSelfieGate}
            disabled={capturingSelfie}
            accessibilityRole="button"
            accessibilityLabel={t.rkCaptureSelfie}
          >
            {capturingSelfie ? (
              <ActivityIndicator
                color={
                  profile.shiftSelfieVerified ? SURFACE_DARK.textPrimary : SURFACE_DARK.onPrimary
                }
              />
            ) : (
              <Text
                style={[
                  styles.selfieCtaText,
                  profile.shiftSelfieVerified && styles.selfieCtaRetakeText,
                ]}
              >
                {profile.shiftSelfieVerified ? 'Retake Shift Selfie' : 'Capture Live Shift Selfie'}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Go Online Gate CTA (56dp) */}
        <View style={styles.gateFooter}>
          {!canGoOnline && <Text style={styles.gateWarningText}>{t.rkKycUnlockBody}</Text>}
          <TouchableOpacity
            style={[
              styles.goOnlineBtn,
              !canGoOnline && styles.goOnlineBtnLocked,
              profile.isOnline && styles.goOnlineBtnActive,
            ]}
            onPress={handleGoOnline}
            disabled={!canGoOnline || goingOnline || profile.isOnline}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canGoOnline }}
          >
            {goingOnline ? (
              <ActivityIndicator color={SURFACE_DARK.onSuccess} />
            ) : (
              <Text style={styles.goOnlineBtnText}>
                {profile.isOnline
                  ? 'ONLINE — READY FOR DISPATCH'
                  : canGoOnline
                    ? 'Go Online for Shift'
                    : 'Locked Until Selfie Verified'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/**
 * The screen: wires the live rider feed into the view.
 *
 * `RiderShiftKycView` gates "go online" on verified documents and a shift
 * selfie. Its fallback profile used to be `DEFAULT_PROFILE` — Imran Ansari, four
 * green documents — so `allDocsVerified` was always true and the gate reduced to
 * a selfie checkbox. A rider with no submitted documents could go online and
 * carry cash. That is why the view takes the profile as a prop and this wrapper
 * passes only what the database returned.
 */
export const RiderShiftKycScreen: React.FC = () => {
  const t = getTranslation(useAppStore((st) => st.language));
  const feed = useRiderKyc();

  return (
    <RiderShiftKycView
      t={t}
      initialState={
        feed.loading
          ? 'loading'
          : feed.error !== null
            ? 'error'
            : feed.profile.documents.length === 0
              ? 'empty'
              : 'ready'
      }
      initialProfile={feed.profile}
      onCaptureSelfie={async () => {
        const res = await feed.captureSelfie();
        return res ?? { verified: false, timestamp: new Date().toISOString() };
      }}
      onGoOnline={async () => {
        await feed.goOnline();
      }}
      onRefresh={async () => {
        await feed.reload();
      }}
    />
  );
};

export default RiderShiftKycScreen;
