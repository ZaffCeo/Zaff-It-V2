/**
 * The home screen's ReUse block: the founder's banner, one door, and two rails.
 *
 * ## The sample this follows
 *
 * The founder sent a device render (2026-12-18) of the block they want: the artwork in a
 * white card with a green arrow disc on its right, one "View all ›" line under it, then a
 * row of things for sale and a row of things for rent. The cards in that render are
 * *horizontal* — a colour spine (green for sale, amber for rent), the picture, the title,
 * a "For sale"/"For rent" chip and the price — which is a different card from the hub's
 * grid card on purpose: this rail is read at a glance while scrolling for groceries, and
 * the hub card is read with the thumb, one tap from the item sheet.
 *
 * ## What the banner is, and what it is not
 *
 * The artwork is the founder's own sheet, recut by `tools/reuse-banner/cut.py`; nothing is
 * redrawn or retyped. The card around it is white with a sand hairline — no green fill, no
 * gradient — because the art already carries the green wordmark and a green card behind it
 * made the wordmark and the background fight. The one green in the card is the arrow disc,
 * which is the only affordance: the art says "BUY · SELL · RENT" and the card does not
 * repeat it in type.
 *
 * ## Sizes
 *
 * Banner keeps the art's own 1080 × 460 ratio (no crop: a cover crop takes the cheetah's
 * ears and the strapline with it). The rail card is 152 wide so two and a half are visible
 * on a 390 dp phone — enough to read as a rail, which is what makes a thumb try to swipe.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  /* One window for the whole block. Rails scroll inside it and clip at the rounded
   * corners, which is what makes the frame read as a shelf rather than a list. */
  frame: {
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
    paddingVertical: 10,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
    overflow: 'hidden',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: 10,
    /* No gap above: the frame's own padding is the spacing now, and the founder asked for
     * the banner and the line under it to be closer together. */
    marginTop: 0,
    /* The art's own ratio, on the wrapper: React Native Web sizes an image box from the
     * asset's pixels, so a ratio set on the image itself is right on a device and wrong
     * in the browser. */
    aspectRatio: 1080 / 460,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
    padding: SPACING.sm,
  },
  bannerPressed: { backgroundColor: WARM.canvas },
  bannerArt: { flex: 1, minHeight: 0 },
  bannerArtImage: { width: '100%', height: '100%' },
  /* The one green in the card, and the only thing that looks like a button. 40 dp with a
   * 4 dp `hitSlop` on the whole card around it: the card itself is the tap target. */
  bannerGo: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.leaf,
  },

  /* The door: one line, right-aligned, in the art's own green — it reads as the banner's
   * continuation rather than as a second section. */
  doorRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    /* 2 dp under the artwork: the founder asked for the banner and the line to be closer,
     * and the frame already separates the block from its neighbours. */
    marginTop: 2,
    marginBottom: 2,
  },
  door: { flexDirection: 'row', alignItems: 'center', gap: 1, minHeight: 26 },
  doorText: { ...TYPOGRAPHY.labelMd, color: WARM.leaf, fontWeight: '600' },

  /* 10 between cards, and between the two rails: the founder asked for the rails closer,
   * and the chips on the cards now do the job the old headings did. */
  rail: {
    gap: 10,
    paddingHorizontal: 10,
    paddingBottom: SPACING.sm,
  },

  card: {
    width: 152,
    minHeight: 92,
    flexDirection: 'row',
    backgroundColor: WARM.surface,
    borderRadius: RADII.md + 2,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    overflow: 'hidden',
  },
  /* The spine is what tells a customer "for rent" before they read a word: green = buy it,
   * amber = by the day. It is a state of the card, not decoration. */
  cardSpine: { width: 4, alignSelf: 'stretch' },
  spineSale: { backgroundColor: WARM.leaf },
  spineRent: { backgroundColor: WARM.cta },
  cardPhoto: {
    width: 46,
    height: 46,
    borderRadius: RADII.sm + 2,
    margin: SPACING.sm,
    alignSelf: 'center',
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardPhotoImg: { width: '100%', height: '100%' },
  cardBody: { flex: 1, paddingVertical: SPACING.sm, paddingRight: SPACING.sm, gap: 3 },
  cardTitle: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '700' },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: RADII.full,
  },
  chipSale: { backgroundColor: SURFACE_CREAM.greenChipBg },
  chipRent: { backgroundColor: SURFACE_CREAM.amberChipBg },
  chipText: { ...TYPOGRAPHY.captionMin, fontWeight: '600' },
  chipSaleText: { color: SURFACE_CREAM.greenChipText },
  chipRentText: { color: SURFACE_CREAM.amberChipText },
  cardPrice: {
    ...TYPOGRAPHY.labelLg,
    color: WARM.ink,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
