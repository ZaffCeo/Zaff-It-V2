/**
 * Explore's shared surface — the chrome all four screens paint with.
 *
 * Every colour here comes from `@zaff-it/shared/tokens`, with exactly two named
 * exceptions at the bottom (`SAMPLE_INK`): the ink on the gold header and the white
 * that survives a photograph. Those two are declared once, so a theme change has one
 * place to look rather than six screens to sweep.
 *
 * Why one file: the hub, Move, Pros and Meds are one feature and must *look* like
 * one feature. When each screen carries its own copy of "section title 20/700", they
 * drift, and the drift is what makes an app feel assembled rather than designed.
 */

import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import {
  BRAND_COLORS,
  BRAND_FAMILY,
  CARD,
  FONT_FAMILIES,
  RADII,
  RADIUS_ROLE,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import {
  CARD_EDGE_TOKENS,
  CARD_SHADOW,
  GLASS_SURFACE,
  PILL_SHADOW,
  WARM,
} from '@zaff-it/shared/warm';

export const surface = SURFACE_CREAM;

/**
 * Ink on gold or warm cream-gold headers. Obsidian passes WCAG AA/AAA cleanly
 * on both Amber Gold and Aurora Warm Top.
 */
export const ON_GOLD = WARM.ink;

/** Ink that sits *on* a photograph — the one colour a token cannot choose. */
export const ON_PHOTO = BRAND_COLORS.pureWhite;

/** Frosted warm translucent chip surface on aurora headers. */
export const ON_GOLD_CHIP = GLASS_SURFACE.light.fillStrong;

export const styles = StyleSheet.create({
  // ── page ───────────────────────────────────────────────────────────────────
  screen: { flex: 1, backgroundColor: surface.background },
  scroll: {
    paddingBottom: SPACING.xxxl,
    gap: SPACING.sectionGap,
  },

  // ── gold header ────────────────────────────────────────────────────────────
  goldHead: {
    backgroundColor: surface.heroTop,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexShrink: 1 },
  headTitle: { ...TYPOGRAPHY.headlineMd, color: ON_GOLD },
  headSub: { ...TYPOGRAPHY.bodySm, color: ON_GOLD, opacity: 0.75 },
  headIconBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ON_GOLD_CHIP,
    borderWidth: 1,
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
  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    minHeight: 44,
    borderRadius: RADII.full,
    backgroundColor: ON_GOLD_CHIP,
    borderWidth: 1,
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
  zonePillText: { ...TYPOGRAPHY.labelMd, color: ON_GOLD },

  // ── search ─────────────────────────────────────────────────────────────────
  /*
   * The repo's search-bar standard: 56dp tall, hairline theme border and the gold
   * glow — a floating bar on a photo needs an edge to separate it from the scene
   * behind it, and a shadow alone disappears over the light parts of the artwork.
   * `minHeight` (not `height`) so a 1.5x font scale grows the bar instead of
   * clipping the placeholder.
   */
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 56,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS_ROLE.field,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    ...CARD.raised.layers.ambient,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blur,
          WebkitBackdropFilter: GLASS_SURFACE.light.blur,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  searchInput: {
    ...TYPOGRAPHY.bodyMd,
    fontSize: 15,
    flex: 1,
    color: surface.textPrimary,
    paddingVertical: SPACING.sm,
  },

  // ── sections ───────────────────────────────────────────────────────────────
  section: { paddingHorizontal: SPACING.screenPadding, gap: SPACING.md },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: { ...TYPOGRAPHY.headlineMd, color: surface.textPrimary },
  /*
   * `brandText`, not `goldDeep`: this is 12dp text on cream, and goldDeep
   * measured 3.32:1 there — it is a shadow and gradient stop, not an ink. It is
   * the "See all" door on Explore, Basket and Orders, so the failure was on
   * every screen that has a rail.
   */
  sectionLink: { ...TYPOGRAPHY.labelMd, color: BRAND_FAMILY.brandText },
  sectionSub: { ...TYPOGRAPHY.bodySm, color: surface.textMuted, marginTop: -SPACING.xs },

  // ── cards ──────────────────────────────────────────────────────────────────
  card: {
    backgroundColor: surface.surface1,
    borderRadius: RADIUS_ROLE.card,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    padding: SPACING.cardPadding,
    gap: SPACING.sm,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: surface.surface1,
    borderRadius: RADIUS_ROLE.card,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    padding: SPACING.cardPadding,
    minHeight: 56,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  rowBody: { flex: 1, gap: 2, minWidth: 0 },

  /**
   * The three ecosystem "doors" — full-width rows, not three cramped columns.
   *
   * Three tiles across a 390dp phone left 108dp each, which truncated every
   * subtitle to "Rides and c…" and wrapped the state line mid-phrase. A row gives
   * the title its own line and the subtitle 200dp, and still shows all three
   * without scrolling.
   */
  door: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 62,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS_ROLE.card,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    backgroundColor: surface.surface1,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  doorIcon: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: surface.creamDeep,
  },
  doorTitle: { ...TYPOGRAPHY.titleMd, fontSize: 15, color: surface.textPrimary },
  doorMeta: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minWidth: 0 },
  doorState: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  stateDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.full,
    backgroundColor: surface.greenChipText,
  },
  doorStateText: { ...TYPOGRAPHY.labelMd, fontSize: 11, color: surface.greenChipText },
  rowTitle: { ...TYPOGRAPHY.titleMd, fontSize: 15, color: surface.textPrimary },
  rowSub: { ...TYPOGRAPHY.bodySm, color: surface.textMuted, flexShrink: 1, minWidth: 0 },

  // ── chips ──────────────────────────────────────────────────────────────────
  chip: {
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'center',
    borderRadius: RADII.full,
    backgroundColor: surface.surface1,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  chipOn: {
    backgroundColor: surface.textPrimary,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  chipText: { ...TYPOGRAPHY.labelMd, color: surface.textSecondary },
  chipTextOn: { color: surface.surface1 },

  // ── buttons ────────────────────────────────────────────────────────────────
  cta: {
    minHeight: 52,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  ctaText: { ...TYPOGRAPHY.titleMd, color: BRAND_FAMILY.onBrand },
  ctaDark: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.background,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  ctaDarkText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  btnPressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },

  /**
   * Badges — verification signals, not scores.
   *
   * Emerald means "we checked this" everywhere in the app, so it is the only colour
   * they use. A rating star would need a colour scale, and there is no rating.
   */
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.xs,
    backgroundColor: surface.greenChipBg,
  },
  badgeText: { ...TYPOGRAPHY.labelMd, fontSize: 11, color: surface.greenChipText },

  // ── header META line (distance / eta / hours) ───────────────────────────────
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexWrap: 'wrap' },
  metaText: { ...TYPOGRAPHY.bodySm, color: surface.textMuted },
  metaDot: { color: surface.faint },

  /** Every price in this feature is a number to read, not to add. */
  price: { ...TYPOGRAPHY.titleMd, color: surface.textPrimary, fontVariant: ['tabular-nums'] },

  empty: { ...TYPOGRAPHY.bodyMd, color: surface.textMuted, paddingVertical: SPACING.xl },
  emptyState: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
    borderRadius: RADII.lg,
    backgroundColor: surface.surface1,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },

  /** The seal every seed-data surface carries. */
  sampleNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginHorizontal: SPACING.screenPadding,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: surface.creamDeep,
  },
  sampleNoteText: {
    ...TYPOGRAPHY.bodySm,
    flex: 1,
    fontSize: 12,
    fontFamily: FONT_FAMILIES.body,
    color: surface.textSecondary,
  },
});
