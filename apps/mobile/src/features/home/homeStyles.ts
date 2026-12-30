/**
 * Every visual token the home screen draws with.
 *
 * This was the last 1,251 lines of a 3,722-line screen file — a wall of
 * `StyleSheet.create` that nobody scrolled past, which is precisely how a
 * duplicated style key or a drifting colour survives review. It is pure data:
 * no component, no state, no lookup by key (`styles[name]` appears zero times),
 * so moving it changes nothing except where it lives. Screen code now imports
 * `styles` from here rather than closing over a module-local constant.
 *
 * Tokens stay the single source of truth: every colour, radius and spacing here
 * comes from `@zaff-it/shared/tokens` except the handful of literal
 * `rgba(...)` overlays, which have no token yet.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import { BRAND_FAMILY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, WARM } from '@zaff-it/shared/warm';

/** The measured ink for a brand fill (white on the leaf, 4.80:1). */
const ON_BRAND = BRAND_FAMILY.onBrand;
import {
  BRAND_COLORS,
  CARD,
  RADII,
  SPACING,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

/*
 * Rail card width. 152 since round 127 — the founder's "products look small" note was
 * about the rails as much as the grid. At 132 a rail card was narrower than the pack
 * shot it was selling; at 152 two full cards and a third's edge fit a 390 dp screen,
 * which still says "swipe me" and gives the photograph 104 dp.
 */
export const RAIL_CARD_W = 152;
export const RAIL_GAP = 8;

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: SPACING.screenPadding,
    // `paddingBottom` comes from `useBottomBarHeight()` at the call site: the
    // dock floats, so the clearance has to match the dock's real height.
  },
  headerSections: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
  },
  activeFilterRow: { marginTop: SPACING.xs },
  /* The carousel bleeds to the screen edge (its cards peek past the padding), so the
   * wrap undoes the section's horizontal padding and re-applies it inside the card. */
  carouselWrap: { marginHorizontal: -SPACING.screenPadding },
  activeFilterChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activeFilterText: { fontSize: 12, fontWeight: '700', maxWidth: 220 },
  activeFilterClear: { marginLeft: 2 },
  welcomeOffersWrap: {
    // Negative side margin so the full-bleed slider can ignore the list's own
    // horizontal padding (SPACING.screenPadding) and let the next card peek at
    // the screen edge — the standard carousel affordance that says "there is
    // more to the right". The slider then applies its own, smaller gutter, so
    // the artwork ends up wider than a normal inset card.
    marginHorizontal: -SPACING.screenPadding,
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  /*
   * A pill, because a bare "See All →" next to a 20dp heading read as part of the
   * heading. The pill is the action; the heading is the name.
   */
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 30,
    paddingLeft: SPACING.sm + 2,
    paddingRight: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255, 253, 249, 0.92)',
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.16), -2px -2px 6px rgba(255, 255, 255, 0.9)',
  },
  seeAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  /*
   * `emptyPad` used to live here. The empty shelf moved into
   * components/HomeEmptyShelf.tsx, which carries its own padding — the shared
   * stylesheet should not keep a key alive for a component that no longer reads
   * it (the dead-style check rejects exactly that).
   */
  /**
   * One row of the three-column product grid.
   *
   * The list is chunked into rows (see `feedPlan`) so a banner or a rail can sit
   * between them. `alignItems: stretch` keeps the three cards the same height
   * when one name wraps to two lines, exactly as `numColumns` did.
   */
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  /**
   * A blank column. It holds a short last row at its true width so the remaining
   * cards never stretch — one card in a three-up row must stay one column wide.
   */
  gridSpacer: {
    flex: 1,
    /* Two-up: 6 dp of gutter instead of 4. The tiles are 50% wider, so the same 4 dp
     * gutter that read as "tight grid" at three-up reads as a seam. */
    margin: 6,
  },
  /** Cart preview sheet. */
  cartPreviewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  cartPreviewTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  cartPreviewSubtitle: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    marginTop: 2,
  },
  /* Compact free-delivery track under the sheet's subtitle. Heights are in the
   * 4-8 px band: any thicker and the sheet's header competes with the total. */
  cartPreviewTrack: {
    height: 4,
    borderRadius: 4,
    marginTop: 6,
    overflow: 'hidden',
  },
  cartPreviewTrackFill: {
    height: '100%',
    borderRadius: 4,
  },
  cartPreviewTotal: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  cartPreviewList: {
    maxHeight: 260,
  },
  cartPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  cartPreviewThumb: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cartPreviewThumbImg: {
    width: '100%',
    height: '100%',
  },
  cartPreviewItemName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  cartPreviewItemMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '500',
    marginTop: 1,
  },
  cartPreviewQty: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    opacity: 0.7,
  },
  cartPreviewLineTotal: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    minWidth: 56,
    textAlign: 'right',
  },
  cartPreviewCta: {
    marginTop: SPACING.md,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  cartPreviewCtaGradient: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    borderRadius: RADII.full,
  },
  cartPreviewCtaText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  modalTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  // ---- Stitch home wave: live strip ----
  // ---- Parchi banner ----
  // ---- Shop By Category grid ----
  // ---- Themed horizontal rows ----
  rowSection: { marginTop: SPACING.lg },
  rowBadge: {
    flexShrink: 0,
    backgroundColor: BRAND_FAMILY.brandSoft,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  rowBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_FAMILY.brandInkOnSoft,
    letterSpacing: 0.3,
  },
  /* One source for the rail's geometry: the container has to snap by exactly the
     distance a card moves, and a snapped rail that is 4px off reads as broken. */
  rowScroll: { gap: RAIL_GAP, paddingRight: SPACING.lg },
  rowCardWrap: { width: RAIL_CARD_W },
  /*
   * One depth cue, not two: a border *and* a shadow cancel each other out and the card
   * ends up looking flat-but-outlined, which is the cheapest-looking combination there
   * is. So the 1px border is gone and a soft shadow carries the lift — on ivory it reads
   * as a card sitting on paper rather than as a box drawn on it.
   */
  rowCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 8,
    ...CARD.raised.layers.ambient,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadowStrong } as unknown as ViewStyle)
      : null),
  },
  rowCardPressed: { opacity: 0.92 },
  rowCardVisual: {
    height: 112,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  rowCardArt: { fontSize: 44 },
  rowCardBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    // The discount badge is an offer, not an action — terracotta, always.
    backgroundColor: WARM.offer,
    borderRadius: RADII.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  rowCardBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    /*
     * White, measured: on the offer terracotta white is 4.73:1 and the ink this
     * used to carry is 3.68:1. The old comment said "measured ink for the brand
     * fill (AA)" — the fill is terracotta, not brand gold, so the ink was
     * measured against a colour this badge never uses.
     */
    color: BRAND_COLORS.pureWhite,
  },
  rowCardName: {
    fontSize: 13.5,
    /* 600, not 700: the name is the label, the price is the decision. Two bolds in one
       rail card means neither reads as important. */
    fontWeight: '600',
    minHeight: 30,
  },
  /* Unit under the name, tabular so '500 g' and '1 kg' line up down a rail. */
  /* Unit and scarcity share one muted row: the pack size on the left, "Only 4
     left" on the right, so the count never pushes the card taller. */
  rowCardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  rowCardUnit: { fontSize: 11, fontVariant: ['tabular-nums'] },
  /* Pushed to the right edge, so the unit stays beside its diet mark. */
  rowCardLow: { fontSize: 11, fontWeight: '800', marginLeft: 'auto' },
  rowCardBrandSlot: { height: 16, justifyContent: 'flex-end', marginTop: 2 },
  /* The brand eyebrow: a label, so smaller than the name and tracked out. */
  rowCardBrand: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  /* "₹X less" chip under the unit row — offer terracotta on a light tint. */
  rowCardDropChip: {
    alignSelf: 'flex-start',
    marginTop: 4,
    borderRadius: RADII.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: `${WARM.offer}14`,
  },
  rowCardDropText: {
    fontSize: 11,
    fontWeight: '800',
    color: WARM.offer,
  },
  rowCardPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 6,
  },
  /* Price and MRP on one baseline, truncating name above them: the grid's price row
   * used to stack the struck MRP under the price on narrow cards. */
  rowCardPrices: { flexDirection: 'row', alignItems: 'baseline', gap: 5, flexShrink: 1 },
  /*
   * The biggest number on the card, and tabular so a column of prices does not wobble.
   * 16 against an 11 mrp is the whole hierarchy in two numbers: what it costs, what it
   * used to cost, and no doubt about which is which.
   */
  rowCardPrice: { fontSize: 18, lineHeight: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rowCardMrp: {
    fontSize: 11,
    fontWeight: '400',
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },
  rowCardAdd: {
    /* `+ ADD` pill, matching the grid card: the word is what says "this spends
       money" on a tile that otherwise opens the product sheet. */
    flexDirection: 'row',
    gap: 1,
    paddingHorizontal: 9,
    height: 30,
    minWidth: 30,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    /* Soft-UI, same control light as the grid card's add button. */
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 2px 4px rgba(150, 100, 20, 0.28)',
  },
  rowCardStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.full,
    overflow: 'hidden',
    /* Soft-UI well, same as the grid card's quantity stepper. */
    boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.32), 0 2px 4px rgba(120, 80, 20, 0.26)',
  },
  rowCardStepBtn: {
    width: 28,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCardStepQty: {
    minWidth: 18,
    textAlign: 'center',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: ON_BRAND,
  },
  // ---- Nearby stores ----
  /* A breath under the heading: they were touching, which read as one wrapped
     sentence rather than a title and its count. */
  /*
   * The count line under "Stores near you".
   *
   * 600 at a 2dp gap made it read as a second heading — measured on the build, where
   * "3 verified partners in Makrana" sat as heavy as the section title with its
   * descenders touching. A subtitle is 500 and needs a 4dp gap to stop looking like a
   * wrap of the line above it.
   */
  storeCard: {
    width: 224,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    ...CARD.raised.layers.ambient,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  storeCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storeAvatar: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeOpenChip: {
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  storeOpenText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  storeName: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.1,
    marginTop: 8,
  },
  /*
   * `flexShrink` on every text child of a fixed-width card. The card is 224 wide
   * and the row inside it is untouched by that: "15 min prep · min ₹49.00" ran
   * straight out of the card and was clipped mid-number ("min ₹"), which reads
   * as a price the shop refuses to finish telling you.
   */
  storeAddr: { fontSize: 12, lineHeight: 16, marginTop: 2, flexShrink: 1 },
  storeMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5, minWidth: 0 },
  storeMetaText: { fontSize: 12, fontWeight: '500', flexShrink: 1 },
  storeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    marginTop: SPACING.sm,
  },
  storeCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: ON_BRAND,
  },
  // ---- Concierge card ----
  // ---- Home toast ----
  homeToastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 116,
    alignItems: 'center',
  },
  homeToastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '92%',
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
  },
  homeToastText: {
    flexShrink: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.pureWhite,
  },
  // ---- Parchi modal ----
  parchiModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  parchiModalIcon: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubtitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    marginTop: 2,
  },
  parchiTabsRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  parchiTabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  parchiTabText: { ...TYPOGRAPHY.labelMd },
  parchiPhotoBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  parchiPhotoTitle: { ...TYPOGRAPHY.labelLg, textAlign: 'center' },
  parchiPhotoSub: { ...TYPOGRAPHY.bodySm, textAlign: 'center', lineHeight: 18 },
  parchiPhotoBtnRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  parchiPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  parchiPhotoBtnText: { ...TYPOGRAPHY.labelMd },
  ocrBusyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.xs,
  },
  ocrBusyText: { ...TYPOGRAPHY.bodySm },
  parchiVoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    marginTop: SPACING.xs,
  },
  parchiVoiceText: { ...TYPOGRAPHY.captionMin },
  parchiInput: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  parchiNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
  },
  parchiNoteText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
  },
  parchiResults: { marginTop: SPACING.sm, flexGrow: 0 },
  parchiResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginBottom: 6,
    gap: 8,
  },
  parchiQueryText: { fontSize: 11, fontWeight: '700' },
  parchiMatchName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
  },
  parchiMatchPrice: { fontSize: 11 },
  parchiNoMatch: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  parchiFooter: {
    flexDirection: 'row',
    gap: 8,
    marginTop: SPACING.md,
  },
  parchiParseBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
  },
  parchiParseText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_FAMILY.brandText,
  },
  parchiAddAllBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
  },
  parchiAddAllText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: ON_BRAND,
  },
  // ---- Zaff Fresh godown banner ----
});
