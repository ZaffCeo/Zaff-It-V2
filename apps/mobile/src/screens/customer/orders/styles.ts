/**
 * Styles for the orders / support screen.
 *
 * Extracted verbatim from the screen (240 of its 1,878 lines). Nothing here
 * reads component state, so this is a pure move: the only way it can change
 * behaviour is if a token changes, which is the point of keeping it separate.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

import {
  BRAND_COLORS,
  BRAND_FAMILY,
  RADII,
  RADIUS_ROLE,
  SPACING,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, TABULAR } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    backgroundColor: 'rgba(255, 253, 249, 0.9)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.8)',
    boxShadow: '0px 4px 10px rgba(150, 120, 70, 0.10)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  headerTextWrap: {
    flex: 1,
  },
  /*
   * One line each, and the title may shrink rather than wrap.
   *
   * With no bound, "Orders & Support" + its subtitle took four lines at 360dp and
   * the header grew into the first card — the state the audit screenshotted. A
   * header is chrome: it must not change height with the copy in it.
   */
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    lineHeight: Math.round(TYPOGRAPHY.headlineMd.fontSize * 1.12),
    fontWeight: '700',
  },
  headerSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: Math.round(TYPOGRAPHY.bodySm.fontSize * 1.35),
    marginTop: 2,
  },
  iconBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  supportTopBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  /* Under 380dp the Help pill costs the screen its own name: "Orders & Support" was
     ellipsised to "Orders & Supp…" and so was the subtitle. The icon keeps the
     affordance and the accessible name; only the visible word goes. */
  supportTopBtnCompact: {
    paddingHorizontal: 0,
    width: TOUCH_TARGETS.minSize,
  },
  supportTopText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
    color: BRAND_FAMILY.onBrand,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  noticeBanner: {
    padding: SPACING.md,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  card: {
    padding: SPACING.lg,
    borderRadius: RADIUS_ROLE.card,
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  orderTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  orderTitleWrap: {
    flex: 1,
  },
  orderNum: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  storeName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  statusPillText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
  },
  orderMeta: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  secondaryBtn: {
    flexGrow: 1,
    minWidth: '47%',
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  secondaryBtnText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: SPACING.xs,
  },
  invoiceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  invoiceItem: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  invoiceLabel: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  billBand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    margin: SPACING.md,
    marginBottom: 0,
  },
  billBandTitle: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: BRAND_COLORS.goldInkDeep,
  },
  billBandSub: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: BRAND_COLORS.goldInkDeep,
  },
  billBlock: { paddingHorizontal: SPACING.md, paddingTop: SPACING.sm },
  billStoreName: { fontSize: 14.5, fontWeight: '800' },
  billStoreAddr: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  billMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  billMetaCell: { width: '47%' },
  billMetaLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  billMetaValue: { fontSize: 11.5, fontWeight: '700', marginTop: 2 },
  billTableHead: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    marginHorizontal: SPACING.md,
    borderRadius: RADII.sm,
  },
  billTableHeadCell: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    width: 62,
    textAlign: 'right',
  },
  billItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    gap: 8,
  },
  billUnit: { fontSize: 11, marginTop: 1 },
  billCellNum: { fontSize: 12, width: 62, textAlign: 'right', ...TABULAR },
  billGrandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderTopWidth: 2,
  },
  billFootnote: {
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 15,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    paddingTop: 10,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  invoiceVal: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
    ...TABULAR,
  },
  grandLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  grandVal: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    ...TABULAR,
  },
  sectionLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  catChip: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catChipText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  input: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  textArea: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  /*
   * Paging footer. Centred and quiet — it is a status line, not a call to action,
   * and it sits at the end of a list where anything loud reads as an error.
   */
  pagingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 20,
  },
  pagingFooterText: { fontSize: 12, fontWeight: '600' },
});
