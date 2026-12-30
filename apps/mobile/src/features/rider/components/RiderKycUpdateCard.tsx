/**
 * RiderKycUpdateCard — inline expandable form on the KYC tab allowing a rider
 * to submit or update masked KYC refs (Vehicle, DL last-4, Aadhaar last-4,
 * Payout UPI ID) for admin verification.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, TextInput } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import type { RiderKycProfile } from '@/features/rider/kyc-types';
import type { RiderKycUpdateDraft } from '@/features/rider/hooks/useRiderKyc';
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

export interface RiderKycUpdateCardProps {
  profile: RiderKycProfile;
  onSubmitUpdate: (draft: RiderKycUpdateDraft) => Promise<{ ok: boolean; error?: string }>;
}

export const RiderKycUpdateCard: React.FC<RiderKycUpdateCardProps> = ({
  profile,
  onSubmitUpdate,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_DARK;

  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(profile.riderName);
  const [vehicleType, setVehicleType] = useState(profile.vehicleType ?? t.raVehicleBike);
  const [vehicleNumber, setVehicleNumber] = useState(profile.vehicleNumber);
  const [dlLast4, setDlLast4] = useState(profile.dlLast4 ?? '');
  const [aadhaarLast4, setAadhaarLast4] = useState(profile.aadhaarLast4 ?? '');
  const [upiId, setUpiId] = useState(profile.upiId ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const isPending = profile.latestRequestStatus === 'pending';

  const handleSave = async () => {
    setFeedback(null);
    if (aadhaarLast4.trim().length > 0 && !/^\d{4}$/.test(aadhaarLast4.trim())) {
      setFeedback({ ok: false, msg: t.raErrAadhaar });
      return;
    }
    const cleanUpi = upiId.trim();
    if (cleanUpi.length > 0 && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(cleanUpi)) {
      setFeedback({ ok: false, msg: t.rkErrUpi });
      return;
    }
    const result = await withBusy(setSaving, async () =>
      onSubmitUpdate({
        fullName: fullName.trim() || profile.riderName,
        vehicleType,
        vehicleNumber,
        dlLast4,
        aadhaarLast4,
        upiId,
        zoneName: profile.zoneName,
      }),
    );
    if (result.ok && result.value.ok) {
      setFeedback({ ok: true, msg: t.rkKycUpdateSaved });
      setOpen(false);
    } else {
      setFeedback({ ok: false, msg: (result.ok ? result.value.error : null) ?? t.rkKycUpdateErr });
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}>
      {isPending ? (
        <Text style={[styles.pendingNote, { color: STATUS_COLORS.warningBright }]}>
          {t.rkPendingUpdateNote}
        </Text>
      ) : (
        <Pressable
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={t.rkEditKycBtn}
          style={[styles.toggleBtn, { borderColor: surface.borderStrong }]}
        >
          <Ionicons name="document-text-outline" size={16} color={SURFACE_DARK.brandOnDark} />
          <Text style={[styles.toggleBtnText, { color: SURFACE_DARK.brandOnDark }]}>
            {t.rkEditKycBtn}
          </Text>
        </Pressable>
      )}

      {open && !isPending ? (
        <View style={styles.formWrap}>
          <Text style={[styles.label, { color: surface.textMuted }]}>{t.raNameLabel}</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder={t.raNamePlaceholder}
            placeholderTextColor={surface.textMuted}
            accessibilityLabel={t.raA11yName}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Text style={[styles.label, { color: surface.textMuted }]}>{t.raVehicleTypeLabel}</Text>
          <View style={styles.chipRow}>
            {[t.raVehicleBike, t.raVehicleEv, t.raVehicleAuto].map((vt) => {
              const selected = vehicleType === vt;
              return (
                <Pressable
                  key={vt}
                  onPress={() => setVehicleType(vt)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={vt}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? BRAND_COLORS.goldenYellow : surface.surface2,
                      borderColor: selected ? BRAND_COLORS.goldenYellow : surface.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? BRAND_COLORS.charcoalBlack : surface.textSecondary },
                    ]}
                  >
                    {vt}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: surface.textMuted }]}>{t.raVehicleLabel}</Text>
          <TextInput
            value={vehicleNumber}
            onChangeText={(txt) => setVehicleNumber(txt.toUpperCase())}
            placeholder={t.raVehiclePlaceholder}
            placeholderTextColor={surface.textMuted}
            autoCapitalize="characters"
            accessibilityLabel={t.raA11yVehicle}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <View style={styles.row}>
            <View style={styles.col}>
              <Text style={[styles.label, { color: surface.textMuted }]}>{t.raDlLabel}</Text>
              <TextInput
                value={dlLast4}
                onChangeText={(txt) =>
                  setDlLast4(
                    txt
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 4),
                  )
                }
                placeholder={t.raDlPlaceholder}
                placeholderTextColor={surface.textMuted}
                autoCapitalize="characters"
                maxLength={4}
                accessibilityLabel={t.raA11yDl}
                style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
              />
            </View>
            <View style={styles.col}>
              <Text style={[styles.label, { color: surface.textMuted }]}>{t.raAadhaarLabel}</Text>
              <TextInput
                value={aadhaarLast4}
                onChangeText={(txt) => setAadhaarLast4(txt.replace(/\D/g, '').slice(0, 4))}
                placeholder={t.raAadhaarPlaceholder}
                placeholderTextColor={surface.textMuted}
                keyboardType="number-pad"
                maxLength={4}
                accessibilityLabel={t.raAadhaarLabel}
                style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
              />
            </View>
          </View>

          <Text style={[styles.label, { color: surface.textMuted }]}>{t.raUpiLabel}</Text>
          <TextInput
            value={upiId}
            onChangeText={setUpiId}
            placeholder={t.raUpiPlaceholder}
            placeholderTextColor={surface.textMuted}
            autoCapitalize="none"
            accessibilityLabel={t.raUpiLabel}
            style={[styles.input, { borderColor: surface.border, color: surface.textPrimary }]}
          />

          <Pressable
            onPress={() => void handleSave()}
            disabled={saving}
            accessibilityState={{ disabled: saving, busy: saving }}
            accessibilityRole="button"
            accessibilityLabel={t.rkSubmitKycBtn}
            style={[
              styles.submitBtn,
              { backgroundColor: BRAND_COLORS.goldenYellow, opacity: saving ? 0.65 : 1 },
            ]}
          >
            {saving ? (
              <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
            ) : (
              <Text style={[styles.submitText, { color: BRAND_COLORS.charcoalBlack }]}>
                {t.rkSubmitKycBtn}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {feedback ? (
        <Text
          style={[
            styles.feedback,
            { color: feedback.ok ? BRAND_COLORS.electricGreenLight : STATUS_COLORS.errorBright },
          ]}
        >
          {feedback.msg}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  pendingNote: { ...TYPOGRAPHY.bodySm, fontWeight: '600' },
  toggleBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  toggleBtnText: { ...TYPOGRAPHY.labelMd, fontWeight: '800' },
  formWrap: { gap: SPACING.xs, marginTop: SPACING.xs },
  label: { ...TYPOGRAPHY.captionMin, fontWeight: '700', marginTop: SPACING.xs },
  input: {
    borderWidth: 1,
    borderRadius: RADII.md,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    ...TYPOGRAPHY.bodySm,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: { ...TYPOGRAPHY.captionMin, fontWeight: '700' },
  row: { flexDirection: 'row', gap: SPACING.sm },
  col: { flex: 1 },
  submitBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    marginTop: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  feedback: { ...TYPOGRAPHY.bodySm, fontWeight: '700' },
});
