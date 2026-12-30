/**
 * Styles for universal search, lifted out of the screen verbatim.
 *
 * The sheet reads four tokens and no component state, so this is a pure move:
 * every value is identical to the block it came from.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

import { BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, GLASS_SURFACE, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1 },
  filterRow: { marginBottom: SPACING.xs },
  filterScroll: { gap: SPACING.xs, alignItems: 'center', paddingVertical: 2 },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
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
    borderRadius: RADII.md,
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
  },
  quickAddQty: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
    fontVariant: ['tabular-nums'],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
        } as unknown as ViewStyle)
      : null),
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADII.full,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderWidth: 2,
    borderColor: BRAND_COLORS.goldenYellow,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blur,
          WebkitBackdropFilter: GLASS_SURFACE.light.blur,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  searchInput: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
    paddingVertical: 0,
  },
  voiceHint: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    marginTop: SPACING.xs,
    marginHorizontal: SPACING.xs,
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
    minHeight: 44,
    paddingHorizontal: SPACING.md,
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
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  resultBody: { flex: 1, gap: 3 },
  resultName: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '700', lineHeight: 19 },
  storeTap: { flexShrink: 1, alignSelf: 'flex-start' },
  resultStore: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: 2 },
  resultPrice: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  resultMrp: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },
  offPill: {
    // A discount is an offer, not an action: terracotta everywhere (see
    // ProductCard's grid badge and rowCardBadge).
    backgroundColor: WARM.offer,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  offText: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.pureWhite },
});
