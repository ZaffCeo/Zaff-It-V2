/**
 * The vertical queue — laundry and medicine orders waiting on a human.
 *
 * Rendered inside the ops board ("Radar"), which is the surface an operator opens to
 * ask "what needs me now": the exception list answers it for grocery orders, and this
 * answers it for the two verticals. It is a section rather than a screen because the
 * admin dock is a fixed seven tabs with the raised disc centred — an eighth tab would
 * push the disc off-centre to balance a queue that is usually empty.
 *
 * One row, one obvious action: the next legal step. Branches that the server allows
 * (`reject` for a missing Schedule H prescription, `cancel` before pickup) appear as
 * quieter secondary buttons, never as a dropdown that would hide them.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';

import {
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import {
  VERTICAL_LABELS,
  countByVertical,
  nextSteps,
  statusLabel,
  waitingHours,
  type NextStep,
  type VerticalOrder,
} from '@/features/admin/verticalOrders';

export interface VerticalOrderQueueProps {
  /**
   * The section heading, from the dictionary.
   *
   * The rest of this component's copy is English by the admin-surface decision
   * (docs/FRONTEND_AUDIT_2026-11-26.md §4: admins are internal and read English),
   * and those strings are recorded — deliberately, one by one — in
   * `scripts/i18n-baseline.json` rather than translated. Baselined is not the same
   * as ignored: the ratchet still fails if more English copy appears here, and each
   * of the six can be translated later without touching this notice. But
   * a heading is the one string the audit counts, so it goes through the catalog
   * rather than raising the untranslated ceiling by one for a title.
   */
  title: string;
  /** `null` while the queue has never loaded — the section then draws nothing. */
  orders: VerticalOrder[] | null;
  busyId?: string | null;
  error?: string | null;
  actionError?: string | null;
  onAdvance?: (order: VerticalOrder, nextStatus: string) => Promise<void> | void;
  /** Injected by tests; the view never reads the clock itself. */
  now?: number;
}

const TONE: Record<NextStep['kind'], { bg: string; fg: string }> = {
  advance: { bg: SURFACE_DARK.brandOnDark, fg: SURFACE_DARK.background },
  reject: { bg: STATUS_COLORS.errorBgDark, fg: STATUS_COLORS.errorBright },
  cancel: { bg: SURFACE_DARK.surface2, fg: SURFACE_DARK.textSecondary },
};

const StepButton: React.FC<{
  step: NextStep;
  order: VerticalOrder;
  disabled: boolean;
  onPress: () => void;
}> = ({ step, order, disabled, onPress }) => {
  const tone = TONE[step.kind];
  const label = statusLabel(order.vertical, step.status);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={`${label} — ${VERTICAL_LABELS[order.vertical]} order ${order.id.slice(0, 8)}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.step,
        { backgroundColor: tone.bg },
        pressed && styles.stepPressed,
        disabled && styles.stepDisabled,
      ]}
    >
      <Text style={[styles.stepText, { color: tone.fg }]}>{label}</Text>
    </Pressable>
  );
};

export const VerticalOrderQueue: React.FC<VerticalOrderQueueProps> = ({
  title,
  orders,
  busyId = null,
  error = null,
  actionError = null,
  onAdvance,
  now,
}) => {
  /* Read once, at mount: the wait is shown in whole hours, so a clock read on every
   * render would only make the component impure for no visible benefit. */
  const [mountedAt] = useState(() => Date.now());
  const clock = now ?? mountedAt;
  /* `null` is "we do not know yet". Drawing an empty state for it would be a claim
   * the caller has not made. */
  if (orders === null) return null;

  const counts = countByVertical(orders);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.count}>
          {counts.laundry} laundry · {counts.medicine} medicine
        </Text>
      </View>

      {error !== null ? (
        <Text style={styles.error}>{error}</Text>
      ) : orders.length === 0 ? (
        <Text style={styles.body}>
          Nothing waiting. A laundry or medicine order appears here the moment it is placed.
        </Text>
      ) : (
        orders.map((order) => {
          const steps = nextSteps(order.vertical, order.status);
          const busy = busyId === order.id;
          return (
            <View key={order.id} style={styles.row}>
              <View style={styles.rowTop}>
                <View style={styles.rowTitleBlock}>
                  <Text style={styles.rowTitle}>
                    {VERTICAL_LABELS[order.vertical]} · {order.id.slice(0, 8).toUpperCase()}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {statusLabel(order.vertical, order.status)} · waiting{' '}
                    {waitingHours(order.createdAt, clock)}h
                    {order.slot !== null ? ` · ${order.slot}` : ''}
                    {order.itemCount > 0
                      ? ` · ${order.itemCount} ${order.vertical === 'laundry' ? 'pcs' : 'items'}`
                      : ''}
                  </Text>
                </View>
                <Text style={styles.amount}>{formatPaise(order.amountPaise)}</Text>
              </View>

              {steps.length === 0 ? (
                <Text style={styles.body}>No further step — this order is already finished.</Text>
              ) : busy ? (
                <ActivityIndicator color={SURFACE_DARK.brandOnDark} style={styles.spinner} />
              ) : (
                <View style={styles.steps}>
                  {steps.map((step) => (
                    <StepButton
                      key={step.status}
                      step={step}
                      order={order}
                      /* One write at a time across the whole queue: two taps in flight
                       * would race the reload and could double-apply a transition. */
                      disabled={busyId !== null}
                      onPress={() => void onAdvance?.(order, step.status)}
                    />
                  ))}
                </View>
              )}
            </View>
          );
        })
      )}

      {actionError !== null && <Text style={styles.error}>{actionError}</Text>}

      <View style={styles.footnoteRow}>
        <Ionicons name="information-circle-outline" size={14} color={SURFACE_DARK.textMuted} />
        <Text style={styles.footnote}>
          Every step is checked again on the server. A refused move means the order already changed.
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  count: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },

  row: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.sm,
  },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  rowTitleBlock: { flex: 1, gap: SPACING.xxs },
  rowTitle: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  rowMeta: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  amount: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary, fontVariant: ['tabular-nums'] },

  steps: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  step: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPressed: { opacity: 0.85 },
  stepDisabled: { opacity: 0.5 },
  stepText: { ...TYPOGRAPHY.labelMd },
  spinner: { alignSelf: 'flex-start' },

  body: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary },
  error: { ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright },
  footnoteRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  footnote: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted, flex: 1 },
});
