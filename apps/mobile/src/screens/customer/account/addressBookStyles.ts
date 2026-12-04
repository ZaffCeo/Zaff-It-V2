/**
 * Styles for the address book, lifted out of the screen verbatim.
 *
 * Pure move: the sheet reads five tokens and no component state, and no value
 * changed. The screen keeps the address form's own inline styles, which depend
 * on which field is focused.
 */
import { StyleSheet } from 'react-native';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  backBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTopBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  addTopBtnText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.charcoalBlack,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  card: {
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: SPACING.sm,
  },
  sectionLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  input: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  addrTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  addrLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  addrLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  defaultPill: {
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  defaultPillText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.charcoalBlack,
  },
  serviceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  serviceBadgeText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
  addrLine: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  addrMeta: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  selectBtn: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  selectBtnText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  searchRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  searchInput: {
    flex: 1,
  },
  searchBtn: {
    minWidth: TOUCH_TARGETS.recommendedSize,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
  },
  geoList: {
    gap: SPACING.xs,
  },
  geoRow: {
    minHeight: TOUCH_TARGETS.minSize,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  geoText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  chipRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  labelChip: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    minWidth: 76,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelChipText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  splitRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  splitInput: {
    flex: 1,
  },
  geoLabel: {
    ...TYPOGRAPHY.labelMd,
    letterSpacing: 0.5,
  },
  geoSearchRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    alignItems: 'center',
  },
  geoSearchBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  geoResults: {
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  geoResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
  },
  geoTextSub: {
    ...TYPOGRAPHY.bodySm,
    marginTop: 1,
  },
  geoResultFull: {
    ...TYPOGRAPHY.bodySm,
  },
  geoNote: {
    ...TYPOGRAPHY.bodySm,
    lineHeight: 18,
  },
});
