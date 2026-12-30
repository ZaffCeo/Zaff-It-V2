import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import {
  BRAND_COLORS,
  NUMERIC,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import {
  CARD_EDGE_TOKENS,
  CARD_RADIUS,
  CARD_SHADOW,
  GLASS_SURFACE,
  PILL_SHADOW,
  WARM,
} from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    backgroundColor: SURFACE_CREAM.heroTop,
  },
  iconAction: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS_SURFACE.light.fillPill,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
        } as unknown as ViewStyle)
      : null),
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
  },
  vegPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingLeft: 10,
    paddingRight: 4,
    borderRadius: RADII.full,
    backgroundColor: GLASS_SURFACE.light.fillMintTint,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  vegPillText: {
    color: WARM.mintInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },

  controlsWrap: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blur,
          WebkitBackdropFilter: GLASS_SURFACE.light.blur,
        } as unknown as ViewStyle)
      : null),
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    borderRadius: RADII.full,
    borderWidth: 1,
    backgroundColor: GLASS_SURFACE.light.fillPill,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  searchInput: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, paddingVertical: 0 },

  filterRow: { gap: 8, alignItems: 'center', paddingRight: SPACING.md },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  filterPillIdle: {
    backgroundColor: GLASS_SURFACE.light.fillPill,
    borderColor: GLASS_SURFACE.light.border,
    ...PILL_SHADOW,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  filterPillActive: {
    backgroundColor: WARM.cta,
    borderColor: WARM.cta,
    ...PILL_SHADOW,
  },
  filterPillText: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '700',
  },

  activeChipRow: { gap: 8, alignItems: 'center', paddingRight: SPACING.md },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: RADII.full,
    backgroundColor: GLASS_SURFACE.light.fillWarmTint,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.goldBorder,
  },
  activeChipText: {
    color: WARM.ink,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    fontVariant: NUMERIC.fontVariant,
  },

  indexRow: { gap: 6, alignItems: 'center', paddingRight: SPACING.md },
  indexChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  indexChipIdle: {
    backgroundColor: GLASS_SURFACE.light.fillPill,
    borderColor: GLASS_SURFACE.light.border,
  },
  indexChipActive: {
    backgroundColor: WARM.cta,
    borderColor: WARM.cta,
  },
  indexChipText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },

  gridScroll: { paddingTop: 10 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: CARD_RADIUS,
    backgroundColor: GLASS_SURFACE.light.fillWarmTint,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.goldBorder,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  offlineText: { fontSize: 12, lineHeight: 16, fontWeight: '600', flex: 1 },

  bannerWrap: {
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 8,
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  bannerImage: { width: '100%', maxHeight: 200 },

  gridWrap: { paddingHorizontal: 10 },
  gridRow: { flexDirection: 'row', alignItems: 'stretch' },
  gridSpacer: { flex: 1, margin: 6 },

  stateWrap: { padding: SPACING.screenPadding },
  streetEnd: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.screenPadding,
  },
  streetEndRule: {
    width: 44,
    height: 3,
    borderRadius: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  streetEndText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    textAlign: 'center',
  },
});
