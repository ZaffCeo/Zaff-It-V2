/**
 * Explore hub styles.
 *
 * Extracted from the screen for two reasons that are not cosmetic:
 *
 *  1. A screen file with 170 lines of `StyleSheet` is two files wearing one name,
 *     and the structure check is right to say so — reading the screen should show
 *     you the scroll order, not the border radii.
 *  2. Every colour here has to be a token. The screen paints with seven shades;
 *     kept apart, the palette is auditable in one place instead of buried between
 *     two `Pressable`s.
 *
 * The two inks that are not brand (`#FFFFFF` on photography, `rgba(255,255,255,…)`
 * inside the dark ecosystem panel) live in `HERO_INK` and `ECO_INK` below, named
 * so a future theme has one place to change them.
 */
import { StyleSheet } from 'react-native';
import {
  BRAND_COLORS,
  FONT_FAMILIES,
  RADII,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

const surface = SURFACE_CREAM;

/**
 * Ink that sits on a photograph.
 *
 * White is correct here and nowhere else: the hero cards are the only place in
 * this screen where the background is an image, so it is the only place where a
 * token would be guessing at contrast.
 */
export const HERO_INK = {
  base: '#FFFFFF',
  soft: 'rgba(255,255,255,0.82)',
  badge: 'rgba(255,255,255,0.16)',
  scrim: 'rgba(12,13,15,0.78)',
} as const;

/** Ink inside the dark ecosystem panel at the bottom of the screen. */
export const ECO_INK = {
  base: SURFACE_DARK.textPrimary,
  soft: SURFACE_DARK.textSecondary,
  tile: SURFACE_DARK.surface2,
} as const;

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: surface.background },
  scroll: { paddingTop: SPACING.md },

  /* 01 · Header */
  header: { paddingHorizontal: SPACING.screenPadding, marginBottom: SPACING.xl },
  h1: { ...TYPOGRAPHY.displayLg, fontFamily: FONT_FAMILIES.display, fontSize: 30 },
  h1Sub: { ...TYPOGRAPHY.bodyMd, marginTop: 2, lineHeight: 20 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.md },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    minHeight: 38,
    maxWidth: '48%',
  },
  locationText: { ...TYPOGRAPHY.labelMd, fontSize: 12, fontWeight: '700' },
  searchCapsule: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    minHeight: 38,
  },
  searchPlaceholder: { ...TYPOGRAPHY.bodySm, fontSize: 12.5 },

  /* Sections */
  section: { paddingHorizontal: SPACING.screenPadding, marginBottom: SPACING.xl },
  sectionLabel: { ...TYPOGRAPHY.labelMd, fontSize: 9.5, letterSpacing: 1.2, marginBottom: 3 },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: {
    ...TYPOGRAPHY.titleMd,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionAction: { ...TYPOGRAPHY.labelMd, fontSize: 12, fontWeight: '800' },
  sectionSub: { ...TYPOGRAPHY.bodySm, marginTop: 2, lineHeight: 17 },
  sectionBody: { marginTop: SPACING.md, gap: SPACING.sm },

  /* 02 · Heroes */
  heroCard: {
    height: 168,
    borderRadius: RADII.xl,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    backgroundColor: SURFACE_DARK.surface2,
  },
  heroScrim: {
    ...StyleSheet.absoluteFill,
    top: '38%',
    backgroundColor: HERO_INK.scrim,
  },
  heroCopy: { padding: SPACING.md, gap: 3 },
  heroBadge: {
    alignSelf: 'flex-start',
    backgroundColor: HERO_INK.badge,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    marginBottom: 2,
  },
  heroBadgeText: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 9,
    fontWeight: '800',
    color: HERO_INK.base,
    letterSpacing: 0.7,
  },
  heroTitle: {
    ...TYPOGRAPHY.titleMd,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 19,
    fontWeight: '800',
    color: HERO_INK.base,
  },
  heroFootRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  heroBody: { ...TYPOGRAPHY.bodySm, color: HERO_INK.soft, flex: 1 },

  /* 03 / 05 · Tiles */
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tile: {
    width: '48%',
    flexGrow: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 6,
    minHeight: 84,
    justifyContent: 'center',
  },
  tileDisabled: { opacity: 0.72 },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${BRAND_COLORS.goldenYellow}1F`,
  },
  tileLabel: {
    ...TYPOGRAPHY.labelLg,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    fontWeight: '700',
  },
  tileNote: { ...TYPOGRAPHY.captionMin, fontSize: 10 },

  /* 04 · Stores */
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    minHeight: 72,
  },
  storeMonogram: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeMonogramText: { ...TYPOGRAPHY.labelLg, fontSize: 15, fontWeight: '900' },
  storeCopy: { flex: 1, gap: 1 },
  storeName: {
    ...TYPOGRAPHY.labelLg,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    fontWeight: '700',
  },
  storeMeta: { ...TYPOGRAPHY.bodySm, fontSize: 11.5 },
  storeTags: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  storeStatus: { ...TYPOGRAPHY.captionMin, fontSize: 10.5 },
  storeCta: { paddingLeft: SPACING.xs },
  storeCtaText: { ...TYPOGRAPHY.labelMd, fontSize: 11.5, fontWeight: '800' },
  emptyNote: { ...TYPOGRAPHY.bodySm, lineHeight: 18 },

  /* 06 / 07 / 08 · List rows */
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    minHeight: 66,
  },
  listIcon: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listCopy: { flex: 1, gap: 1 },
  listTitle: {
    ...TYPOGRAPHY.labelLg,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    fontWeight: '700',
  },
  listBody: { ...TYPOGRAPHY.bodySm, fontSize: 11.5, lineHeight: 16 },
  listCta: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  listCtaText: { ...TYPOGRAPHY.labelMd, fontSize: 11, fontWeight: '800' },

  /* 09 · Ecosystem */
  ecoWrap: {
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.xs,
    backgroundColor: SURFACE_DARK.background,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  ecoTitle: {
    ...TYPOGRAPHY.titleMd,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 17,
    fontWeight: '800',
    color: HERO_INK.base,
  },
  ecoSub: { ...TYPOGRAPHY.bodySm, color: ECO_INK.soft, lineHeight: 17 },
  ecoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  ecoTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: RADII.md,
    backgroundColor: ECO_INK.tile,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    gap: 1,
  },
  ecoName: { ...TYPOGRAPHY.labelLg, fontSize: 13, fontWeight: '700', color: HERO_INK.base },
  ecoNote: { ...TYPOGRAPHY.captionMin, fontSize: 9.5, color: ECO_INK.soft },
});
