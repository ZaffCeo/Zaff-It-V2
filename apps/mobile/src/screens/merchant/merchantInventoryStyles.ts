/**
 * Styles for the merchant inventory screen — split out because the screen passed
 * the 700-line budget, and a file that long is where two copies of the same
 * `productName` style come from.
 */
import { StyleSheet } from 'react-native';
import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: SURFACE_DARK.background,
  },
  container: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
  },
  headerBlock: {
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: SURFACE_DARK.border,
  },
  screenTitle: {
    ...TYPOGRAPHY.headlineLg,
    color: SURFACE_DARK.textPrimary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: TOUCH_TARGETS.recommendedSize,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  addBtnText: {
    ...TYPOGRAPHY.bodySm,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
  },
  screenSubtitle: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textMuted,
  },
  searchInput: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    ...TYPOGRAPHY.bodyMd,
  },
  filterRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  filterChip: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  filterChipText: {
    ...TYPOGRAPHY.labelMd,
    color: SURFACE_DARK.textSecondary,
  },
  filterChipTextActive: {
    color: SURFACE_DARK.onPrimary,
  },
  listContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  productCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.cardPadding,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  photoSlotFallback: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: SURFACE_DARK.surface2,
  },
  productTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  productInfoCol: {
    flex: 1,
    gap: SPACING.xxs,
  },
  skuText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
    fontVariant: ['tabular-nums'],
  },
  productName: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
  },
  unitPriceText: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  /* Quieter than the price: an attribution is a legal line, not merchandising. */
  photoCreditText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
  },
  stockBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  stockBadgeText: {
    ...TYPOGRAPHY.captionMin,
  },
  metricsAndStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
  },
  stockMetricsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: SPACING.md,
  },
  metricCell: {
    gap: SPACING.xxs,
  },
  metricLabel: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textMuted,
  },
  metricValue: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  stepperGroup: {
    flexDirection: 'row',
    gap: SPACING.sm,
    alignItems: 'center',
  },
  stepperBtn: {
    minWidth: TOUCH_TARGETS.recommendedSize,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  stepperBtnPlus: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  stepperBtnText: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.textPrimary,
  },
  stepperBtnPlusText: {
    color: SURFACE_DARK.onPrimary,
  },
  stateContainer: {
    flex: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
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
  retryBtn: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    ...TYPOGRAPHY.labelLg,
    color: SURFACE_DARK.onPrimary,
  },
  skeletonBar: {
    height: 48,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
  },
  skeletonCard: {
    height: 118,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_DARK.surface2,
  },
  barcodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  barcodeInput: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    paddingHorizontal: SPACING.md,
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  barcodeBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    justifyContent: 'center',
    alignItems: 'center',
  },
  barcodeBtnText: {
    color: BRAND_FAMILY.onBrand,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
  },
  barcodeStatusText: {
    marginTop: SPACING.xs,
    color: SURFACE_DARK.brandOnDark,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
  },
});
