import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import type { AppLanguage } from '@/i18n/types';
import { PulsingDot } from '@/shared/ui';
import { BRAND_COLORS, RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, TABULAR, WARM } from '@zaff-it/shared/warm';

const RIDER_AVATAR = require('../../../../assets/rider/ramesh-avatar.webp');

export interface TrackingHeaderProps {
  title: string;
  helpLabel: string;
  backA11y: string;
  onBack: () => void;
  onHelp: () => void;
}

export const TrackingHeader: React.FC<TrackingHeaderProps> = ({
  title,
  helpLabel,
  backA11y,
  onBack,
  onHelp,
}) => (
  <View style={styles.header}>
    <Pressable
      onPress={onBack}
      accessibilityRole="button"
      accessibilityLabel={backA11y}
      hitSlop={TOUCH_TARGETS.hitSlopDefault}
      style={({ pressed }) => [styles.backBtn, pressed ? styles.pressed : null]}
    >
      <Ionicons name="arrow-back" size={20} color={WARM.ink} />
    </Pressable>

    <Text accessibilityRole="header" numberOfLines={1} style={styles.headerTitle}>
      {title}
    </Text>

    <Pressable
      onPress={onHelp}
      accessibilityRole="button"
      accessibilityLabel={helpLabel}
      hitSlop={TOUCH_TARGETS.hitSlopDefault}
      style={({ pressed }) => [styles.helpPill, pressed ? styles.pressed : null]}
    >
      <Ionicons name="help-circle-outline" size={16} color={WARM.ink} />
      <Text style={styles.helpText}>{helpLabel}</Text>
    </Pressable>
  </View>
);

export interface TrackingHeroCardProps {
  headline: string;
  subtitle: string;
  liveBadgeLabel: string;
  deliveryOtp: string | null;
  otpLabel: string;
  otpHint: string;
  isCancelled: boolean;
  /** Index 0..4 across [Placed, Packed, On the way, Near you, Delivered]. */
  activeStageIndex: number;
  stageLabels: readonly [string, string, string, string, string];
}

