/**
 * SellerOnboardingCard & SellerDashboardBanner
 *
 * Shows a shop owner their live onboarding & KYC verification progress, payout
 * readiness, catalog status, and inline KYC submission / resubmission (with
 * optional ZISE private `merchant_kyc` document attachment).
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, TextInput } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { useProductPhoto } from '@/features/zise/useProductPhoto';
import type { SellerOnboardingStatus } from '@/features/merchant/hooks/useSellerOnboardingStatus';
import { withBusy } from '@/shared/utils/withBusy';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export interface SellerDashboardBannerProps {
  status: SellerOnboardingStatus;
  onPress: () => void;
}

export const SellerDashboardBanner: React.FC<SellerDashboardBannerProps> = ({
  status,
  onPress,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_DARK;

  if (status.loading || !status.merchantId) return null;
  const allReady = status.completedSteps >= status.totalSteps;
  if (allReady) return null;

  const isRejected = status.merchantKycStatus === 'rejected';
  const accent = isRejected ? STATUS_COLORS.errorBright : BRAND_COLORS.goldenYellow;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t.soDashBannerAction}
      style={[styles.dashBanner, { backgroundColor: surface.surface2, borderColor: accent }]}
    >
      <View style={styles.dashLeft}>
        <Ionicons
          name={isRejected ? 'alert-circle' : 'shield-checkmark-outline'}
          size={18}
          color={accent}
        />
        <View style={styles.dashTextWrap}>
          <Text style={[styles.dashTitle, { color: surface.textPrimary }]} numberOfLines={1}>
            {isRejected
              ? t.soKycRejected
              : t.soDashBannerPending.replace('{done}', String(status.completedSteps))}
          </Text>
          <Text style={[styles.dashAction, { color: accent }]} numberOfLines={1}>
            {t.soDashBannerAction}
          </Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color={accent} />
    </Pressable>
  );
};

export interface SellerOnboardingCardProps {
  status: SellerOnboardingStatus;
  onGoToInventory?: () => void;
}

export const SellerOnboardingCard: React.FC<SellerOnboardingCardProps> = ({
  status,
  onGoToInventory,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_DARK;
  const docUpload = useProductPhoto();

  const [formOpen, setFormOpen] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [gstin, setGstin] = useState(status.gstin);
  const [fssai, setFssai] = useState(status.fssaiLicense);
  const [panLast4, setPanLast4] = useState(status.submittedPanLast4 ?? '');
  const [upiId, setUpiId] = useState(status.submittedUpiId ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  if (status.loading || !status.merchantId) return null;

  const badgeLabel =
    status.merchantKycStatus === 'verified'
      ? t.soKycVerified
      : status.merchantKycStatus === 'rejected'
        ? t.soKycRejected
        : status.merchantKycStatus === 'pending'
          ? t.soKycPending
          : t.soKycNone;

  const badgeColor =
    status.merchantKycStatus === 'verified'
      ? BRAND_COLORS.electricGreenLight
      : status.merchantKycStatus === 'rejected'
        ? STATUS_COLORS.errorBright
        : SURFACE_DARK.brandOnDark;

  const payoutLabel =
    status.payoutAccountStatus === 'verified'
      ? `${t.soPayoutVerified}${status.payoutUpiOrAccount ? ` (${status.payoutUpiOrAccount})` : ''}`
      : status.payoutAccountStatus === 'pending'
        ? `${t.soPayoutPending}${status.payoutUpiOrAccount ? ` (${status.payoutUpiOrAccount})` : ''}`
        : t.soPayoutMissing;

  const canResubmit = status.latestRequestStatus !== 'pending';
  const showResubmitBtn =
    status.merchantKycStatus === 'rejected' ||
    status.merchantKycStatus === 'unsubmitted' ||
    status.payoutAccountStatus === 'none';

  const handleUploadDoc = async () => {
    await docUpload.pickAndUpload({
      purpose: 'merchant_kyc',
      capture: 'library',
    });
  };

  const handleSubmitKyc = async () => {
    setFeedback(null);
    const result = await withBusy(setSubmitting, async () =>
      status.submitKyc({
        ownerName: ownerName.trim() || status.businessName || status.storeName,
        gstin: gstin || status.gstin,
        fssai: fssai || status.fssaiLicense,
        panLast4,
        upiId,
        docAssetId: docUpload.photo?.assetId ?? null,
      }),
    );
    if (result.ok && result.value.ok) {
      setFeedback({ ok: true, msg: t.soSubmittedOk });
      setFormOpen(false);
    } else {
      const res = result.ok ? result.value : null;
      const msg =
        res?.error && res.error.includes('pending')
          ? t.soPendingLocked
          : (res?.error ?? t.soSubmittedErr);
      setFeedback({ ok: false, msg });
    }
  };

  const steps: Array<{
    key: string;
    label: string;
    detail?: string;
    done: boolean;
    onPress?: () => void;
    ctaLabel?: string;
  }> = [
    {
      key: 'profile',
      label: t.soStepProfile,
      done: status.hasProfileAndHours,
    },
    {
      key: 'kyc',
      label: t.soStepKyc,
      detail: status.reviewNote ?? badgeLabel,
      done: status.merchantKycStatus === 'verified',
    },
    {
      key: 'payout',
      label: t.soStepPayout,
      detail: payoutLabel,
      done: status.payoutAccountStatus === 'verified',
    },
    {
      key: 'catalog',
      label: t.soStepCatalog,
      detail: t.soCatalogCount.replace('{count}', String(status.productCount)),
      done: status.productCount > 0,
      onPress: onGoToInventory,
      ctaLabel: status.productCount === 0 && onGoToInventory ? t.soAddProductsCta : undefined,
    },
    {
      key: 'open',
      label: t.soStepOpen,
      detail: status.isStoreOpen ? t.soStoreLive : t.soStoreClosed,
      done: status.isStoreOpen,
    },
  ];

  return (
    <View style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          <Ionicons name="shield-checkmark" size={18} color={badgeColor} />
          <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>{t.soTitle}</Text>
        </View>
        <View style={[styles.badge, { borderColor: badgeColor }]}>
          <Text style={[styles.badgeText, { color: badgeColor }]}>{badgeLabel}</Text>
        </View>
      </View>

      <View style={styles.stepList}>
        {steps.map((s) => (
          <View key={s.key} style={styles.stepRow}>
            <Ionicons
              name={s.done ? 'checkmark-circle' : 'ellipse-outline'}
              size={18}
              color={s.done ? BRAND_COLORS.electricGreenLight : surface.textMuted}
            />
            <View style={styles.stepTextCol}>
              <Text style={[styles.stepLabel, { color: surface.textPrimary }]}>{s.label}</Text>
              {s.detail ? (
                <Text style={[styles.stepDetail, { color: surface.textMuted }]}>{s.detail}</Text>
              ) : null}
            </View>
            {s.onPress && s.ctaLabel ? (
              <Pressable
                onPress={s.onPress}
                accessibilityRole="button"
                accessibilityLabel={s.ctaLabel}
                style={[styles.miniBtn, { borderColor: BRAND_COLORS.goldenYellow }]}
              >
                <Text style={[styles.miniBtnText, { color: SURFACE_DARK.brandOnDark }]}>
                  {s.ctaLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>

      {showResubmitBtn && canResubmit ? (
        <Pressable
          onPress={() => setFormOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={t.soResubmitCta}
          style={[styles.toggleFormBtn, { borderColor: surface.borderStrong }]}
        >
          <Ionicons name="document-text-outline" size={16} color={SURFACE_DARK.brandOnDark} />
          <Text style={[styles.toggleFormText, { color: SURFACE_DARK.brandOnDark }]}>
            {t.soResubmitCta}
          </Text>
        </Pressable>
      ) : null}

      {formOpen ? (
        <View
          style={[
            styles.formBox,
            { backgroundColor: surface.surface2, borderColor: surface.border },
          ]}
        >
          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.mrOwnerName}</Text>
          <TextInput
            value={ownerName}
            onChangeText={setOwnerName}
            placeholder={status.businessName || t.mrOwnerPlaceholder}
            placeholderTextColor={surface.textMuted}
            accessibilityLabel={t.mrOwnerName}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.mrPanLast4}</Text>
          <TextInput
            value={panLast4}
            onChangeText={(txt) =>
              setPanLast4(
                txt
                  .replace(/[^a-zA-Z0-9]/g, '')
                  .slice(0, 4)
                  .toUpperCase(),
              )
            }
            placeholder="123K"
            placeholderTextColor={surface.textMuted}
            autoCapitalize="characters"
            maxLength={4}
            accessibilityLabel={t.mrPanLast4}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.mrUpi}</Text>
          <TextInput
            value={upiId}
            onChangeText={setUpiId}
            placeholder={t.mrUpiPlaceholder}
            placeholderTextColor={surface.textMuted}
            autoCapitalize="none"
            accessibilityLabel={t.mrUpi}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.mrGstin}</Text>
          <TextInput
            value={gstin}
            onChangeText={(txt) => setGstin(txt.toUpperCase().slice(0, 15))}
            placeholder="08ABCDE1234F1Z5"
            placeholderTextColor={surface.textMuted}
            autoCapitalize="characters"
            accessibilityLabel={t.mrGstin}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.mrFssai}</Text>
          <TextInput
            value={fssai}
            onChangeText={(txt) => setFssai(txt.replace(/\D/g, '').slice(0, 14))}
            placeholder="12224012000123"
            placeholderTextColor={surface.textMuted}
            keyboardType="number-pad"
            maxLength={14}
            accessibilityLabel={t.mrFssai}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Pressable
            onPress={() => void handleUploadDoc()}
            disabled={docUpload.phase === 'preparing' || docUpload.phase === 'uploading'}
            accessibilityState={{
              disabled: docUpload.phase === 'preparing' || docUpload.phase === 'uploading',
            }}
            accessibilityRole="button"
            accessibilityLabel={t.soUploadKycDoc}
            style={[styles.uploadBtn, { borderColor: surface.borderStrong }]}
          >
            <Ionicons
              name={docUpload.photo ? 'checkmark-circle' : 'cloud-upload-outline'}
              size={16}
              color={docUpload.photo ? BRAND_COLORS.electricGreenLight : SURFACE_DARK.brandOnDark}
            />
            <Text style={[styles.uploadBtnText, { color: surface.textPrimary }]}>
              {docUpload.phase === 'uploading' || docUpload.phase === 'confirming'
                ? t.soUploadPendingHint
                : docUpload.photo
                  ? t.soKycDocUploaded
                  : t.soUploadKycDoc}
            </Text>
          </Pressable>
          {docUpload.failure ? (
            <Text style={[styles.errText, { color: STATUS_COLORS.warningBright }]}>
              {docUpload.failure}
            </Text>
          ) : null}

          <Pressable
            onPress={() => void handleSubmitKyc()}
            disabled={submitting}
            accessibilityState={{ disabled: submitting, busy: submitting }}
            accessibilityRole="button"
            accessibilityLabel={t.soSubmitKycBtn}
            style={[
              styles.submitBtn,
              { backgroundColor: BRAND_COLORS.goldenYellow, opacity: submitting ? 0.65 : 1 },
            ]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
            ) : (
              <Text style={[styles.submitText, { color: BRAND_COLORS.charcoalBlack }]}>
                {t.soSubmitKycBtn}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {feedback ? (
        <Text
          style={[
            styles.feedbackText,
            { color: feedback.ok ? BRAND_COLORS.electricGreenLight : STATUS_COLORS.warningBright },
          ]}
        >
          {feedback.msg}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  dashBanner: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_TARGETS.minSize,
  },
  dashLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  dashTextWrap: { flex: 1, gap: 2 },
  dashTitle: { ...TYPOGRAPHY.bodyMd, fontWeight: '700' },
  dashAction: { ...TYPOGRAPHY.captionMin, fontWeight: '800' },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flex: 1 },
  cardTitle: { ...TYPOGRAPHY.titleMd, fontWeight: '800', flex: 1 },
  badge: {
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  badgeText: { ...TYPOGRAPHY.captionMin, fontWeight: '800' },
  stepList: { gap: SPACING.sm },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  stepTextCol: { flex: 1, gap: 1 },
  stepLabel: { ...TYPOGRAPHY.bodySm, fontWeight: '700' },
  stepDetail: { ...TYPOGRAPHY.captionMin },
  miniBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  miniBtnText: { ...TYPOGRAPHY.captionMin, fontWeight: '800' },
  toggleFormBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  toggleFormText: { ...TYPOGRAPHY.labelMd, fontWeight: '800' },
  formBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  fieldLabel: { ...TYPOGRAPHY.captionMin, fontWeight: '700', marginTop: SPACING.xs },
  input: {
    borderWidth: 1,
    borderRadius: RADII.md,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    ...TYPOGRAPHY.bodySm,
  },
  uploadBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  uploadBtnText: { ...TYPOGRAPHY.labelMd, fontWeight: '700' },
  submitBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    marginTop: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  errText: { ...TYPOGRAPHY.captionMin, marginTop: 4 },
  feedbackText: { ...TYPOGRAPHY.bodySm, fontWeight: '700' },
});
