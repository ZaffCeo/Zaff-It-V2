/**
 * Styles for universal search, lifted out of the screen verbatim.
 *
 * The sheet reads four tokens and no component state, so this is a pure move:
 * every value is identical to the block it came from.
 */
import { StyleSheet } from 'react-native';

import { BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: { flex: 1 },
  filterRow: { marginBottom: SPACING.xs },
  filterScroll: { gap: SPACING.xs, alignItems: 'center', paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  filterChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  stockPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  stockPillText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  quickAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.md,
    minWidth: 44,
    justifyContent: 'center',
  },
  quickAddQty: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: { padding: SPACING.xs },
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.pureWhite, // white bar, golden border, yellow text
    borderWidth: 2,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  searchInput: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
    paddingVertical: 0,
  },
  scrollContent: { padding: SPACING.screenPadding, paddingBottom: SPACING.xxl },
  sectionBlock: { marginBottom: SPACING.lg },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
    marginBottom: SPACING.sm,
  },
  clearText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
  mascotBlock: { alignItems: 'center', paddingVertical: SPACING.xl },
  mascotImage: { width: 120, height: 110 },
  mascotTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    marginTop: SPACING.sm,
  },
  mascotSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textAlign: 'center',
    marginTop: SPACING.xs,
    lineHeight: 18,
  },
  intentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    marginBottom: SPACING.xs,
  },
  intentChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  resultCount: { fontSize: TYPOGRAPHY.bodySm.fontSize, marginBottom: SPACING.sm },
  /**
   * A2 — the "Show more" affordance.
   *
   * 52px tall because it is a real control the thumb must hit at the bottom of a
   * scrolling list, and full width because a narrow button under a full-width
   * card invites a miss. The border matches the card border so it reads as part
   * of the result list rather than as a new section.
   */
  loadMore: {
    minHeight: 52,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.sm,
  },
  loadMoreText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  endOfResults: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textAlign: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  resultCard: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    marginBottom: SPACING.sm,
  },
  resultImage: {
    width: 72,
    height: 72,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  resultBody: { flex: 1, gap: 3 },
  resultName: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '700', lineHeight: 19 },
  storeTap: { flexShrink: 1, alignSelf: 'flex-start' },
  resultStore: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: 2 },
  resultPrice: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '800' },
  resultMrp: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textDecorationLine: 'line-through',
  },
  offPill: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  offText: { fontSize: 10, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
  modalScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  modalTitle: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '800' },
  modalBody: { fontSize: TYPOGRAPHY.bodyMd.fontSize, lineHeight: 21 },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  modalCancel: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalReplace: {
    flex: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
});
