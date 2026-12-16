/**
 * Zaff ReUse styles.
 *
 * Same page, same card, same radius as the product page: this is a corner of the same
 * shop, not a separate app. `styles` holds the posting sheet and the shared empty
 * state; `hubStyles` (below) holds the browse screens, which is where the design's
 * photographs, pills and two-column grid live.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, SHEET_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WARM.canvas },
  toast: {
    ...TYPOGRAPHY.bodySm,
    color: WARM.ink,
    backgroundColor: WARM.ctaSoft,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
  },

  list: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 96,
    gap: SPACING.md,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink, textAlign: 'center' },
  emptyBody: { ...TYPOGRAPHY.bodySm, color: WARM.muted, textAlign: 'center' },

  note: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400', marginTop: SPACING.sm },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(49, 49, 15, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: WARM.surface,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    padding: SPACING.lg,
    maxHeight: '90%',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  sheetTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  label: { ...TYPOGRAPHY.labelMd, color: WARM.muted, marginBottom: 4 },
  input: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.ink,
    backgroundColor: WARM.canvas,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  inputError: { borderColor: WARM.offer },
  error: { ...TYPOGRAPHY.captionMin, color: WARM.offer, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  chipActive: { backgroundColor: WARM.ctaSoft, borderColor: WARM.cta },
  chipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  chipTextActive: { color: WARM.cta, fontWeight: '700' },
  publish: {
    backgroundColor: WARM.cta,
    paddingVertical: SPACING.md,
    borderRadius: RADII.md,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  publishBusy: { opacity: 0.7 },
  publishText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '700' },
});

/* ---------------------------------------------------------------------------
 * The hub, from the founder's design: same screen as the mock, in our greens.
 *
 * The mock's emerald is brighter than our action green and fails 4.5:1 under white
 * text, so the ReUse screens use `WARM.cta` — the same idea, 4.8:1, legible. The gold
 * ring on "Sell +" is the mock's amber, kept only as a 1 px ring, never as a text
 * background.
 * ------------------------------------------------------------------------- */
export const hubStyles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.sm,
  },
  brandRow: { flexDirection: 'row', alignItems: 'baseline' },
  brand: { ...TYPOGRAPHY.headlineMd, color: WARM.ink },
  brandGreen: { ...TYPOGRAPHY.headlineMd, color: WARM.cta },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 190,
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  locationText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },

  segments: {
    flexDirection: 'row',
    gap: 6,
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.md,
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    padding: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: RADII.full,
  },
  segmentActive: { backgroundColor: WARM.cta },
  segmentText: { ...TYPOGRAPHY.labelLg, color: WARM.ink },
  segmentTextActive: { color: WARM.surface },
  segmentSell: { borderWidth: 1, borderColor: WARM.gold },
  segmentSellText: { color: WARM.ink },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.md,
    paddingHorizontal: SPACING.md,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
  },
  searchInput: { flex: 1, ...TYPOGRAPHY.bodyMd, color: WARM.ink, padding: 0 },

  /* Both chip rows are flex children of a column: without this they stretch to
   * whatever height is left over and a pill turns into a circle. */
  rowScroll: { flexGrow: 0, flexShrink: 0 },
  gridScroll: { flex: 1 },
  pillRow: { gap: SPACING.sm, paddingHorizontal: SPACING.screenPadding, paddingTop: SPACING.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.cta,
    backgroundColor: WARM.surface,
  },
  pillActive: { backgroundColor: WARM.cta },
  pillText: { ...TYPOGRAPHY.labelMd, color: WARM.cta },
  pillTextActive: { color: WARM.surface },

  catRow: { gap: SPACING.sm, paddingHorizontal: SPACING.screenPadding, paddingTop: SPACING.sm },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.surface,
  },
  catChipActive: { backgroundColor: WARM.ink },
  catChipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  catChipTextActive: { color: WARM.surface },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xl * 2,
  },
  gridCard: { width: '47.6%' },
  gridPhoto: {
    aspectRatio: 1,
    borderRadius: CARD_RADIUS,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gridPhotoImg: { width: '100%', height: '100%' },
  gridBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    maxWidth: '90%',
    backgroundColor: WARM.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  gridBadgeVerified: { backgroundColor: WARM.cta },
  gridBadgeText: { ...TYPOGRAPHY.captionMin, color: WARM.surface, fontWeight: '600' },
  gridPrice: {
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  /* Two lines, always: a title that wraps to one line must not pull the area row up
   * and break the alignment of the grid. */
  gridTitle: { ...TYPOGRAPHY.bodySm, color: WARM.ink, minHeight: 34 },
  gridMetaRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: 2 },
  gridMeta: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },
});
