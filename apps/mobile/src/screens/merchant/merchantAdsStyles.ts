/**
 * Layout for MerchantAdsScreen.
 *
 * Extracted from the screen: this file was carrying both the layout and a
 * StyleSheet, so the reader had to skip hundreds of lines of padding to reach
 * the logic. Style objects hold no state, which is why this move is provable by
 * tsc and the export build rather than by testing.
 * See docs/CODE_STRUCTURE.md.
 */
import { StyleSheet } from 'react-native';
import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '900' },
  headerSub: { fontSize: TYPOGRAPHY.bodySm.fontSize, marginTop: 1 },
  bookBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.md,
  },
  bookBtnText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
  },
  scroll: { padding: 16, paddingBottom: 40, gap: 12 },
  card: { borderRadius: RADII.lg, borderWidth: 1, padding: 14 },
  sectionTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  bodyText: { fontSize: TYPOGRAPHY.bodySm.fontSize, marginTop: 2 },
  perfGrid: { flexDirection: 'row', marginTop: 10 },
  perfCell: { flex: 1, alignItems: 'center' },
  perfValue: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  perfLabel: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  campaignHeadline: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', marginTop: 8 },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADII.full },
  statusChipText: { fontSize: 11, fontWeight: '900' },
  actionBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.md,
    alignSelf: 'flex-start',
  },
  actionBtnText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900' },
  pricingGrid: { marginTop: 8, gap: 6 },
  pricingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pricingKey: { fontSize: TYPOGRAPHY.bodySm.fontSize, flex: 1 },
  pricingVal: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalSheetScroll: { justifyContent: 'flex-end', flexGrow: 1 },
  modalSheet: {
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  formatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  formatCard: {
    minHeight: TOUCH_TARGETS.minSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  formatLabel: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900' },
  slotBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  inputLabel: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700', marginTop: 4 },
  input: {
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  previewAmount: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    textAlignVertical: 'center',
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  draftToggle: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  sheetBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  sheetBtnText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900' },
});
