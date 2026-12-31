/**
 * One order on the merchant's board: header, lines, money, the customer's
 * out-of-stock instruction (258), and the kitchen's next-step buttons.
 *
 * Extracted from MerchantOrdersScreen (which was at its line budget) — the
 * card is pure presentation: it renders the record it is handed and reports
 * taps back. All status writes stay in useMerchantOrders.
 *
 * The substitution line is printed on EVERY card, not just deviations from
 * the default: at packing time the difference between "call first", "ok to
 * substitute" and "never substitute" is the whole decision, and a shop
 * should never have to guess which order it is holding.
 */
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  ORDER_STATUS_TOKENS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import type { MerchantOrderRecord } from '@/features/merchant/types';

type ProcT = ReturnType<typeof getTranslation>;

export interface MerchantOrderCardProps {
  item: MerchantOrderRecord;
  t: ProcT;
  busy?: boolean;
  onRejectRequest: (orderId: string) => void;
  onAccept: (orderId: string) => void;
  onTransition: (orderId: string, next: 'packing' | 'ready_for_pickup') => void;
}

export const MerchantOrderCard = ({
  item,
  t,
  busy = false,
  onRejectRequest,
  onAccept,
  onTransition,
}: MerchantOrderCardProps) => {
  const isBusy = Boolean(busy);
  const busyOpacity = isBusy ? 0.55 : 1;
  const statusToken =
    item.status === 'ready_for_pickup'
      ? ORDER_STATUS_TOKENS.dispatched
      : ORDER_STATUS_TOKENS[item.status];

  const consentLabel =
    item.substitutionConsent === 'allow'
      ? t.moConsentAllow
      : item.substitutionConsent === 'never'
        ? t.moConsentNever
        : t.moConsentAsk;
  const consentColor =
    item.substitutionConsent === 'allow'
      ? BRAND_COLORS.electricGreen
      : item.substitutionConsent === 'never'
        ? STATUS_COLORS.errorBright
        : SURFACE_DARK.textSecondary;

  return (
    <View style={styles.orderCard}>
      <View style={styles.orderHeaderRow}>
        <View>
          <Text style={styles.orderCode}>#{item.orderCode}</Text>
          <Text style={styles.orderLocality}>{item.customerLocality}</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: statusToken.bgDark }]}>
          <Text style={[styles.statusBadgeText, { color: statusToken.color }]}>
            {item.status.replace(/_/g, ' ').toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.itemsBox}>
        {item.items.map((line, idx) => (
          <Text key={`${item.id}-${idx}`} style={styles.itemLine}>
            {line.qty}× {line.name} ({line.unitLabel})
          </Text>
        ))}
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.totalText}>{formatPaise(item.totalPaise, { fixed: true })}</Text>
        <Text style={styles.paymentPill}>{item.paymentMode}</Text>
        {item.status !== 'cancelled' && item.status !== 'ready_for_pickup' && (
          <Text style={styles.slaText}>SLA {item.prepMinutesRemaining}m left</Text>
        )}
      </View>

      <View style={styles.consentRow}>
        <Ionicons name="swap-horizontal-outline" size={14} color={consentColor} />
        <Text style={[styles.consentText, { color: consentColor }]}>{consentLabel}</Text>
      </View>

      {item.rejectReason ? (
        <Text style={styles.rejectNote}>Rejected: {item.rejectReason}</Text>
      ) : null}

      {/* State Transition CTAs (>=44dp / 52dp) */}
      {item.status === 'placed' && (
        <View style={styles.ctaRow}>
          <TouchableOpacity
            style={[styles.rejectBtn, { opacity: busyOpacity }]}
            onPress={() => onRejectRequest(item.id)}
            disabled={isBusy}
            accessibilityRole="button"
            accessibilityState={{ disabled: isBusy, busy: isBusy }}
            accessibilityLabel={`Reject order ${item.orderCode ?? ''}`.trim()}
          >
            <Text style={styles.rejectBtnText}>Reject</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.acceptBtn, { opacity: busyOpacity }]}
            onPress={() => onAccept(item.id)}
            disabled={isBusy}
            accessibilityRole="button"
            accessibilityState={{ disabled: isBusy, busy: isBusy }}
            accessibilityLabel={`${t.moAcceptOrder} ${item.orderCode ?? ''}`.trim()}
          >
            <Text style={styles.acceptBtnText}>{t.moAcceptOrder}</Text>
          </TouchableOpacity>
        </View>
      )}

      {item.status === 'payment_pending' ? (
        <Text style={styles.slaText}>{t.moAwaitingPayment}</Text>
      ) : null}

      {item.status === 'accepted' && (
        <TouchableOpacity
          style={[styles.primaryBtn, { opacity: busyOpacity }]}
          onPress={() => onTransition(item.id, 'packing')}
          disabled={isBusy}
          accessibilityRole="button"
          accessibilityState={{ disabled: isBusy, busy: isBusy }}
          accessibilityLabel={`${t.moStartPacking} ${item.orderCode ?? ''}`.trim()}
        >
          <Text style={styles.primaryBtnText}>{t.moStartPacking}</Text>
        </TouchableOpacity>
      )}

      {item.status === 'packing' && (
        <TouchableOpacity
          style={[styles.readyBtn, { opacity: busyOpacity }]}
          onPress={() => onTransition(item.id, 'ready_for_pickup')}
          disabled={isBusy}
          accessibilityRole="button"
          accessibilityState={{ disabled: isBusy, busy: isBusy }}
          accessibilityLabel={`${t.moMarkReady} ${item.orderCode ?? ''}`.trim()}
        >
          <Text style={styles.readyBtnText}>{t.moMarkReady}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  orderCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  orderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderCode: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  orderLocality: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  statusBadgeText: { ...TYPOGRAPHY.captionMin },
  itemsBox: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  itemLine: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  totalText: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  paymentPill: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textSecondary,
    backgroundColor: SURFACE_DARK.surface3,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  slaText: {
    ...TYPOGRAPHY.labelMd,
    color: STATUS_COLORS.warningBright,
    marginLeft: 'auto',
    fontVariant: ['tabular-nums'],
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  consentText: { ...TYPOGRAPHY.bodySm, fontWeight: '600' },
  rejectNote: { ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright },
  ctaRow: { flexDirection: 'row', gap: SPACING.md },
  rejectBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: STATUS_COLORS.errorBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: { ...TYPOGRAPHY.labelLg, color: STATUS_COLORS.errorBright },
  acceptBtn: {
    flex: 2,
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
  primaryBtn: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  primaryBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  readyBtn: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
});
