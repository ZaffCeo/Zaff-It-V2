/**
 * Rider Shift & KYC Gate Screen.
 *
 * Displays rider verification documents, allows inline KYC & Payout UPI updates
 * via `RiderKycUpdateCard`, keeps the live shift selfie strictly honest via
 * ZISE (`rider_shift_selfie` camera upload), and provides language switching +
 * Sign Out via `RiderAccountCard`.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { ScreenBackChip } from '@/components/Chrome';
import { ScreenEmptyState, ScreenErrorState, ScreenSkeleton } from '@/shared/ui';
import { getTranslation } from '@/i18n';
import { APP_VARIANT } from '@/core/config/variant';
import { useAppStore } from '@/store/useAppStore';
import { useRiderKyc, type RiderKycUpdateDraft } from '@/features/rider/hooks/useRiderKyc';
import { RiderKycUpdateCard } from '@/features/rider/components/RiderKycUpdateCard';
import { RiderAccountCard } from '@/features/rider/components/RiderAccountCard';
import {
  BRAND_COLORS,
  RADIUS_ROLE,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export type { KycLoadState, DocVerifyStatus, RiderKycProfile } from '@/features/rider/kyc-types';
import type {
  DocVerifyStatus,
  KycLoadState,
  RiderKycDocument,
  RiderKycProfile,
} from '@/features/rider/kyc-types';

import { styles } from './RiderShiftKycScreenStyles';

export interface RiderShiftKycScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: KycLoadState;
  initialProfile?: RiderKycProfile;
  selfieError?: string | null;
  onRefresh?: () => Promise<RiderKycProfile | void> | void;
  onCaptureSelfie?: () => Promise<{
    verified: boolean;
    timestamp: string | null;
    error?: string;
  } | null>;
  onGoOnline?: () => Promise<boolean> | void;
  onSubmitKycUpdate?: (draft: RiderKycUpdateDraft) => Promise<{ ok: boolean; error?: string }>;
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

function docLabelFor(doc: RiderKycDocument, t: ReturnType<typeof getTranslation>): string {
  switch (doc.docKey) {
    case 'dl':
      return t.rkLabelDl;
    case 'rc':
      return t.rkLabelRc;
    case 'aadhaar':
      return t.rkLabelAadhaar;
    case 'upi':
      return t.rkLabelUpi;
    default:
      return doc.label;
  }
}

function docDetailFor(doc: RiderKycDocument, t: ReturnType<typeof getTranslation>): string {
  if (doc.detail.startsWith('__MISSING__')) {
    const suffix = doc.detail.replace('__MISSING__', '');
    return `${t.rkDetailMissing}${suffix}`;
  }
  if (doc.detail === 'Verified by Zaff-It ops') return t.rkDetailVerified;
  if (doc.detail === 'Under review') return t.rkDetailUnderReview;
  return doc.detail;
}

function statusColorsFor(status: DocVerifyStatus): { bg: string; fg: string; label: string } {
  switch (status) {
    case 'verified':
      return {
        bg: STATUS_COLORS.successBgDark,
        fg: BRAND_COLORS.electricGreenLight,
        label: 'VERIFIED',
      };
    case 'rejected':
      return {
        bg: STATUS_COLORS.errorBgDark,
        fg: STATUS_COLORS.errorBright,
        label: 'REJECTED',
      };
    default:
      return {
        bg: STATUS_COLORS.warningBgDark,
        fg: STATUS_COLORS.warningBright,
        label: 'PENDING',
      };
  }
}

export const RiderShiftKycView: React.FC<RiderShiftKycScreenProps> = ({
  t,
  initialState = 'ready',
  initialProfile = EMPTY_PROFILE,
  selfieError = null,
  onRefresh,
  onCaptureSelfie,
  onGoOnline,
  onSubmitKycUpdate,
}) => {
  const navigation = useNavigation<any>();
  const [loadState, setLoadState] = useState<KycLoadState>(initialState);
  const [profile, setProfile] = useState<RiderKycProfile>(initialProfile);
  const [refreshing, setRefreshing] = useState(false);
  const [capturingSelfie, setCapturingSelfie] = useState(false);
  const [goingOnline, setGoingOnline] = useState(false);
  const [localSelfieErr, setLocalSelfieErr] = useState<string | null>(null);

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
    setLocalSelfieErr(null);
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
          if (!res.verified) {
            setLocalSelfieErr(res.error ?? t.rkSelfieFailed);
          }
          return;
        }
        return;
      }
      setLocalSelfieErr(t.rkSelfieFailed);
    } catch {
      setLocalSelfieErr(t.rkSelfieFailed);
    } finally {
      setCapturingSelfie(false);
    }
  }, [onCaptureSelfie, t.rkSelfieFailed]);

  const handleGoOnline = useCallback(async () => {
    if (!canGoOnline) return;
    setGoingOnline(true);
    setLocalSelfieErr(null);
    try {
      const ok = onGoOnline ? await onGoOnline() : true;
      if (ok !== false) {
        setProfile((prev) => ({ ...prev, isOnline: true }));
      } else {
        setLocalSelfieErr(t.rtDutySaveFailedBody);
      }
    } catch {
      setLocalSelfieErr(t.rtDutySaveFailedBody);
    } finally {
      setGoingOnline(false);
    }
  }, [canGoOnline, onGoOnline, t.rtDutySaveFailedBody]);

  const backChipFallback = () => {
    if (APP_VARIANT === 'rider') {
      navigation.navigate('RiderDuty');
    } else {
      useAppStore.getState().setRole('customer');
    }
  };

  if (loadState === 'loading') {
    return <ScreenSkeleton rows={3} rowHeight={140} />;
  }

  if (loadState === 'error') {
    return (
      <ScreenErrorState
        title={t.rkKycUnavailableTitle}
        body={t.rkKycUnavailableBody}
        retryLabel={t.rkRetryVerification}
        onRetry={handleRefresh}
      />
    );
  }

  if (loadState === 'empty') {
    return (
      <ScreenEmptyState
        icon="document-text-outline"
        title={t.rkNoKycDocs}
        body={t.rkNoKycDocsBody}
        ctaLabel={t.rkRefreshKyc}
        onCtaPress={handleRefresh}
      />
    );
  }

  const displayedSelfieErr = localSelfieErr ?? selfieError;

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
        {/* Rider Header */}
        <View style={styles.headerCard}>
          <ScreenBackChip fallback={backChipFallback} />
          <Text style={styles.eyebrow}>{t.rkHeaderEyebrow}</Text>
          <Text style={styles.riderName}>{profile.riderName || 'Rider'}</Text>
          <Text style={styles.riderMeta}>
            {[profile.vehicleType, profile.vehicleNumber, profile.zoneName]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>

        {/* KYC Docs Checklist */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t.rkDocsTitle}</Text>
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
                {allDocsVerified ? t.rkBadgeAllVerified : t.rkBadgeActionNeeded}
              </Text>
            </View>
          </View>

          {profile.documents.map((doc) => {
            const pill = statusColorsFor(doc.status);
            return (
              <View key={doc.id} style={styles.docRow}>
                <View style={styles.docInfo}>
                  <Text style={styles.docLabel}>{docLabelFor(doc, t)}</Text>
                  <Text style={styles.docDetail}>{docDetailFor(doc, t)}</Text>
                </View>
                <View style={[styles.docPill, { backgroundColor: pill.bg }]}>
                  <Text style={[styles.docPillText, { color: pill.fg }]}>{pill.label}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Inline KYC / Payout Update Form */}
        {onSubmitKycUpdate ? (
          <RiderKycUpdateCard profile={profile} onSubmitUpdate={onSubmitKycUpdate} />
        ) : null}

        {/* Shift Selfie Verification Gate */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t.rkCaptureSelfie}</Text>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: profile.shiftSelfieVerified
                    ? STATUS_COLORS.successBgDark
                    : STATUS_COLORS.warningBgDark,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color: profile.shiftSelfieVerified
                      ? BRAND_COLORS.electricGreenLight
                      : STATUS_COLORS.warningBright,
                  },
                ]}
              >
                {profile.shiftSelfieVerified ? t.rkSelfiePassed : t.rkSelfieRequired}
              </Text>
            </View>
          </View>

          <Text style={styles.gateDescription}>{t.rkKycUnlockBody}</Text>

          {profile.shiftSelfieVerified && profile.shiftSelfieTimestamp ? (
            <View style={styles.selfieVerifiedBox}>
              <Text style={styles.selfieVerifiedText}>{profile.shiftSelfieTimestamp}</Text>
            </View>
          ) : null}

          {displayedSelfieErr ? (
            <Text style={styles.gateWarningText}>{displayedSelfieErr}</Text>
          ) : null}

          <TouchableOpacity
            style={[styles.selfieCta, profile.shiftSelfieVerified && styles.selfieCtaRetake]}
            onPress={() => void handleSelfieGate()}
            disabled={capturingSelfie}
            accessibilityState={{ disabled: capturingSelfie }}
            accessibilityRole="button"
            accessibilityLabel={profile.shiftSelfieVerified ? t.rkRetakeSelfie : t.rkCaptureSelfie}
          >
            {capturingSelfie ? (
              <ActivityIndicator
                color={
                  profile.shiftSelfieVerified
                    ? BRAND_COLORS.goldenYellow
                    : BRAND_COLORS.charcoalBlack
                }
              />
            ) : (
              <Text
                style={[
                  styles.selfieCtaText,
                  profile.shiftSelfieVerified && styles.selfieCtaRetakeText,
                ]}
              >
                {profile.shiftSelfieVerified ? t.rkRetakeSelfie : t.rkCaptureSelfie}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Go Online CTA */}
        <View style={styles.gateFooter}>
          <TouchableOpacity
            disabled={!canGoOnline || goingOnline}
            accessibilityState={{ disabled: !canGoOnline || goingOnline }}
            onPress={() => void handleGoOnline()}
            accessibilityRole="button"
            accessibilityLabel={t.rkGoOnlineShift}
            style={{
              minHeight: 54,
              borderRadius: RADIUS_ROLE.card,
              backgroundColor: canGoOnline ? BRAND_COLORS.electricGreen : SURFACE_DARK.surface2,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: SPACING.xs,
            }}
          >
            {goingOnline ? (
              <ActivityIndicator color={BRAND_COLORS.pureWhite} />
            ) : (
              <>
                <Ionicons
                  name={canGoOnline ? 'radio' : 'lock-closed-outline'}
                  size={18}
                  color={canGoOnline ? BRAND_COLORS.pureWhite : SURFACE_DARK.textMuted}
                />
                <Text
                  style={{
                    ...TYPOGRAPHY.titleMd,
                    color: canGoOnline ? BRAND_COLORS.pureWhite : SURFACE_DARK.textMuted,
                    fontWeight: '800',
                  }}
                >
                  {profile.isOnline
                    ? t.rkOnlineReady
                    : canGoOnline
                      ? t.rkGoOnlineShift
                      : !allDocsVerified
                        ? t.rkBadgeActionNeeded
                        : t.rkLockedSelfie}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Language & Account Sign Out */}
        <RiderAccountCard />
      </ScrollView>
    </SafeAreaView>
  );
};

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
            : feed.profile.riderId === ''
              ? 'empty'
              : 'ready'
      }
      initialProfile={feed.profile}
      selfieError={feed.selfieError}
      onRefresh={async () => {
        await feed.reload();
      }}
      onCaptureSelfie={feed.captureSelfie}
      onGoOnline={feed.goOnline}
      onSubmitKycUpdate={feed.submitKycUpdate}
    />
  );
};

export default RiderShiftKycScreen;
