/**
 * Zaff ReUse styles.
 *
 * Same page, same card, same radius as the product page: this is a corner of the same
 * shop, not a separate app. `styles` holds the posting sheet and the shared empty
 * state; `hubStyles` (below) holds the browse screens, which is where the design's
 * photographs, pills and two-column grid live.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, SHEET_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WARM.canvas },
  toast: {
    ...TYPOGRAPHY.bodySm,
    color: WARM.ink,
    backgroundColor: WARM.ctaSoft,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
  },

  list: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 96,
    gap: SPACING.md,
  },
  empty: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink, textAlign: 'center' },
  emptyBody: { ...TYPOGRAPHY.bodySm, color: WARM.muted, textAlign: 'center' },
  /*
   * The first-listing button. The hub's empty state used to be a sentence with no
   * way in: a customer who arrived on an empty ReUse could read "yours could be
   * the first" and had nothing to tap. The sell sheet was two taps away on a
   * segment they had no reason to press.
   */
  emptyCta: {
    marginTop: SPACING.md,
    backgroundColor: WARM.cta,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
  },
  emptyCtaText: {
    ...TYPOGRAPHY.labelMd,
    color: WARM.surface,
    fontWeight: '800',
  },

  note: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400', marginTop: SPACING.sm },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(49, 49, 15, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: WARM.surface,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    padding: SPACING.lg,
    maxHeight: '90%',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  sheetTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  label: { ...TYPOGRAPHY.labelMd, color: WARM.muted, marginBottom: 4 },
  /* The floor is the one field a seller must understand: it is private, and it blocks
   * offers. Two lines of small print, in the sheet, above the box. */
  floorHint: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400', marginBottom: 4 },
  /*
   * White on the cream sheet, with a sand hairline.
   *
   * The fill used to be `WARM.canvas` — the exact colour of the sheet behind it — so
   * a field with a placeholder looked like empty space: the sheet appeared to open
   * on its category chips, and the name field existed, was focusable and was
   * invisible. A form field has to look like a field.
   */
  input: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.ink,
    backgroundColor: WARM.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  inputError: { borderColor: WARM.offer },
  error: { ...TYPOGRAPHY.captionMin, color: WARM.offer, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  chipActive: { backgroundColor: WARM.ctaSoft, borderColor: WARM.cta },
  chipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  chipTextActive: { color: WARM.cta, fontWeight: '700' },
  publish: {
    backgroundColor: WARM.cta,
    paddingVertical: SPACING.md,
    borderRadius: RADII.md,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  publishBusy: { opacity: 0.7 },
  publishText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '700' },
});

/* ---------------------------------------------------------------------------
 * The hub, from the founder's design: same screen as the mock, in our greens.
 *
 * The mock's emerald is brighter than our action green and fails 4.5:1 under white
 * text, so the ReUse screens use `WARM.cta` — the same idea, 4.8:1, legible. The gold
 * ring on "Sell +" is the mock's amber, kept only as a 1 px ring, never as a text
 * background.
 * ------------------------------------------------------------------------- */
