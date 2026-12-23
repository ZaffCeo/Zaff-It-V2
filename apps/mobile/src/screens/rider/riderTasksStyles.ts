/**
 * Layout for RiderTasksScreen.
 *
 * Extracted from the screen: this file was carrying both the layout and a
 * StyleSheet, so the reader had to skip hundreds of lines of padding to reach
 * the logic. Style objects hold no state, which is why this move is provable by
 * tsc and the export build rather than by testing.
 * See docs/CODE_STRUCTURE.md.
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
  dutyBar: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dutyTextCol: { flex: 1, gap: SPACING.xxs },
  dutyLabel: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  dutyStateText: { ...TYPOGRAPHY.titleMd },
  switchBox: {
    minWidth: TOUCH_TARGETS.recommendedSize,
    minHeight: TOUCH_TARGETS.recommendedSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    alignItems: 'center',
    gap: SPACING.md,
  },
  taskCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    gap: SPACING.md,
  },
  taskHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  taskEyebrow: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.brandOnDark },
  orderCode: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  countdownBadge: {
    minWidth: TOUCH_TARGETS.recommendedSize,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.warningBgDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  countdownText: {
    ...TYPOGRAPHY.titleMd,
    color: STATUS_COLORS.warningBright,
    fontVariant: ['tabular-nums'],
  },
  activeBadge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
    backgroundColor: STATUS_COLORS.successBgDark,
  },
  activeBadgeText: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.electricGreenLight },
  payoutRow: {
    flexDirection: 'row',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  payoutCell: { flex: 1, gap: SPACING.xxs },
  cellLabel: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  payoutValue: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  metricValue: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  routeBox: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  routeStop: { gap: SPACING.xxs },
  stopTag: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.brandOnDark },
  stopTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  stopAddress: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary },
  routeDivider: { height: 1, backgroundColor: SURFACE_DARK.border },
  offerCtaRow: { flexDirection: 'row', gap: SPACING.md },
  declineBtn56: {
    flex: 1,
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: STATUS_COLORS.errorBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtn56Text: { ...TYPOGRAPHY.labelLg, color: STATUS_COLORS.errorBright },
  acceptBtn56: {
    flex: 2,
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.electricGreen,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  acceptBtn56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onSuccess },
  activeCtaStack: { gap: SPACING.md },
  /*
   * The map sits directly above the CTA stack and shares its horizontal inset, so
   * the two read as one block: "here it is, now go".
   */
  liveMap: { marginHorizontal: 16, marginBottom: 12 },
  /*
   * The lazy map's ground. The same dark surface the map paints itself, so the
   * chunk loading reads as "the map is arriving" and never as a white flash.
   */
  liveMapSkeleton: { height: 190, borderRadius: 16, backgroundColor: SURFACE_DARK.surface2 },

  osmNavBtn56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  osmNavBtn56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.brandOnDark },
  ctaPrimary56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  ctaPrimary56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  ctaSecondary56: {
    minHeight: TOUCH_TARGETS.riderActionHeight,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  ctaSecondary56Text: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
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
  skeletonBar: { height: 72, borderRadius: RADII.lg, backgroundColor: SURFACE_DARK.surface2 },
  skeletonCard: { height: 280, borderRadius: RADII.lg, backgroundColor: SURFACE_DARK.surface2 },
  sosFab: {
    position: 'absolute',
    bottom: 96,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    elevation: 6,
    shadowColor: '#DC2626',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  sosFabText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