export const TrackingHeroCard: React.FC<TrackingHeroCardProps> = ({
  headline,
  subtitle,
  liveBadgeLabel,
  deliveryOtp,
  otpLabel,
  otpHint,
  isCancelled,
  activeStageIndex,
  stageLabels,
}) => (
  <View style={styles.card}>
    <View style={styles.heroTopRow}>
      <View style={styles.livePill}>
        <PulsingDot />
        <Text style={styles.liveText}>{liveBadgeLabel}</Text>
      </View>

      {deliveryOtp !== null ? (
        <View style={styles.otpBadge}>
          <Text style={styles.otpBadgeText}>
            {otpLabel}: {deliveryOtp}
          </Text>
        </View>
      ) : null}
    </View>

    <View style={styles.heroCopy}>
      <Text style={styles.heroHeadline}>{headline}</Text>
      <Text style={styles.heroSub} numberOfLines={2}>
        {subtitle}
      </Text>
    </View>

    {/* Crisp horizontal 5-step progress stepper */}
    <View style={styles.stepperRow}>
      {stageLabels.map((label, idx) => {
        const isDone = !isCancelled && (idx < activeStageIndex || activeStageIndex === 4);
        const isActive = !isCancelled && idx === activeStageIndex && activeStageIndex < 4;
        const leftFilled = !isCancelled && idx <= activeStageIndex;
        const rightFilled = !isCancelled && idx < activeStageIndex;

        return (
          <View key={label} style={styles.stepCol}>
            <View style={styles.trackRow}>
              <View
                style={[
                  styles.trackSegment,
                  idx === 0 ? styles.trackHidden : null,
                  { backgroundColor: leftFilled ? WARM.mintDot : WARM.sandBorder },
                ]}
              />
              {isActive ? (
                <View style={styles.activeHalo}>
                  <View style={styles.activeCircle}>
                    <Ionicons name="bicycle" size={12} color={WARM.ink} />
                  </View>
                </View>
              ) : (
                <View
                  style={[
                    styles.stepCircle,
                    {
                      backgroundColor: isDone ? WARM.mintDot : WARM.canvas,
                      borderColor: isDone ? WARM.mintDot : WARM.sandBorder,
                    },
                  ]}
                >
                  {isDone ? <Ionicons name="checkmark" size={12} color={WARM.surface} /> : null}
                </View>
              )}
              <View
                style={[
                  styles.trackSegment,
                  idx === stageLabels.length - 1 ? styles.trackHidden : null,
                  { backgroundColor: rightFilled ? WARM.mintDot : WARM.sandBorder },
                ]}
              />
            </View>
            <Text
              numberOfLines={2}
              style={[
                styles.stepLabel,
                isActive ? styles.stepLabelActive : isDone ? styles.stepLabelDone : null,
              ]}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>

    {deliveryOtp !== null ? <Text style={styles.otpHint}>{otpHint}</Text> : null}
  </View>
);

export const TrackingReassuranceStrip: React.FC<{ label: string }> = ({ label }) => (
  <View style={styles.reassuranceStrip}>
    <View style={styles.zaffyBadge}>
      <ZaffyMark size={18} color={WARM.ink} />
    </View>
    <Text style={styles.reassuranceText} numberOfLines={2}>
      {label}
    </Text>
  </View>
);

export interface TrackingRiderCardProps {
  riderName: string;
  rating: string | null;
  language: AppLanguage;
  onCall: () => void;
  onChat?: () => void;
}

export const TrackingRiderCard: React.FC<TrackingRiderCardProps> = ({
  riderName,
  rating,
  language,
  onCall,
  onChat,
}) => {
  const t = getTranslation(language);
  const subline = rating
    ? translateTemplate(t.otRatingLabel, language, { rating })
    : t.otRiderVerified;

  return (
    <View style={styles.riderCard}>
      <Image
        source={RIDER_AVATAR}
        style={styles.riderAvatar}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
      <View style={styles.riderMeta}>
        <Text style={styles.riderName} numberOfLines={1}>
          {riderName}
        </Text>
        <Text style={styles.riderRating} numberOfLines={1}>
          {subline}
        </Text>
      </View>
      <Pressable
        onPress={onCall}
        accessibilityRole="button"
        accessibilityLabel={t.otCallRiderA11y}
        hitSlop={TOUCH_TARGETS.hitSlopDefault}
        style={({ pressed }) => [styles.callBtn, pressed ? styles.pressed : null]}
      >
        <Ionicons name="call-outline" size={20} color={WARM.ink} />
      </Pressable>
      {onChat ? (
        <Pressable
          onPress={onChat}
          accessibilityRole="button"
          accessibilityLabel={t.otChatRiderA11y}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
          style={({ pressed }) => [styles.chatBtn, pressed ? styles.pressed : null]}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={WARM.gold} />
        </Pressable>
      ) : null}
    </View>
  );
};

export interface TrackingReceiptCardProps {
  itemCount: number;
  amountLabel: string;
  address: string;
  language: AppLanguage;
  onViewReceipt: () => void;
}

export const TrackingReceiptCard: React.FC<TrackingReceiptCardProps> = ({
  itemCount,
  amountLabel,
  address,
  language,
  onViewReceipt,
}) => {
  const t = getTranslation(language);
  return (
    <View style={styles.card}>
      <View style={styles.receiptTopRow}>
        <Text style={styles.receiptTotal} numberOfLines={1}>
          {translateTemplate(t.otItemsPaidSummary, language, {
            n: String(itemCount),
            amount: amountLabel,
          })}
        </Text>
        <View style={styles.safePill}>
          <Ionicons name="checkmark" size={13} color={WARM.mintInk} />
          <Text style={styles.safePillText}>{t.otSafePaymentBadge}</Text>
        </View>
      </View>

      <View style={styles.addressRow}>
        <Ionicons name="location-outline" size={16} color={WARM.muted} />
        <Text style={styles.addressText} numberOfLines={2}>
          {translateTemplate(t.otDeliveringToAddress, language, { address })}
        </Text>
      </View>

      <View style={styles.receiptDivider} />

      <Pressable
        onPress={onViewReceipt}
        accessibilityRole="button"
        accessibilityLabel={t.otViewReceipt}
        style={({ pressed }) => [styles.receiptLinkBtn, pressed ? styles.pressed : null]}
      >
        <Text style={styles.receiptLinkText}>{t.otViewReceipt}</Text>
        <Ionicons name="arrow-forward" size={16} color={BRAND_COLORS.goldPressedText} />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    backgroundColor: 'rgba(255, 253, 249, 0.9)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.8)',
    boxShadow: '0px 4px 10px rgba(150, 120, 70, 0.10)',
  },
  backBtn: {
    width: TOUCH_TARGETS.iconButtonSize,
    height: TOUCH_TARGETS.iconButtonSize,
    borderRadius: RADII.full,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  headerTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: TYPOGRAPHY.headlineLg.fontFamily,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
  helpPill: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  helpText: {
    fontSize: 13,
    fontWeight: '700',
    color: WARM.ink,
  },
  pressed: {
    opacity: 0.78,
  },
  card: {
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    padding: SPACING.lg,
    gap: SPACING.md,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WARM.mintBg,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  liveText: {
    color: WARM.mintInk,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  otpBadge: {
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  otpBadgeText: {
    color: BRAND_COLORS.goldInkDeep,
    fontSize: 12,
    fontWeight: '800',
    ...TABULAR,
  },
  heroCopy: {
    gap: 4,
  },
  heroHeadline: {
    fontFamily: TYPOGRAPHY.headlineLg.fontFamily,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
  heroSub: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: WARM.muted,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: SPACING.xs,
  },
  stepCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: 28,
  },
  trackSegment: {
    flex: 1,
    height: 2,
  },
  trackHidden: {
    opacity: 0,
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeHalo: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeCircle: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    backgroundColor: WARM.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
    fontWeight: '600',
    color: WARM.muted,
    paddingHorizontal: 2,
  },
  stepLabelDone: {
    color: WARM.mintInk,
    fontWeight: '700',
  },
  stepLabelActive: {
    color: WARM.ink,
    fontWeight: '800',
  },
  otpHint: {
    fontSize: 12,
    color: WARM.muted,
    fontWeight: '600',
  },
  reassuranceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  zaffyBadge: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reassuranceText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: WARM.ink,
  },
  riderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    padding: SPACING.md + 2,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  riderAvatar: {
    width: 52,
    height: 52,
    borderRadius: RADII.full,
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  riderMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  riderName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '800',
    color: WARM.ink,
  },
  riderRating: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '600',
    color: WARM.muted,
    ...TABULAR,
  },
  callBtn: {
    width: TOUCH_TARGETS.recommendedSize,
    height: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.full,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  chatBtn: {
    width: TOUCH_TARGETS.recommendedSize,
    height: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.full,
    backgroundColor: WARM.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  receiptTotal: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
  safePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: WARM.mintBg,
    borderRadius: RADII.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  safePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: WARM.mintInk,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs + 2,
  },
  addressText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: WARM.muted,
    fontWeight: '500',
  },
  receiptDivider: {
    height: 1,
    backgroundColor: WARM.sandBorder,
  },
  receiptLinkBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptLinkText: {
    fontSize: 14,
    fontWeight: '800',
    color: BRAND_COLORS.goldPressedText,
  },
});
