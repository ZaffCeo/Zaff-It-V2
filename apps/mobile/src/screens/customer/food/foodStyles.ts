/**
 * Layout for the food screen — hero, diet chips, combos, dish rows, credits.
 *
 * The screen sits on the customer home's warm paper (SURFACE_CREAM), the chips
 * and rows are the same shapes ShopByCategory uses, and every colour is a token
 * (structure rule 10). Sizes are fixed; nothing here measures itself.
 */
import { StyleSheet } from 'react-native';

import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

const GOLD_INK = BRAND_COLORS.goldInkDeep;

export const foodStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: SURFACE_CREAM.background },
  scroll: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
    gap: SPACING.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_CREAM.surface1,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: SURFACE_CREAM.surface1,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  heroBadgeText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    color: GOLD_INK,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
    marginTop: SPACING.xs,
  },
  heroSub: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: SURFACE_CREAM.textSecondary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.surface1,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
  },
  chipActive: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderColor: BRAND_COLORS.goldenYellow,
  },
  chipText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
    color: SURFACE_CREAM.textPrimary,
  },
  chipTextActive: {
    color: BRAND_COLORS.charcoalBlack,
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
    marginTop: SPACING.sm,
  },
  empty: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: SURFACE_CREAM.textSecondary,
    paddingVertical: SPACING.md,
  },
  comboCard: {
    backgroundColor: SURFACE_CREAM.surface1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    overflow: 'hidden',
  },
  comboInfo: {
    padding: SPACING.md,
    gap: 4,
  },
  comboChip: {
    alignSelf: 'flex-start',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  comboChipText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    color: BRAND_FAMILY.onBrand,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  comboName: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
  },
  comboItems: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_CREAM.textSecondary,
  },
  comboStore: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_CREAM.textSecondary,
  },
  comboPrice: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
  },
  comboAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: SURFACE_CREAM.border,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 12,
  },
  comboAddText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: SURFACE_CREAM.surface1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    padding: SPACING.sm,
  },
  dishPhoto: {
    width: 72,
    height: 72,
    borderRadius: RADII.sm,
    backgroundColor: SURFACE_CREAM.border,
  },
  dishPhotoOffline: {
    opacity: 0.45,
  },
  dishTextCol: {
    flex: 1,
    gap: 3,
  },
  dishNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dishName: {
    flexShrink: 1,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
  },
  dishPrice: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
  },
  dishStore: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_CREAM.textSecondary,
  },
  dishUnavailable: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
    color: SURFACE_CREAM.textSecondary,
    fontStyle: 'italic',
  },
  dishAddBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  dishAddBtnOn: { backgroundColor: BRAND_COLORS.electricGreen },
  chevron: {
    color: SURFACE_CREAM.textSecondary,
  },
  creditsTitle: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textSecondary,
    marginTop: SPACING.md,
  },
  creditLine: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    color: SURFACE_CREAM.textSecondary,
  },
});
