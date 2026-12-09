/**
 * Styles for `RiderShiftKycScreen`.
 *
 * Extracted in round 61 because the screen crossed the 700-line inline-StyleSheet
 * threshold that `scripts/check-structure.mjs` enforces. The Prettier sweep pushed
 * it over by re-wrapping JSX attributes — the code is identical, the lines are not
 * — and the rule exists precisely so a big screen does not also carry its padding.
 * The styles moved verbatim; nothing was renumbered or renamed.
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
  backChip: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18,20,22,0.10)',
    marginRight: 8,
  },
  headerCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.xs,
  },
  eyebrow: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.goldenYellow, letterSpacing: 0.8 },
  riderName: { ...TYPOGRAPHY.headlineLg, color: SURFACE_DARK.textPrimary },
  riderMeta: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  sectionCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  statusBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  statusBadgeText: { ...TYPOGRAPHY.captionMin },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  docInfo: { flex: 1, gap: SPACING.xxs },
  docLabel: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  docDetail: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  docPill: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: RADII.sm },
  docPillText: { ...TYPOGRAPHY.captionMin },
  gateDescription: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  selfieVerifiedBox: {
    backgroundColor: STATUS_COLORS.successBgDark,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: BRAND_COLORS.electricGreen,
  },
  selfieVerifiedText: { ...TYPOGRAPHY.labelMd, color: BRAND_COLORS.electricGreenLight },
  selfieCta: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selfieCtaRetake: {
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
  },
  selfieCtaText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  selfieCtaRetakeText: { color: SURFACE_DARK.textPrimary },
  gateFooter: { gap: SPACING.sm },
  gateWarningText: {
    ...TYPOGRAPHY.bodySm,
    color: STATUS_COLORS.warningBright,
    textAlign: 'center',
  },
  goOnlineBtn: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  goOnlineBtnLocked: { backgroundColor: SURFACE_DARK.surface3, opacity: 0.65 },
  goOnlineBtnActive: { backgroundColor: BRAND_COLORS.electricGreen },
  goOnlineBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
  riderPrimaryBtn: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riderPrimaryBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  stateContainer: {
    flex: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
  },
  stateTitle: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary, textAlign: 'center' },
  stateBody: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary, textAlign: 'center' },
  skeletonWrap: { padding: SPACING.screenPadding, gap: SPACING.md },
  skeletonCard: { height: 140, borderRadius: RADII.lg, backgroundColor: SURFACE_DARK.surface2 },
});
