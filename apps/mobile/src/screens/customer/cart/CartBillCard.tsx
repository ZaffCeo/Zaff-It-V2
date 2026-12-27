import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { SavingsChip } from '@/shared/ui';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, TABULAR, WARM } from '@zaff-it/shared/warm';

export interface CartBillCardProps {
  t: ReturnType<typeof getTranslation>;
  mrpSavingsPaise: number;
  subtotalPaise: number;
  deliveryFeePaise: number;
  handlingFeePaise: number;
  discountPaise: number;
  walletDiscountPaise: number;
  payableTotalPaise: number;
  formatPaise: (paise: number) => string;
  verified?: boolean;
}

export const CartBillCard: React.FC<CartBillCardProps> = ({
  t,
  mrpSavingsPaise,
  subtotalPaise,
  deliveryFeePaise,
  handlingFeePaise,
  discountPaise,
  walletDiscountPaise,
  payableTotalPaise,
  formatPaise,
  verified = true,
}) => (
  <View style={styles.card}>
    <View style={styles.headerRow}>
      <Text style={styles.title}>{t.billSummaryTitle}</Text>
      {verified ? (
        <View style={styles.verifiedPill}>
          <Ionicons name="shield-checkmark" size={13} color={WARM.mintInk} />
          <Text style={styles.verifiedText}>{t.serverValidatedBadge}</Text>
        </View>
      ) : null}
    </View>

    <SavingsChip savedPaise={discountPaise} />

    {mrpSavingsPaise > 0 ? (
      <View style={styles.line}>
        <Text style={[styles.label, styles.mintText]}>{t.ccMrpSavings}</Text>
        <Text style={[styles.value, styles.mintText]}>{formatPaise(mrpSavingsPaise)}</Text>
      </View>
    ) : null}

    <View style={styles.line}>
      <Text style={styles.label}>{t.subtotalLabel}</Text>
      <Text style={styles.value}>{formatPaise(subtotalPaise)}</Text>
    </View>

    <View style={styles.line}>
      <Text style={styles.label}>{t.deliveryFeeLabel}</Text>
      <Text style={[styles.value, deliveryFeePaise === 0 ? styles.mintStrongText : null]}>
        {deliveryFeePaise === 0 ? t.freeLabel : formatPaise(deliveryFeePaise)}
      </Text>
    </View>

    <View style={styles.line}>
      <Text style={styles.label}>{t.handlingFeeLabel}</Text>
      <Text style={styles.value}>{formatPaise(handlingFeePaise)}</Text>
    </View>

    {discountPaise > 0 ? (
      <View style={styles.line}>
        <Text style={[styles.label, styles.mintText]}>{t.discountLabel}</Text>
        <Text style={[styles.value, styles.mintText]}>-{formatPaise(discountPaise)}</Text>
      </View>
    ) : null}

    {walletDiscountPaise > 0 ? (
      <View style={styles.line}>
        <Text style={[styles.label, styles.mintText]}>{t.wlZaffCoin}</Text>
        <Text style={[styles.value, styles.mintText]}>-{formatPaise(walletDiscountPaise)}</Text>
      </View>
    ) : null}

    <View style={styles.divider} />

    <View style={styles.line}>
      <Text style={styles.grandLabel}>{t.grandTotalLabel}</Text>
      <Text style={styles.grandValue}>{formatPaise(payableTotalPaise)}</Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    padding: SPACING.lg,
    gap: SPACING.md,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  title: {
    fontFamily: TYPOGRAPHY.titleMd.fontFamily,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    color: WARM.ink,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: WARM.mintBg,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  verifiedText: {
    color: WARM.mintInk,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  label: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: WARM.muted,
  },
  value: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
    color: WARM.ink,
    ...TABULAR,
  },
  mintText: {
    color: WARM.mintInk,
    fontWeight: '700',
  },
  mintStrongText: {
    color: WARM.mintInk,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    backgroundColor: WARM.sandBorder,
  },
  grandLabel: {
    fontFamily: TYPOGRAPHY.titleMd.fontFamily,
    fontSize: 16,
    fontWeight: '800',
    color: WARM.ink,
  },
  grandValue: {
    fontFamily: TYPOGRAPHY.headlineMd.fontFamily,
    fontSize: 20,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
});
