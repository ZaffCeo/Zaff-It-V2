/**
 * Cash-on-delivery collection card inside the rider handover flow.
 *
 * Extracted out of RiderDeliveryOtpScreen to keep the screen under its structural
 * line budget while adding a 1-tap Exact Cash quick-fill chip alongside the manual
 * shortfall input.
 */
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { Text, TextInput } from '@/components/LocalizedText';
import type { getTranslation } from '@/i18n';
import { formatPaise } from '@zaff-it/shared/money';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export interface RiderCodCollectionCardProps {
  t: ReturnType<typeof getTranslation>;
  codAmountPaise: number;
  collectedInput: string;
  enteredPaise: number | null;
  shortfallReason: string;
  completed: boolean;
  onChangeCollectedInput: (value: string) => void;
  onSelectShortfallReason: (reason: string) => void;
}

export const RiderCodCollectionCard: React.FC<RiderCodCollectionCardProps> = ({
  t,
  codAmountPaise,
  collectedInput,
  enteredPaise,
  shortfallReason,
  completed,
  onChangeCollectedInput,
  onSelectShortfallReason,
}) => {
  const formattedCod = formatPaise(codAmountPaise, { fixed: true });
  const exactCashLabel = t.rdCashExactBtn.replace('{amount}', formattedCod);

  return (
    <View style={styles.codCard}>
      <Text style={styles.codEyebrow}>CASH ON DELIVERY (COD)</Text>
      <Text style={styles.codAmount}>{formattedCod}</Text>

      <Text style={styles.codFieldLabel}>{t.rdCashLabel}</Text>
      <TextInput
        style={styles.codAmountInput}
        value={collectedInput}
        onChangeText={onChangeCollectedInput}
        placeholder={String(codAmountPaise / 100)}
        placeholderTextColor={SURFACE_DARK.textMuted}
        keyboardType="decimal-pad"
        editable={!completed}
        accessibilityLabel={t.rdCashAmountA11y}
        returnKeyType="done"
      />
      {!completed ? (
        <TouchableOpacity
          style={styles.codExactChip}
          onPress={() => onChangeCollectedInput(String(codAmountPaise / 100))}
          accessibilityRole="button"
          accessibilityLabel={exactCashLabel}
        >
          <Text style={styles.codExactChipText}>{exactCashLabel}</Text>
        </TouchableOpacity>
      ) : null}

      {enteredPaise !== null && enteredPaise < codAmountPaise ? (
        <View style={styles.codShortfallBox}>
          <Text style={styles.codShortfallText}>
            {t.rdShortfallPrefix}
            {formatPaise(codAmountPaise - enteredPaise, { fixed: true })}
            {t.rdShortfallSuffix}
          </Text>
          <Text style={styles.codFieldLabel}>{t.rdShortfallWhyLabel}</Text>
          {[
            { id: 'customer_short_cash', label: t.rdShortfallCustomerLess },
            { id: 'customer_refused_balance', label: t.rdShortfallCustomerRefused },
            { id: 'rider_accepted_partial', label: t.rdShortfallRiderAccepted },
            { id: 'other', label: t.rdShortfallOther },
          ].map((opt) => (
            <TouchableOpacity
              key={opt.id}
              style={styles.codReasonRow}
              onPress={() => onSelectShortfallReason(opt.id)}
              accessibilityRole="radio"
              accessibilityLabel={opt.label}
              accessibilityState={{ checked: shortfallReason === opt.id }}
            >
              <Text style={styles.codReasonDot}>{shortfallReason === opt.id ? '●' : '○'}</Text>
              <Text style={styles.codReasonLabel}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  codCard: {
    backgroundColor: STATUS_COLORS.warningBgDark,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: STATUS_COLORS.warningBright,
    gap: SPACING.md,
  },
  codEyebrow: { ...TYPOGRAPHY.labelMd, color: STATUS_COLORS.warningBright },
  codAmount: {
    ...TYPOGRAPHY.displayLg,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  codFieldLabel: {
    color: SURFACE_DARK.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: SPACING.sm,
    textTransform: 'uppercase',
  },
  codAmountInput: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    color: SURFACE_DARK.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  codExactChip: {
    alignSelf: 'flex-start',
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    justifyContent: 'center',
  },
  codExactChipText: {
    ...TYPOGRAPHY.labelMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  codShortfallBox: {
    backgroundColor: SURFACE_DARK.surface2,
    borderColor: STATUS_COLORS.warningBright,
    borderRadius: RADII.md,
    borderWidth: 1,
    marginTop: SPACING.sm,
    padding: SPACING.md,
  },
  codShortfallText: {
    color: SURFACE_DARK.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  codReasonRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGETS.minSize,
  },
  codReasonDot: {
    color: SURFACE_DARK.textMuted,
    fontSize: 14,
    width: 16,
  },
  codReasonLabel: {
    color: SURFACE_DARK.textPrimary,
    flex: 1,
    fontSize: 13,
  },
});
