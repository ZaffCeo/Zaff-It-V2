/**
 * Styles for the product detail screen, lifted out of the screen verbatim.
 *
 * The sheet depends on nothing but design tokens — no derived colour constants,
 * no component state — so this is a pure move. `SURFACE_CREAM` keeps the screen's
 * own `D` alias so the 12 references below did not have to be rewritten.
 */
import { StyleSheet } from 'react-native';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM as D,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { paddingBottom: SPACING.md },
  heroWrap: { backgroundColor: D.heroBottom },
  hero: {
    alignItems: 'center',
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl,
  },
  /*
   * Full-bleed so the ambient blur reaches the hero's rounded edges; the height
   * is the old 264px product square plus breathing room, and `inset={0}` on the
   * stage means the product uses that width rather than sitting in a fixed box.
   */
  heroStageWrap: {
    alignSelf: 'stretch',
  },
  /*
   * 340, up from 288. On the 390 px phone this is the difference between a
   * thumbnail that happens to be centred and a picture you can read a weight off
   * — and it is still short enough that the price and the Add button are visible
   * without scrolling on a 844 px screen.
   */
  heroStage: {
    alignSelf: 'stretch',
    height: 340,
    borderRadius: RADII.lg,
    marginTop: -SPACING.sm,
  },
  zoomHint: {
    position: 'absolute',
    right: SPACING.md,
    top: 118,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
    backgroundColor: D.surface1,
  },
  zoomHintText: { fontSize: 11, fontWeight: '700' },
  photoBackdrop: {
    flex: 1,
    /* Opaque, not a heavy dim: at 0.94 the page behind still read through the
     * letters, which looked like a broken overlay rather than a lightbox. */
    backgroundColor: SURFACE_DARK.canvasLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFull: { width: '100%', height: '72%' },
  photoCaption: { position: 'absolute', left: 20, right: 20, bottom: 36 },
  photoCaptionTitle: { color: BRAND_COLORS.pureWhite, fontSize: 17, fontWeight: '800' },
  photoCaptionSub: { color: SURFACE_DARK.textSecondary, fontSize: 13, marginTop: 3 },
  photoClose: {
    position: 'absolute',
    top: 52,
    right: 20,
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_DARK.borderStrong,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
  },
  heroActionsRight: { flexDirection: 'row', gap: 8 },
  heroChipLeft: { position: 'absolute', top: 108, left: SPACING.md },
  heroChipRight: { position: 'absolute', top: 108, right: SPACING.md },
  heroStockChip: {
    position: 'absolute',
    bottom: 44,
    alignSelf: 'center',
    backgroundColor: D.surface1,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  stockAgeText: { fontSize: 11, fontWeight: '600', color: D.textMuted, marginTop: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  chipText: { fontSize: 11, fontWeight: '800' },
  body: {
    backgroundColor: D.background,
    marginTop: -RADII.xl,
    paddingTop: RADII.xl,
    paddingHorizontal: SPACING.lg,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    backgroundColor: D.surface1,
    borderWidth: 1,
    borderColor: D.border,
    borderRadius: RADII.full,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 5,
    marginBottom: SPACING.sm,
  },
  categoryIcon: {
    width: 24,
    height: 24,
    borderRadius: RADII.full,
    backgroundColor: D.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700' },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 2 },
  subtitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, marginTop: 3 },
  assuranceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.sm,
    flexWrap: 'wrap',
  },
  socialProofRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.xs,
  },
  socialProofText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  price: { fontSize: 32, fontWeight: '900', letterSpacing: -0.8 },
  mrp: { fontSize: TYPOGRAPHY.titleMd.fontSize, textDecorationLine: 'line-through' },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  sectionTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  packRow: { flexDirection: 'row', gap: SPACING.sm },
  packCardWrap: { flex: 1, maxWidth: 140 },
  packCard: {
    borderWidth: 1.5,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    gap: 5,
  },
  packCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  packUnit: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  packPrice: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  shopsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seeAllText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  infoAccordion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: D.surface1,
    borderWidth: 1,
    borderColor: D.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  infoAccordionIcon: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    backgroundColor: D.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: { flex: 1, fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800' },
  infoBody: {
    backgroundColor: D.surface1,
    borderWidth: 1,
    borderColor: D.border,
    borderTopWidth: 0,
    borderBottomLeftRadius: RADII.md,
    borderBottomRightRadius: RADII.md,
    padding: SPACING.md,
    marginTop: -RADII.sm,
  },
  infoDescription: { fontSize: TYPOGRAPHY.bodySm.fontSize, lineHeight: 20 },
  /**
   * A3 — the five `sub*` styles above (option wrapper, row, text wrap, title,
   * subtitle) were deleted with the substitution radios they served. A style
   * whose only consumer was a dead control is dead itself.
   *
   * This one replaces them: a plain paragraph stating what happens when an item
   * runs out. No border, no row, nothing that reads as tappable.
   */
  infoSubtitleNote: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    lineHeight: 16,
    marginTop: 2,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: D.border,
  },
  bottomLeft: { gap: 1 },
  selectedLabel: { fontSize: TYPOGRAPHY.captionMin.fontSize },
  selectedPrice: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  ctaWrap: { flex: 1, marginLeft: SPACING.md },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: RADII.lg,
  },
  ctaText: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
});
