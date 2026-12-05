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
import { StyleSheet } from 'react-native';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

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
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  coinChip: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  coinMark: {
    width: 44,
    height: 44,
  },
  brandLogo: {
    width: 55,
    height: 26,
  },
  etaPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  etaPillText: {
    fontSize: 10,
    fontWeight: '800' as const,
    color: BRAND_COLORS.goldPressedText,
    letterSpacing: 0.3,
  },
  avatarBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    gap: SPACING.sm,
  },
  locationTextWrap: {
    flex: 1,
  },
  locationSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '500',
  },
  locationMain: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  activeFilterRow: { marginTop: SPACING.xs },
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
  promoBanner: {
    backgroundColor: BRAND_COLORS.goldMid,
    borderRadius: RADII.lg,
    padding: SPACING.sm,
    gap: SPACING.sm,
    overflow: 'hidden',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.xs,
  },
  seeAllText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
  },
  emptyPad: {
    paddingVertical: SPACING.lg,
  },
  /**
   * One row of the two-column product grid.
   *
   * The list is chunked into rows (see `homeRows`) so a full-width banner can
   * sit between them. `alignItems: stretch` keeps both cards the same height
   * when one name wraps to two lines, exactly as `numColumns={2}` did.
   */
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  /** Holds the empty half of an odd last row so the lone card keeps half width. */
  gridSpacer: {
    flex: 1,
    margin: 4,
  },
  productCard: {
    flex: 1,
    margin: 4,
    padding: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    gap: SPACING.xs,
    overflow: 'hidden',
  },
  productVisualBox: {
    height: 96,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  productImage: {
    width: '100%',
    height: '100%',
  },
  productArtText: {
    fontSize: 44,
  },
  discountBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: BRAND_COLORS.electricGreen,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  discountBadgeText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  freshBadge: {
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  freshBadgeText: {
    color: BRAND_COLORS.charcoalBlack,
  },
  heartBtn: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  etaChip: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: RADII.full,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  etaText: {
    fontSize: 10,
    fontWeight: '800',
  },
  productName: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    minHeight: 36,
  },
  unitLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
  },
  savingsText: {
    fontSize: 10,
    fontWeight: '700',
    color: BRAND_COLORS.electricGreen,
    marginTop: -2,
  },
  productBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 4,
  },
  priceStack: {
    flexShrink: 1,
  },
  sellingPrice: {
    fontSize: 15,
    fontWeight: '800',
  },
  mrpPrice: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    textDecorationLine: 'line-through',
  },
  addButton: {
    minWidth: 68,
    minHeight: 42,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.electricGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
    gap: 2,
  },
  addButtonText: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.electricGreen,
    borderRadius: RADII.sm,
    minHeight: 42,
  },
  stepperBtn: {
    minWidth: 34,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    minWidth: 16,
    textAlign: 'center',
  },
  oosBadge: {
    minHeight: 42,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    borderWidth: 1,
    justifyContent: 'center',
  },
  oosText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  modalCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modalTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  modalBody: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  modalBtn: {
    flex: 1,
  },
  // ---- Stitch home wave: live strip ----
  // ---- Parchi banner ----
  // ---- Shop By Category grid ----
  // ---- Themed horizontal rows ----
  rowSection: { marginTop: SPACING.lg },
  rowTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBadge: {
    backgroundColor: 'rgba(255,199,3,0.2)',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  rowBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellowPressed,
    letterSpacing: 0.5,
  },
  rowScroll: { gap: 8, paddingRight: SPACING.lg },
  rowCardWrap: { width: 132 },
  rowEmpty: { fontSize: TYPOGRAPHY.bodySm.fontSize, paddingVertical: SPACING.md },
  rowCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 6,
  },
  rowCardVisual: {
    height: 84,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  rowCardImage: { width: 66, height: 66 },
  rowCardArt: { fontSize: 34 },
  rowCardBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  rowCardBadgeText: { fontSize: 8, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  rowCardName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    minHeight: 30,
  },
  rowCardUnit: { fontSize: 10, marginTop: 1 },
  rowCardPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
  },
  rowCardPrice: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  rowCardMrp: { fontSize: 9, textDecorationLine: 'line-through' },
  rowCardAdd: {
    width: 30,
    height: 28,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCardStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.sm,
  },
  rowCardStepBtn: {
    width: 26,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCardStepQty: {
    minWidth: 18,
    textAlign: 'center',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Nearby stores ----
  storesCount: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
  storeCard: {
    width: 224,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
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
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  storeOpenText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  storeName: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
    marginTop: 6,
  },
  storeAddr: { fontSize: 10, marginTop: 2 },
  storeMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  storeMetaText: { fontSize: 10, fontWeight: '600' },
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
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Concierge card ----
  conciergeCard: { marginTop: SPACING.lg },
  conciergeGradient: {
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  conciergeBadge: { marginBottom: 6 },
  conciergeBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 0.6,
  },
  conciergeTitle: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.pureWhite,
    lineHeight: TYPOGRAPHY.headlineLg.lineHeight,
  },
  conciergeSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    color: 'rgba(255,255,255,0.72)',
    marginTop: 5,
  },
  conciergeCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginTop: SPACING.md,
  },
  conciergeCtaText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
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
    backgroundColor: '#1A1D20',
    borderRadius: 999,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  homeToastText: {
    flexShrink: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.pureWhite,
  },
  // ---- Parchi modal ----
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xl,
    maxHeight: '86%',
  },
  modalGrabber: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(148,163,184,0.5)',
    marginBottom: SPACING.md,
  },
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
  parchiQueryText: { fontSize: 10, fontWeight: '700' },
  parchiMatchName: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
  },
  parchiMatchPrice: { fontSize: 10 },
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
    color: BRAND_COLORS.goldenYellowPressed,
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
    color: BRAND_COLORS.charcoalBlack,
  },
  // ---- Zaff Fresh godown banner ----
  zaffFreshWrap: { marginTop: SPACING.lg },
  zaffFreshGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  zaffFreshLeft: { flex: 1, paddingRight: SPACING.sm },
  zaffFreshBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: 'rgba(14,42,22,0.35)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    marginBottom: 6,
  },
  zaffFreshBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: BRAND_COLORS.goldSoftStrong,
    letterSpacing: 0.6,
  },
  zaffFreshTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.pureWhite,
  },
  zaffFreshSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 3,
  },
  zaffFreshCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: BRAND_COLORS.goldSoftStrong,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    marginTop: SPACING.sm,
  },
  zaffFreshCtaText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.greenInk,
  },
  zaffFreshArt: {
    width: 62,
    height: 62,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,235,153,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaffFreshArtText: { fontSize: 22 },
});
