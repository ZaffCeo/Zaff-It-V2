/**
 * Layout for OrderTrackingScreen.
 *
 * Extracted from the screen: this file was carrying both the layout and a
 * StyleSheet, so the reader had to skip hundreds of lines of padding to reach
 * the logic. Style objects hold no state, which is why this move is provable by
 * tsc and the export build rather than by testing.
 * See docs/CODE_STRUCTURE.md.
 */
import { StyleSheet } from 'react-native';
import { BRAND_FAMILY, BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.electricGreenSurface,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
  },
  liveText: {
    color: BRAND_COLORS.electricGreen,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
  },
  pad: {
    padding: SPACING.screenPadding,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
  },
  card: {
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: SPACING.md,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  orderNumLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
  },
  statusHeadline: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
    marginTop: 4,
  },
  etaBox: {
    backgroundColor: BRAND_COLORS.charcoalBlack,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    alignItems: 'flex-end',
  },
  etaLabelRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  otpHint: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '600',
  },
  etaBoxLabel: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
  etaBoxValue: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  otpBadge: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  otpBadgeText: {
    color: BRAND_FAMILY.onBrand,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  stepIndicatorCol: {
    alignItems: 'center',
  },
  stepCircle: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLine: {
    width: 2,
    height: 28,
    marginVertical: 2,
  },
  stepTextCol: {
    flex: 1,
    paddingTop: 2,
    paddingBottom: SPACING.md,
  },
  stepTitle: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
});
