/**
 * Layout for AppSwitcher. Tokens only — the row sits on the cream Home header.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import { BRAND_COLORS, RADII, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, GLASS_SURFACE, PILL_SHADOW } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  row: {
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    backgroundColor: GLASS_SURFACE.light.fillPill,
    ...PILL_SHADOW,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  pillActive: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderColor: GLASS_SURFACE.light.borderHighlight,
    ...PILL_SHADOW,
  },
  pillPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.955 }],
  },
  label: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: SURFACE_CREAM.textSecondary,
  },
  labelActive: {
    color: BRAND_COLORS.charcoalBlack,
  },
});
