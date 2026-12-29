/**
 * Shared Play Store UGC Safety UI controls:
 *   - `<UgcSafetyBar />`: Report Abuse + Block/Unblock User actions with confirmation & reason chips.
 *   - `<UgcGuidelinesNote />`: Clear zero-tolerance community guidelines banner on UGC composers.
 *
 * All visible strings come from `getPolicyCopy(language)` in all 4 app locales (`en`, `hi`,
 * `hi-Latn`, `mwr`) and enforce >=44dp minimum tap targets.
 */
import React, { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import {
  submitUgcReport,
  useUserBlocksStore,
  type UgcReportReason,
  type UgcSurface,
} from './userBlocksStore';

type Props = {
  surface: UgcSurface;
  targetRefId: string;
  targetUserId?: string | null;
  tone?: 'cream' | 'dark';
  compact?: boolean;
  onBlocked?: () => void;
};

export const UgcSafetyBar: React.FC<Props> = ({
  surface,
  targetRefId,
  targetUserId,
  tone = 'cream',
  compact = false,
  onBlocked,
}) => {
  const language = useAppStore((s) => s.language);
  const myUserId = useAppStore((s) => s.userId);
  const pCopy = getPolicyCopy(language);
  const blockedUserIds = useUserBlocksStore((s) => s.blockedUserIds);
  const blockUser = useUserBlocksStore((s) => s.blockUser);
  const unblockUser = useUserBlocksStore((s) => s.unblockUser);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canBlockTarget =
    typeof targetUserId === 'string' && targetUserId.length > 0 && targetUserId !== myUserId;
  const isBlocked = canBlockTarget ? blockedUserIds.includes(targetUserId) : false;

  const isDark = tone === 'dark';
  const cardBg = isDark ? SURFACE_DARK.surface2 : SURFACE_CREAM.surface1;
  const borderCol = isDark ? SURFACE_DARK.border : SURFACE_CREAM.border;
  const textCol = isDark ? SURFACE_DARK.textSecondary : SURFACE_CREAM.textSecondary;
  const dangerCol = isDark ? STATUS_COLORS.errorBright : STATUS_COLORS.errorTextLight;
  const successCol = isDark ? BRAND_COLORS.electricGreenLight : SURFACE_CREAM.greenChipText;

  const handleToggleBlock = () => {
    if (!canBlockTarget) return;
    if (isBlocked) {
      void unblockUser(targetUserId);
      return;
    }
    const performBlock = () => {
      void blockUser(targetUserId).then(() => {
        onBlocked?.();
      });
    };
    if (Platform.OS === 'web') {
      performBlock();
      return;
    }
    Alert.alert(pCopy.ugcBlockConfirmTitle, pCopy.ugcBlockConfirmBody, [
      { text: pCopy.permNotNowBtn, style: 'cancel' },
      { text: pCopy.ugcBlockUserBtn, style: 'destructive', onPress: performBlock },
    ]);
  };

  const handleReportReason = async (reason: UgcReportReason) => {
    if (submitting) return;
    setSubmitting(true);
    await submitUgcReport({
      surface,
      targetRefId,
      targetUserId,
      reason,
    });
    setSubmitting(false);
    setReportOpen(false);
    setReportSent(true);
  };

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {isBlocked ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: cardBg, borderColor: dangerCol },
          ]}
        >
          <Ionicons name="ban-outline" size={16} color={dangerCol} />
          <Text style={[styles.bannerText, { color: dangerCol }]}>{pCopy.ugcBlockedBanner}</Text>
        </View>
      ) : null}

      {reportSent ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: cardBg, borderColor: successCol },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={16} color={successCol} />
          <Text style={[styles.bannerText, { color: successCol }]}>{pCopy.ugcReportSubmitted}</Text>
        </View>
      ) : reportOpen ? (
        <View style={[styles.reasonCard, { backgroundColor: cardBg, borderColor: borderCol }]}>
          <Text style={[styles.reasonTitle, { color: isDark ? SURFACE_DARK.textPrimary : SURFACE_CREAM.textPrimary }]}>
            {pCopy.ugcReportTitle}
          </Text>
          <View style={styles.reasonChips}>
            {(
              [
                ['scam', pCopy.ugcReportReasonScam],
                ['abuse', pCopy.ugcReportReasonAbuse],
                ['prohibited', pCopy.ugcReportReasonProhibited],
                ['wrong_info', pCopy.ugcReportReasonWrongInfo],
              ] as const
            ).map(([reason, label]) => (
              <Pressable
                key={reason}
                onPress={() => void handleReportReason(reason)}
                disabled={submitting}
                accessibilityState={{ disabled: submitting, busy: submitting }}
                accessibilityRole="button"
                accessibilityLabel={label}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: borderCol, backgroundColor: cardBg, opacity: pressed ? 0.75 : 1 },
                ]}
              >
                <Text style={[styles.chipText, { color: textCol }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.actionRow}>
        {!reportSent ? (
          <Pressable
            onPress={() => setReportOpen((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={pCopy.ugcReportUserBtn}
            style={({ pressed }) => [
              styles.actionBtn,
              { backgroundColor: cardBg, borderColor: borderCol, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Ionicons name="flag-outline" size={15} color={textCol} />
            <Text style={[styles.actionText, { color: textCol }]}>{pCopy.ugcReportUserBtn}</Text>
          </Pressable>
        ) : null}

        {canBlockTarget ? (
          <Pressable
            onPress={handleToggleBlock}
            accessibilityRole="button"
            accessibilityLabel={isBlocked ? pCopy.ugcUnblockUserBtn : pCopy.ugcBlockUserBtn}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: cardBg,
                borderColor: isBlocked ? borderCol : dangerCol,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons
              name={isBlocked ? 'person-add-outline' : 'ban-outline'}
              size={15}
              color={isBlocked ? textCol : dangerCol}
            />
            <Text style={[styles.actionText, { color: isBlocked ? textCol : dangerCol }]}>
              {isBlocked ? pCopy.ugcUnblockUserBtn : pCopy.ugcBlockUserBtn}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

export const UgcGuidelinesNote: React.FC<{ tone?: 'cream' | 'dark' }> = ({ tone = 'cream' }) => {
  const language = useAppStore((s) => s.language);
  const pCopy = getPolicyCopy(language);
  const isDark = tone === 'dark';
  return (
    <View
      style={[
        styles.guideCard,
        {
          backgroundColor: isDark ? SURFACE_DARK.surface2 : BRAND_COLORS.goldSoft,
          borderColor: isDark ? SURFACE_DARK.border : BRAND_COLORS.goldBorder,
        },
      ]}
    >
      <Ionicons
        name="shield-checkmark-outline"
        size={16}
        color={isDark ? SURFACE_DARK.brandOnDark : BRAND_COLORS.goldInkDeep}
      />
      <Text
        style={[
          styles.guideText,
          { color: isDark ? SURFACE_DARK.textSecondary : SURFACE_CREAM.textPrimary },
        ]}
      >
        {pCopy.ugcGuidelinesNote}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.xs, marginTop: SPACING.xs },
  wrapCompact: { marginTop: 0 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  actionText: { ...TYPOGRAPHY.labelMd, fontWeight: '700' },
  reasonCard: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  reasonTitle: { ...TYPOGRAPHY.labelMd, fontWeight: '800' },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    minHeight: TOUCH_TARGETS.minSize,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: { ...TYPOGRAPHY.labelMd, fontWeight: '600' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  bannerText: { ...TYPOGRAPHY.labelMd, flex: 1 },
  guideCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  guideText: { ...TYPOGRAPHY.captionMin, flex: 1, lineHeight: 16 },
});
