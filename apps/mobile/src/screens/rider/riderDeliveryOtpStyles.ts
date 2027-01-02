/**
 * Styles for the rider handover screen.
 *
 * Extracted verbatim from an 888-line file that carried its own StyleSheet — the
 * structure gate's screen budget (see docs/CODE_STRUCTURE.md). Nothing here reads
 * state, so the only way this can change behaviour is a token change, which is
 * exactly why it is kept apart from the logic.
 */
import { StyleSheet } from 'react-native';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: SURFACE_DARK.background },
  container: { padding: SPACING.screenPadding, gap: SPACING.lg, paddingBottom: SPACING.xxl },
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
  failureBtn: {
    alignItems: 'center',
    marginTop: SPACING.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  failureBtnText: {
    color: SURFACE_DARK.textMuted,
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  failureSheet: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    padding: SPACING.lg,
  },
  failureHint: {
    color: SURFACE_DARK.textMuted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: SPACING.sm,
  },
  failureDetailInput: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    color: SURFACE_DARK.textPrimary,
    fontSize: 13,
    marginTop: SPACING.sm,
    minHeight: 64,
    padding: SPACING.md,
    textAlignVertical: 'top',
  },
  headerCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.xs,
  },
  eyebrow: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.brandOnDark },
  orderCode: {
    ...TYPOGRAPHY.headlineLg,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  localityText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  /* The customer's handover choice, on the handover screen. Gold on the dark
   * surface: this is instructed, not decorative. */
  handoverCard: {
    marginTop: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    gap: SPACING.xxs,
  },
  /* `brandOnDark`, not the raw brand: the gold is a fill on this surface, and as
   * text it fails AA on every palette except makrana (tokens.ts measures it). */
  handoverLabel: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.brandOnDark },
  handoverNote: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary },
  handoverHint: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  upiBanner: {
    backgroundColor: STATUS_COLORS.successBgDark,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
  },
  upiBannerText: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.electricGreenLight },
  otpCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  sectionTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  otpHint: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  otpBoxesRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md },
  otpDigitBox: {
    flex: 1,
    height: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitBoxFilled: { borderColor: BRAND_COLORS.goldenYellow },
  otpDigitText: {
    ...TYPOGRAPHY.headlineLg,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  otpInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.titleMd,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  errorText: { ...TYPOGRAPHY.bodySm, color: STATUS_COLORS.errorBright },
  ctaGreen56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  ctaGreen56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
  ctaPrimary56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  ctaPrimary56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  successBanner: {
    backgroundColor: STATUS_COLORS.successBgDark,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: BRAND_COLORS.electricGreen,
    gap: SPACING.xs,
  },
  successTitle: { ...TYPOGRAPHY.headlineMd, color: BRAND_COLORS.electricGreenLight },
  successSub: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary },
  earningsCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.sm,
  },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lineLabel: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  lineValue: {
    ...TYPOGRAPHY.bodyMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  divider: { height: 1, backgroundColor: SURFACE_DARK.border, marginVertical: SPACING.xs },
  totalLabel: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  totalValue: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  codCashValue: {
    ...TYPOGRAPHY.labelLg,
    color: STATUS_COLORS.warningBright,
    fontVariant: ['tabular-nums'],
  },
});
