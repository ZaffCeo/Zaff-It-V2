/**
 * Layout for MerchantDashboardScreen.
 *
 * 378 lines of style objects sat between the view component and the screen
 * component, which made the file's shape hard to follow — the reader had to
 * skip four hundred lines of padding to find the thing that wires the hook.
 * Same treatment as servicesStyles.ts; no state, so tsc and the export build
 * are the proof it did not change behaviour.
 */
import { StyleSheet } from 'react-native';
import { BRAND_COLORS, ELEVATION, GLOW, RADII, SPACING, STATUS_COLORS, SURFACE_DARK, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: SURFACE_DARK.background,
  },
  scroll: {
    flex: 1,
  },
  container: {
    padding: SPACING.screenPadding,
    gap: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  headerCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    ...ELEVATION.sm,
  },
  headerLogoTile: {
    width: 52,
    height: 52,
    borderRadius: RADII.md,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  headerLogoImage: {
    width: 44,
    height: 32,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.electricGreen,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.pureWhite,
  },
  livePillText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  headerTextCol: {
    flex: 1,
    gap: SPACING.xxs,
  },
  storeLabel: {
    ...TYPOGRAPHY.captionMin,
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 0.8,
  },
  storeName: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.textPrimary,
  },
  storeLocality: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textMuted,
  },
  toggleWrapper: {
    alignItems: 'flex-end',
    gap: SPACING.xs,
  },
  statusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
    minHeight: 24,
    justifyContent: 'center',
  },
  statusPillText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.onSuccess,
    fontWeight: '700',
  },
  switchTouchBox: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slaCard: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    borderWidth: 1,
    borderColor: BRAND_COLORS.electricGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  slaCardWarning: {
    borderColor: STATUS_COLORS.warningBright,
  },
  slaCardCritical: {
    borderColor: STATUS_COLORS.errorBright,
    backgroundColor: STATUS_COLORS.errorBgDark,
  },
  slaLeft: {
    flex: 1,
    gap: SPACING.xs,
  },
  slaEyebrow: {
    ...TYPOGRAPHY.labelMd,
    color: SURFACE_DARK.textPrimary,
  },
  slaSubtext: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textSecondary,
  },
  slaTimerBox: {
    alignItems: 'flex-end',
  },
  slaTimerText: {
    ...TYPOGRAPHY.headlineLg,
    color: BRAND_COLORS.electricGreenLight,
    fontVariant: ['tabular-nums'],
  },
  slaTimerCaption: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
  },
  revenueCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  revenueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionLabel: {
    ...TYPOGRAPHY.labelMd,
    color: SURFACE_DARK.textMuted,
  },
  updatedText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
  },
  revenueValue: {
    ...TYPOGRAPHY.displayLg,
    color: BRAND_COLORS.goldenYellow,
    fontVariant: ['tabular-nums'],
  },
  splitRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  splitPill: {
    flex: 1,
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  splitLabel: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
  },
  splitValue: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  ordersSummaryCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  ordersHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalOrdersBadge: {
    ...TYPOGRAPHY.labelMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  kpiGrid: {
    flexDirection: 'row',
    backgroundColor: SURFACE_DARK.canvasLowest,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    paddingVertical: SPACING.md,
    ...ELEVATION.sm,
  },
  kpiBox: {
    flex: 1,
    alignItems: 'center',
    gap: SPACING.xs,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: SURFACE_DARK.borderStrong,
  },
  kpiNumber: {
    ...TYPOGRAPHY.headlineLg,
    fontVariant: ['tabular-nums'],
  },
  kpiLabel: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textSecondary,
  },
  actionsColumn: {
    gap: SPACING.md,
  },
  primaryCta: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    ...GLOW.gold,
  },
  primaryCtaText: {
    ...TYPOGRAPHY.labelLg,
    color: SURFACE_DARK.onPrimary,
  },
  secondaryCta: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  secondaryCtaText: {
    ...TYPOGRAPHY.labelLg,
    color: SURFACE_DARK.textPrimary,
  },
  stateContainer: {
    flex: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
  },
  stateBadge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
  },
  stateBadgeText: {
    ...TYPOGRAPHY.captionMin,
  },
  stateTitle: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.textPrimary,
    textAlign: 'center',
  },
  stateBody: {
    ...TYPOGRAPHY.bodyMd,
    color: SURFACE_DARK.textSecondary,
    textAlign: 'center',
  },
  skeletonHeader: {
    height: 84,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_DARK.surface2,
  },
  skeletonCardLg: {
    height: 150,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_DARK.surface2,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  skeletonCardSm: {
    flex: 1,
    height: 96,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_DARK.surface2,
  },
  skeletonCardMd: {
    height: 120,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_DARK.surface2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    backgroundColor: SURFACE_DARK.surface3,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
  },
  modalTitle: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.textPrimary,
  },
  modalBody: {
    ...TYPOGRAPHY.bodyMd,
    color: SURFACE_DARK.textSecondary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
  },
  modalCancelText: {
    ...TYPOGRAPHY.labelLg,
    color: SURFACE_DARK.textPrimary,
  },
  modalConfirmBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    ...TYPOGRAPHY.labelLg,
    color: BRAND_COLORS.pureWhite,
  },
});

/**
 * The screen the merchant tab mounts.
 *
 * `MerchantDashboardView` renders whatever metrics it is handed. Nothing handed
 * it any, so it showed `DEFAULT_METRICS` — 42 orders, ₹18,452.50 revenue, and a
 * hardcoded "ZAFF Partner" heading that ignored the store's real name — under a
 * banner admitting the numbers were samples. A shop cannot run on samples.
 */
