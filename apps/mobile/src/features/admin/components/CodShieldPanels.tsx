/**
 * The three Shield queues on the COD Vault: shortfalls, COD blocks, appeals.
 *
 * ## Why this is a component and not more screen
 *
 * `AdminVaultScreen` is a screen with an inline StyleSheet, and the structural guard
 * (rule 4) draws the line at 700 lines for that shape. These three panels are one
 * concern — "money and access the Shield engine has taken out of someone's hands" —
 * and they were pushing the deposit list off its own screen. Extracting them keeps the
 * vault readable and keeps the panels together, because they share a row shape.
 *
 * ## Why the panels are ordered this way
 *
 *   1. **Shortfalls** — a rider is blocked from new COD work until it is settled.
 *   2. **Appeals** — a customer wrote to us and is waiting for an answer.
 *   3. **Blocks** — the current state of every pause, including the ones with no
 *      appeal attached (they lapse on their own, so they are informative).
 *
 * Money blocking a rider's work outranks a customer waiting on a reply, and both
 * outrank a list of states. Each panel hides itself when it has nothing to say, so a
 * calm vault is a short vault.
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';

import { SectionCard, StatusChip, type ChromeMode } from '@/components/Chrome';
import { formatPaise } from '@zaff-it/shared/money';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import type { AppLanguage } from '@/i18n/types';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import { daysWaiting, shortfallSummary } from '@/features/admin/codShortfalls';
import { daysLeft } from '@/features/admin/codBlocks';
import { daysOpen, reviewChoices, type ShieldReview } from '@/features/admin/shieldReviews';
import type { CodShortfallFeed } from '@/features/admin/hooks/useCodShortfalls';
import type { CodBlockFeed } from '@/features/admin/hooks/useCodBlocks';
import type { ShieldReviewFeed } from '@/features/admin/hooks/useShieldReviews';

export interface CodShieldPanelsProps {
  mode: ChromeMode;
  t: ReturnType<typeof getTranslation>;
  language: AppLanguage;
  shortfalls: CodShortfallFeed;
  blocks: CodBlockFeed;
  reviews: ShieldReviewFeed;
}

const CHOICE_LABEL = {
  lift: 'vaultReviewLift',
  uphold: 'vaultReviewUphold',
  close: 'vaultReviewNoAction',
} as const;

/* --- subcomponents, declared at module scope ------------------------------ *
 * Declared inside the panel they would be a new component identity on every
 * render — the row spinner would reset and react-hooks/static-components warns,
 * correctly. They take the resolved surface instead of reading it from a closure.
 * ------------------------------------------------------------------------- */
type SurfaceTokens = typeof SURFACE_DARK | typeof SURFACE_LIGHT;

