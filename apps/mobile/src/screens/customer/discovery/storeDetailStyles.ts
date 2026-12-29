/**
 * Styles for `StoreDetailScreen`.
 *
 * Extracted because the screen crossed the 700-line structure budget when the
 * own-store note was added. Nothing here is new: it is the same stylesheet,
 * moved, so the screen file now reads as behaviour and this file as surface.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM as D,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, GLASS_SURFACE, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  ownStoreNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  ownStoreNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },

  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.md,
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
  headerTitle: { flex: 1, fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 12,
    marginBottom: SPACING.md,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInfo: { flex: 1, gap: 4 },
  heroName: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroMetaText: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  openChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.full,
    marginLeft: 4,
  },
  openChipText: { fontSize: 11, fontWeight: '800' },
  heroChips: { alignItems: 'flex-end', gap: 6 },
  etaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  etaText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '800' },
  filterBar: { marginBottom: SPACING.md, gap: SPACING.sm },
  miniSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    height: 44,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  miniSearchInput: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize },
  sortRow: { gap: SPACING.sm },
  sortChip: {
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 14,
  },
  sortChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '800' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'space-between',
  },
  card: {
    width: '48.5%',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingBottom: SPACING.sm,
    marginBottom: 2,
    overflow: 'hidden',
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  cardImage: {
    width: '100%',
    aspectRatio: 1.05,
    borderTopLeftRadius: RADII.md,
    borderTopRightRadius: RADII.md,
    backgroundColor: D.surface2,
  },
  cardGlyphStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardArtImage: {
    width: '78%',
    height: '78%',
  },
  cardGlyph: {
    fontSize: 44,
    lineHeight: 54,
  },
  offPill: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: WARM.offer,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  offText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.pureWhite },
  lowStockPill: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  lowStockText: { fontSize: 11, fontWeight: '800', color: D.amberChipText },
  oosOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  oosText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '900', color: D.dangerText },
  cardBody: { paddingHorizontal: SPACING.sm, paddingTop: SPACING.xs, gap: 2 },
  cardName: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800', lineHeight: 17 },
  cardUnit: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  cardPrice: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  cardMrp: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },
  addBtn: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