export const hubStyles = StyleSheet.create({
  /* Saved searches sit above the grid: a chip re-applies a filter set in one tap,
   * which is the whole reason the row exists. */
  savedWrap: { gap: 2, marginBottom: SPACING.xs },
  savedTitle: { ...TYPOGRAPHY.captionMin, color: WARM.muted },
  savedRow: { gap: SPACING.xs },
  savedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: WARM.sandTint,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  savedChipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  saveCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADII.md,
    backgroundColor: WARM.ctaSoft,
    marginBottom: SPACING.xs,
  },
  saveCtaText: { ...TYPOGRAPHY.labelMd, color: WARM.cta },
  savedNote: { ...TYPOGRAPHY.captionMin, color: WARM.cta, marginBottom: SPACING.xs },
  /* ── the thin header ──────────────────────────────────────────────────────
   * One row: back, the founder's banner at 44 dp, and the distance chip. The
   * banner used to own two rows and ~170 dp; this is the whole header now.
   */
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  headBack: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  headBackPressed: { backgroundColor: WARM.sandTint },
  /*
   * The banner at its own ratio, given room to shrink on a 320 dp phone.
   *
   * 56 dp, not 44: the founder's recut drops the infinity mark and keeps the wordmark,
   * the "BUY · SELL · RENT" strapline and the cheetah — at 44 the strapline turns into
   * texture. At 56 the wordmark is ~20 px and still reads as a mark beside a back chip.
   */
  headBanner: { height: 56, aspectRatio: 1080 / 460, flexShrink: 1, minWidth: 0 },
  headBannerImage: { width: '100%', height: '100%' },
  radiusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
    minHeight: 40,
    maxWidth: 168,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  radiusPillPressed: { backgroundColor: WARM.sandTint },
  radiusText: { ...TYPOGRAPHY.labelMd, color: WARM.ink, flexShrink: 1 },

  /* The count and the three sorts, on one line. Small on purpose: the number
   * proves the filter did something, the sorts are a nudge not a control panel. */
  resultsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.sm,
  },
  resultsText: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.muted,
    fontWeight: '600',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  resultsSpacer: { flex: 1 },
  sortPill: {
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  sortPillActive: { backgroundColor: WARM.ink, borderColor: WARM.ink },
  sortPillText: { ...TYPOGRAPHY.captionMin, color: WARM.ink, fontWeight: '600' },
  sortPillTextActive: { color: WARM.surface },

  /*
   * The bar the verbs live in: a sibling of the list, so it pushes content up
   * instead of floating over the last row of cards. Full-bleed, with the same
   * hairline the cards use, so it reads as the bottom of the page rather than as a
   * floating control. The pill inside keeps its own white ground.
   */

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.md,
    paddingHorizontal: SPACING.md,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
  },
  searchInput: { flex: 1, ...TYPOGRAPHY.bodyMd, color: WARM.ink, padding: 0 },

  /* Both chip rows are flex children of a column: without this they stretch to
   * whatever height is left over and a pill turns into a circle. */
  rowScroll: { flexGrow: 0, flexShrink: 0 },
  gridScroll: { flex: 1 },
  pillRow: { gap: SPACING.sm, paddingHorizontal: SPACING.screenPadding, paddingTop: SPACING.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.cta,
    backgroundColor: WARM.surface,
  },
  pillActive: { backgroundColor: WARM.cta },
  pillText: { ...TYPOGRAPHY.labelMd, color: WARM.cta },
  pillTextActive: { color: WARM.surface },

  catRow: { gap: SPACING.sm, paddingHorizontal: SPACING.screenPadding, paddingTop: SPACING.sm },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.surface,
  },
  catChipActive: { backgroundColor: WARM.ink },
  catChipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  catChipTextActive: { color: WARM.surface },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xl * 2,
  },
  gridCard: { width: '47.6%' },
  gridPhoto: {
    aspectRatio: 1,
    borderRadius: CARD_RADIUS,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gridPhotoImg: { width: '100%', height: '100%' },
  gridBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    maxWidth: '90%',
    backgroundColor: WARM.ink,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  gridBadgeVerified: { backgroundColor: WARM.cta },
  gridBadgeText: { ...TYPOGRAPHY.captionMin, color: WARM.surface, fontWeight: '600' },
  gridPrice: {
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  /* Two lines, always: a title that wraps to one line must not pull the area row up
   * and break the alignment of the grid. */
  gridTitle: { ...TYPOGRAPHY.bodySm, color: WARM.ink, minHeight: 34 },
  gridMetaRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: 2 },
  gridMeta: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },
});

/* ---------------------------------------------------------------------------
 * The item sheet: one photograph, three numbers to tap.
 * ------------------------------------------------------------------------- */