const ChoiceButton: React.FC<{
  surface: SurfaceTokens;
  label: string;
  kind: 'primary' | 'quiet';
  icon: React.ComponentProps<typeof Ionicons>['name'];
  disabled: boolean;
  busy: boolean;
  a11y: string;
  onPress: () => void;
}> = ({ surface, label, kind, icon, disabled, busy, a11y, onPress }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={a11y}
    accessibilityState={{ disabled, busy }}
    style={[
      styles.choice,
      kind === 'primary' ? styles.choicePrimary : styles.choiceQuiet,
      kind === 'quiet' && { borderColor: surface.borderStrong },
      { opacity: disabled ? 0.5 : 1 },
    ]}
  >
    {busy ? (
      <ActivityIndicator
        size="small"
        color={kind === 'primary' ? BRAND_COLORS.charcoalBlack : surface.textPrimary}
      />
    ) : (
      <Ionicons
        name={icon}
        size={16}
        color={kind === 'primary' ? BRAND_COLORS.charcoalBlack : surface.textPrimary}
      />
    )}
    <Text
      style={[
        styles.choiceText,
        { color: kind === 'primary' ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
      ]}
    >
      {label}
    </Text>
  </Pressable>
);

const Row: React.FC<{ surface: SurfaceTokens; children: React.ReactNode }> = ({
  surface,
  children,
}) => <View style={[styles.row, { borderTopColor: surface.border }]}>{children}</View>;

const Head: React.FC<{
  surface: SurfaceTokens;
  mode: ChromeMode;
  value: string;
  label: string;
  chip: string;
  tone: 'error' | 'warning' | 'info';
}> = ({ surface, mode, value, label, chip, tone }) => (
  <View style={styles.head}>
    <View style={styles.headText}>
      <Text style={[styles.headValue, { color: surface.textPrimary }]}>{value}</Text>
      <Text style={[styles.headLabel, { color: surface.textMuted }]}>{label}</Text>
    </View>
    <StatusChip mode={mode} label={chip} tone={tone} />
  </View>
);

const LoadError: React.FC<{ surface: SurfaceTokens; text: string }> = ({ surface, text }) => (
  <View
    style={[
      styles.notice,
      { backgroundColor: surface.surface2, borderColor: surface.borderStrong },
    ]}
  >
    <Ionicons name="alert-circle" size={15} color={BRAND_COLORS.goldenYellow} />
    <Text style={[styles.noticeText, { color: surface.textSecondary }]}>{text}</Text>
  </View>
);

export const CodShieldPanels: React.FC<CodShieldPanelsProps> = ({
  mode,
  t,
  language,
  shortfalls,
  blocks,
  reviews,
}) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const shortfallTotals = shortfallSummary(shortfalls.shortfalls);

  const nameOf = (name: string | null, id: string): string => name ?? id.slice(0, 8).toUpperCase();

  const actionError = shortfalls.actionError ?? blocks.actionError ?? reviews.actionError;

  return (
    <>
      {shortfalls.error !== null ? (
        <LoadError surface={surface} text={t.vaultShortfallLoadFailed} />
      ) : null}

      {shortfallTotals.count > 0 ? (
        <SectionCard mode={mode} style={styles.card}>
          <Head
            surface={surface}
            mode={mode}
            value={formatPaise(shortfallTotals.totalPaise)}
            label={t.vaultShortfallTitle}
            chip="SHORTFALL"
            tone="error"
          />
          <Text style={[styles.body, { color: surface.textSecondary }]}>
            {translateTemplate(t.vaultShortfallBody, language, {
              amount: formatPaise(shortfallTotals.totalPaise),
              count: String(shortfallTotals.count),
            })}
          </Text>

          {shortfalls.shortfalls.map((s) => {
            const label = s.orderNumber ?? `#${s.orderId.slice(0, 8).toUpperCase()}`;
            const a11y = translateTemplate(t.vaultShortfallA11y, language, {
              amount: formatPaise(s.shortfallPaise),
              order: label,
            });
            return (
              <Row surface={surface} key={s.orderId}>
                <View style={styles.rowTop}>
                  <Text style={[styles.rowTitle, { color: surface.textPrimary }]}>
                    {label} · {formatPaise(s.shortfallPaise)}
                  </Text>
                  <Text style={[styles.rowMeta, { color: surface.textMuted }]}>
                    {translateTemplate(t.vaultShortfallWaited, language, {
                      days: String(daysWaiting(s.collectedAt)),
                    })}
                  </Text>
                </View>
                <Text style={[styles.rowMeta, { color: surface.textMuted }]}>
                  <Ionicons name="bicycle" size={12} color={surface.textMuted} />{' '}
                  {s.riderName ?? nameOf(null, s.riderId)}
                </Text>
                {s.reason !== null ? (
                  <Text style={[styles.quote, { color: surface.textMuted }]} numberOfLines={2}>
                    “{s.reason}”
                  </Text>
                ) : null}
                <View style={styles.choices}>
                  <ChoiceButton
                    surface={surface}
                    label={t.vaultShortfallWaive}
                    kind="quiet"
                    icon="remove-circle-outline"
                    disabled={shortfalls.busyId !== null}
                    busy={shortfalls.busyId === s.orderId}
                    a11y={a11y}
                    onPress={() => void shortfalls.resolve(s, 'waived')}
                  />
                  <ChoiceButton
                    surface={surface}
                    label={t.vaultShortfallRecovered}
                    kind="primary"
                    icon="cash"
                    disabled={shortfalls.busyId !== null}
                    busy={shortfalls.busyId === s.orderId}
                    a11y={a11y}
                    onPress={() => void shortfalls.resolve(s, 'recovered')}
                  />
                </View>
              </Row>
            );
          })}
        </SectionCard>
      ) : null}

      {reviews.error !== null ? (
        <LoadError surface={surface} text={t.vaultReviewLoadFailed} />
      ) : null}

      {reviews.reviews.length > 0 ? (
        <SectionCard mode={mode} style={styles.card}>
          <Head
            surface={surface}
            mode={mode}
            value={String(reviews.reviews.length)}
            label={t.vaultReviewsTitle}
            chip="APPEALS"
            tone="warning"
          />
          <Text style={[styles.body, { color: surface.textSecondary }]}>{t.vaultReviewsBody}</Text>

          {reviews.reviews.map((review: ShieldReview) => {
            const choices = reviewChoices(review);
            const label = nameOf(review.name, review.customerId);
            const a11y = translateTemplate(t.vaultReviewA11y, language, { name: label });
            return (
              <Row surface={surface} key={review.id}>
                <View style={styles.rowTop}>
                  <Text style={[styles.rowTitle, { color: surface.textPrimary }]}>{label}</Text>
                  <Text style={[styles.rowMeta, { color: surface.textMuted }]}>
                    {translateTemplate(t.vaultReviewWaited, language, {
                      days: String(daysOpen(review.createdAt)),
                    })}
                  </Text>
                </View>
                <Text style={[styles.quote, { color: surface.textSecondary }]} numberOfLines={3}>
                  {review.summary}
                </Text>
                {choices.length === 0 ? (
                  <Text style={[styles.rowMeta, { color: surface.textMuted }]}>
                    {t.vaultReviewOther}
                  </Text>
                ) : (
                  <View style={styles.choices}>
                    {choices.map((choice) => (
                      <ChoiceButton
                        surface={surface}
                        key={choice.action}
                        label={t[CHOICE_LABEL[choice.kind]]}
                        kind={choice.kind === 'lift' ? 'primary' : 'quiet'}
                        icon={
                          choice.kind === 'lift'
                            ? 'lock-open'
                            : choice.kind === 'uphold'
                              ? 'lock-closed'
                              : 'remove'
                        }
                        disabled={reviews.busyId !== null}
                        busy={reviews.busyId === review.id}
                        a11y={a11y}
                        onPress={() => void reviews.resolve(review, choice.action)}
                      />
                    ))}
                  </View>
                )}
              </Row>
            );
          })}
        </SectionCard>
      ) : null}

      {blocks.error !== null ? (
        <LoadError surface={surface} text={t.vaultBlockedLoadFailed} />
      ) : null}

      {blocks.blocks.length > 0 ? (
        <SectionCard mode={mode} style={styles.card}>
          <Head
            surface={surface}
            mode={mode}
            value={String(blocks.blocks.length)}
            label={t.vaultBlockedTitle}
            chip="COD BLOCK"
            tone="info"
          />
          <Text style={[styles.body, { color: surface.textSecondary }]}>{t.vaultBlockedBody}</Text>

          {blocks.blocks.map((b) => {
            const label = nameOf(b.name, b.customerId);
            const a11y = translateTemplate(t.vaultBlockedA11y, language, { name: label });
            return (
              <Row surface={surface} key={b.customerId}>
                <View style={styles.rowTop}>
                  <Text style={[styles.rowTitle, { color: surface.textPrimary }]}>{label}</Text>
                  <Text style={[styles.rowMeta, { color: surface.textMuted }]}>
                    {translateTemplate(t.vaultBlockedUntil, language, {
                      days: String(daysLeft(b.restrictedUntil)),
                    })}
                    {b.band !== null ? ` · ${b.band.toUpperCase()}` : ''}
                  </Text>
                </View>
                {b.reason !== null ? (
                  <Text style={[styles.quote, { color: surface.textMuted }]} numberOfLines={2}>
                    {b.reason}
                  </Text>
                ) : null}
                <View style={styles.choices}>
                  <ChoiceButton
                    surface={surface}
                    label={t.vaultBlockedLift}
                    kind="quiet"
                    icon="lock-open"
                    disabled={blocks.busyId !== null}
                    busy={blocks.busyId === b.customerId}
                    a11y={a11y}
                    onPress={() => void blocks.lift(b)}
                  />
                </View>
              </Row>
            );
          })}
        </SectionCard>
      ) : null}

      {actionError !== null ? <LoadError surface={surface} text={actionError} /> : null}
    </>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  headText: { gap: 2, flex: 1 },
  headValue: { ...TYPOGRAPHY.headlineMd, fontWeight: '900' },
  headLabel: { ...TYPOGRAPHY.captionMin },
  body: { ...TYPOGRAPHY.bodySm },
  row: {
    gap: SPACING.xxs,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rowTitle: { ...TYPOGRAPHY.bodySm, fontWeight: '700', flex: 1 },
  rowMeta: { ...TYPOGRAPHY.captionMin },
  quote: { ...TYPOGRAPHY.bodySm, fontStyle: 'italic' },
  choices: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xxs },
  choice: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  choicePrimary: { backgroundColor: BRAND_COLORS.goldenYellow },
  choiceQuiet: { backgroundColor: 'transparent', borderWidth: 1.5 },
  choiceText: { ...TYPOGRAPHY.labelMd },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  noticeText: { ...TYPOGRAPHY.bodySm, flex: 1 },
});
