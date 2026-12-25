/**
 * Layout for AppSwitcher. Tokens only — the row sits on the cream Home header.
 */
import { StyleSheet } from 'react-native';
import { BRAND_COLORS, RADII, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';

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
    borderColor: SURFACE_CREAM.borderStrong,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  pillActive: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderColor: BRAND_COLORS.goldenYellow,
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