export const sheetStyles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(49, 49, 15, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: WARM.surface,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    maxHeight: '88%',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  title: { ...TYPOGRAPHY.titleMd, color: WARM.ink, flex: 1 },
  body: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xl, gap: SPACING.sm },
  photoWrap: {
    height: 220,
    borderRadius: CARD_RADIUS,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: { width: '100%', height: '100%' },
  trustRow: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: WARM.cta,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  trustText: { ...TYPOGRAPHY.captionMin, color: WARM.surface, fontWeight: '600' },
  price: { ...TYPOGRAPHY.headlineMd, color: WARM.ink, fontVariant: ['tabular-nums'] },
  priceAlt: { ...TYPOGRAPHY.labelMd, color: WARM.muted },
  meta: { ...TYPOGRAPHY.bodySm, color: WARM.muted },
  description: { ...TYPOGRAPHY.bodyMd, color: WARM.ink, marginTop: SPACING.xs },
  label: { ...TYPOGRAPHY.labelMd, color: WARM.muted, marginTop: SPACING.md },
  chipRow: { flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' },
  offerChip: {
    minHeight: 44,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.cta,
    backgroundColor: WARM.surface,
  },
  offerChipText: {
    ...TYPOGRAPHY.labelLg,
    color: WARM.cta,
    fontVariant: ['tabular-nums'],
  },
  primaryButton: {
    marginTop: SPACING.md,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.full,
    backgroundColor: WARM.cta,
  },
  primaryText: { ...TYPOGRAPHY.labelLg, color: WARM.surface },
  primaryAmount: {
    ...TYPOGRAPHY.labelLg,
    color: WARM.surface,
    fontVariant: ['tabular-nums'],
  },
  certTitle: { ...TYPOGRAPHY.labelLg, color: WARM.ink, marginTop: SPACING.md },
  certBody: { ...TYPOGRAPHY.bodySm, color: WARM.muted, marginTop: SPACING.xs },
  certFee: { ...TYPOGRAPHY.bodySm, color: WARM.muted, fontWeight: '600', marginTop: SPACING.xs },
  sentBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.ctaSoft,
  },
  sentText: { ...TYPOGRAPHY.bodySm, color: WARM.ink, flex: 1 },
  sellerRail: { gap: SPACING.sm, paddingVertical: SPACING.xs, paddingRight: SPACING.md },
  sellerCard: {
    width: 108,
    borderRadius: RADII.md,
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    overflow: 'hidden',
    paddingBottom: 6,
  },
  sellerPhoto: { width: '100%', height: 72, backgroundColor: WARM.faint },
  sellerTitle: {
    ...TYPOGRAPHY.labelMd,
    color: WARM.ink,
    paddingHorizontal: 6,
    marginTop: 4,
  },
  sellerPrice: { ...TYPOGRAPHY.labelMd, color: WARM.cta, paddingHorizontal: 6 },
  note: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400', marginTop: SPACING.md },
  /* The conversation is a quiet second option: white ground, gold hairline, gold icon —
     it must not compete with the offer chips above it. */
  chatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: 48,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  chatButtonText: { ...TYPOGRAPHY.labelMd, color: WARM.cta },
  /* Report link sits under Chat and above the cash note: quiet, never a primary
     action, but reachable in one tap when a listing is wrong. */
  reportLink: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.muted,
    textDecorationLine: 'underline',
    marginTop: SPACING.md,
  },
  reportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.sm },
  reportChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  reportChipText: { ...TYPOGRAPHY.bodySm, color: WARM.ink },
  reportSent: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.cta,
    marginTop: SPACING.md,
  },
  reportError: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.offer,
    marginTop: SPACING.xs,
  },
  /* Rent dates: two rows of 44dp chips and a live total. A rental needs dates in a
     shape a thumb can pick on a bus — five day counts and today/tomorrow. */
  rentLabel: { ...TYPOGRAPHY.labelMd, color: WARM.ink, marginTop: SPACING.md },
  rentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  rentChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  rentChipActive: { borderColor: WARM.cta, backgroundColor: WARM.ctaSoft },
  rentChipText: { ...TYPOGRAPHY.bodySm, color: WARM.ink },
  rentChipTextActive: { color: WARM.cta, fontWeight: '700' },
  rentTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
  },
  rentTotalLabel: { ...TYPOGRAPHY.bodySm, color: WARM.muted },
  rentTotalValue: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  sellerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 44,
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  sellerLinkText: { ...TYPOGRAPHY.labelMd, color: WARM.ink, flex: 1 },
});

/* ---------------------------------------------------------------------------
 * The distance sheet: five stops, each with the number behind it.
 * ------------------------------------------------------------------------- */
export const radiusStyles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(49, 49, 15, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: WARM.surface,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
    gap: 6,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: WARM.sandBorder,
    marginTop: SPACING.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
  },
  title: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  /* 52 dp rows: this is a five-item list aimed at a thumb, not a menu. */
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  rowActive: { borderColor: WARM.cta, backgroundColor: WARM.ctaSoft },
  rowText: { ...TYPOGRAPHY.bodyMd, color: WARM.ink, flex: 1 },
  rowTextActive: { color: WARM.cta, fontWeight: '700' },
  rowCount: {
    ...TYPOGRAPHY.labelMd,
    color: WARM.muted,
    fontVariant: ['tabular-nums'],
  },
  note: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400', marginTop: SPACING.sm },
});
