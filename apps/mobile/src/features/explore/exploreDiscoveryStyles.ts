/**
 * Visual system for Explore v3 — warm Makrana cream glass, crisp 1px card
 * borders, pure token typography/radii, zero raw hexes or inline shadows.
 */

import { Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import {
  BRAND_COLORS,
  BRAND_FAMILY,
  CARD,
  RADII,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import {
  CARD_EDGE_TOKENS,
  CARD_SHADOW,
  GLASS_SURFACE,
  PILL_SHADOW,
  WARM,
} from '@zaff-it/shared/warm';

const surface = SURFACE_CREAM;

export const WEB_INPUT_RESET: TextStyle | null =
  Platform.OS === 'web'
    ? ({
        outlineStyle: 'none',
        outlineWidth: 0,
        outlineColor: 'transparent',
        boxShadow: 'none',
        borderWidth: 0,
        backgroundColor: 'transparent',
      } as unknown as TextStyle)
    : null;

const webCardElevation: ViewStyle =
  Platform.OS === 'web' ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle) : {};

const webGlassElevation: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: GLASS_SURFACE.light.blur,
        WebkitBackdropFilter: GLASS_SURFACE.light.blur,
        boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
      } as unknown as ViewStyle)
    : {};

export const exploreV3Styles = StyleSheet.create({
  scroll: {
    gap: SPACING.lg,
  },

  // ── Command Hero ──────────────────────────────────────────────────────────
  heroShell: {
    backgroundColor: surface.heroTop,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl,
    borderBottomWidth: 1,
    borderColor: surface.creamBorder,
    ...CARD.flat.layers.ambient,
    ...webCardElevation,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGETS.minSize,
  },
  zonePillWrap: {
    flexShrink: 1,
    minWidth: 0,
  },
  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    ...PILL_SHADOW,
    ...webGlassElevation,
  },
  zonePillText: {
    ...TYPOGRAPHY.labelMd,
    color: WARM.ink,
    flexShrink: 1,
    minWidth: 0,
  },
  topSpacer: {
    flex: 1,
  },
  topActionBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    ...PILL_SHADOW,
    ...webGlassElevation,
  },
  coinArt: {
    width: 22,
    height: 22,
  },
  zoneDrawer: {
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: surface.creamBorder,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
    ...webGlassElevation,
  },
  zoneDrawerTitle: {
    ...TYPOGRAPHY.captionMin,
    color: surface.textSecondary,
    paddingHorizontal: SPACING.md,
  },

  // ── Editorial Header + Live Town Status ──────────────────────────────────
  editorialHead: {
    gap: 4,
    paddingTop: 2,
  },
  liveInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: 2,
  },
  liveInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.full,
    backgroundColor: surface.offChipBg,
    borderWidth: 1,
    borderColor: surface.selectedBorder,
  },
  liveBadgeText: {
    ...TYPOGRAPHY.captionMin,
    color: surface.greenChipText,
    fontVariant: ['tabular-nums'],
  },
  pulseInlineSub: {
    ...TYPOGRAPHY.captionMin,
    color: surface.textSecondary,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  heroTitle: {
    ...TYPOGRAPHY.headlineLg,
    color: surface.textPrimary,
  },
  heroSubtitle: {
    ...TYPOGRAPHY.bodySm,
    color: surface.textSecondary,
  },

  // ── Search & Scan Bar ─────────────────────────────────────────────────────
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 50,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
    borderRadius: RADII.lg,
    backgroundColor: surface.surface1,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    ...CARD_SHADOW,
    ...webCardElevation,
  },
  searchRowFocused: {
    borderColor: BRAND_COLORS.goldenYellow,
  },
  searchInput: {
    ...TYPOGRAPHY.bodyMd,
    flex: 1,
    minWidth: 0,
    color: surface.textPrimary,
    paddingVertical: SPACING.sm,
  },
  searchIconBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaffyMiniBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: surface.creamDeep,
    borderWidth: 1,
    borderColor: surface.creamBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanCtaBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Lens Tabs ─────────────────────────────────────────────────────────────
  lensRow: {
    gap: SPACING.sm,
    paddingVertical: 2,
  },
  lensChip: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: surface.surface1,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  lensChipActive: {
    backgroundColor: SURFACE_DARK.background,
    borderColor: SURFACE_DARK.background,
  },
  lensChipText: {
    ...TYPOGRAPHY.labelMd,
    color: surface.textSecondary,
  },
  lensChipTextActive: {
    color: SURFACE_DARK.textPrimary,
  },

  // ── Quick Errands Strip ───────────────────────────────────────────────────
  errandRow: {
    paddingHorizontal: SPACING.screenPadding,
    gap: SPACING.sm,
  },
  errandChip: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: surface.surface1,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    ...PILL_SHADOW,
  },
  errandChipText: {
    ...TYPOGRAPHY.labelMd,
    color: surface.textPrimary,
  },

  // ── Sections ──────────────────────────────────────────────────────────────
  sectionWrap: {
    paddingHorizontal: SPACING.screenPadding,
    gap: SPACING.md,
  },
  sectionLink: {
    ...TYPOGRAPHY.labelMd,
    color: BRAND_FAMILY.brandText,
  },

  // ── Visual Bento Grid ─────────────────────────────────────────────────────
  bentoFeaturedWrap: {
    width: '100%',
  },
  bentoFeaturedCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: surface.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    overflow: 'hidden',
    minHeight: 96,
    paddingRight: SPACING.xs,
    ...CARD_SHADOW,
    ...webCardElevation,
  },
  bentoFeaturedBody: {
    flex: 1,
    minWidth: 0,
    padding: SPACING.md,
    gap: 3,
    justifyContent: 'center',
  },
  bentoFeaturedMedia: {
    width: 88,
    height: 88,
    padding: SPACING.xs,
    borderRadius: RADII.md,
    backgroundColor: surface.creamDeep,
    overflow: 'hidden',
  },
  bentoImgInset: {
    width: '100%',
    height: '100%',
    borderRadius: RADII.sm,
  },
  bentoImgFull: {
    width: '100%',
    height: '100%',
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: SPACING.sm,
  },
  bentoHalfWrap: {
    width: '48.5%',
  },
  bentoCard: {
    width: '100%',
    backgroundColor: surface.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    overflow: 'hidden',
    minHeight: 156,
    ...CARD_SHADOW,
    ...webCardElevation,
  },
  bentoCardMedia: {
    width: '100%',
    aspectRatio: 16 / 10,
    backgroundColor: surface.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoCardContent: {
    padding: SPACING.sm,
    gap: 3,
  },
  bentoTagPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADII.full,
    backgroundColor: surface.amberChipBg,
  },
  bentoTagMint: {
    backgroundColor: surface.offChipBg,
  },
  bentoTagGold: {
    backgroundColor: BRAND_COLORS.goldSoft,
  },
  bentoTagText: {
    ...TYPOGRAPHY.captionMin,
    color: surface.amberChipText,
    fontVariant: ['tabular-nums'],
  },
  bentoTagTextMint: {
    color: surface.greenChipText,
  },
  bentoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  bentoTitle: {
    ...TYPOGRAPHY.titleMd,
    color: surface.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  bentoSub: {
    ...TYPOGRAPHY.bodySm,
    color: surface.textMuted,
  },

  // ── Search Bridge Card ────────────────────────────────────────────────────
  bridgeCard: {
    backgroundColor: surface.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: surface.creamBorder,
    padding: SPACING.md,
    gap: SPACING.sm,
    ...CARD_SHADOW,
    ...webCardElevation,
  },
  bridgeTitle: {
    ...TYPOGRAPHY.labelLg,
    color: surface.textPrimary,
  },
  bridgeBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  bridgePrimaryBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  bridgeSecondaryBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: surface.creamDeep,
    borderWidth: 1,
    borderColor: surface.creamBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },

  // ── Viral Share & Pro Strip ───────────────────────────────────────────────
  viralCard: {
    backgroundColor: SURFACE_DARK.background,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    padding: SPACING.cardPadding,
    gap: SPACING.md,
    ...CARD.raised.layers.ambient,
  },
  viralTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  viralCoinBox: {
    width: 52,
    height: 52,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viralCoinImg: {
    width: 36,
    height: 36,
  },
  viralCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  viralEyebrow: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.brandOnDark,
  },
  viralTitle: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  viralSub: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textSecondary,
  },
  viralBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  viralShareFlex: {
    flex: 1,
  },
  viralShareBtn: {
    width: '100%',
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  viralShareBtnText: {
    ...TYPOGRAPHY.labelLg,
    color: BRAND_FAMILY.onBrand,
  },
  viralRewardsBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  viralRewardsBtnText: {
    ...TYPOGRAPHY.labelMd,
    color: SURFACE_DARK.textPrimary,
  },
  proCard: {
    backgroundColor: BRAND_COLORS.goldSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  proIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_CREAM.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  proBadge: {
    ...TYPOGRAPHY.captionMin,
    color: BRAND_COLORS.goldInkDeep,
  },
  proSub: {
    ...TYPOGRAPHY.bodySm,
    color: surface.textPrimary,
  },
  proPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.background,
  },
  proPillText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textPrimary,
  },

  // ── Footer CTA (Calm Warm Card) ───────────────────────────────────────────
  escapeCard: {
    backgroundColor: surface.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: surface.creamBorder,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    ...CARD_SHADOW,
    ...webCardElevation,
  },
  escapeTitle: {
    ...TYPOGRAPHY.titleMd,
    color: surface.textPrimary,
  },
  escapeSub: {
    ...TYPOGRAPHY.bodySm,
    color: surface.textSecondary,
  },
  escapeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    minHeight: TOUCH_TARGETS.minSize,
  },
  escapeCtaText: {
    ...TYPOGRAPHY.labelMd,
    color: BRAND_FAMILY.onBrand,
  },
});
