/**
 * The home screen's ReUse block: the founder's band, its Explore door, and two rails.
 *
 * ## What changed in round 129, and why
 *
 * The founder sent a new sheet and three instructions: the old banner goes, this one
 * arrives in its place, it gets **thinner** ("patla") so there is room **beside** it for
 * an **Explore** button, and the two have to look like one thing.
 *
 * So the band is a row, not a hero:
 *
 * ```text
 *  ┌ Zaff ReUse ─────────────────────────┐
 *  │  Zaff ReUse            ╭───────────╮ │
 *  │  BUY · SELL · RENT mascot │ Explore → │ │
 *  └────────────────────────┴───────────┴─┘
 * ```
 *
 * The art keeps its own ratio and its own paper; the door is the only coloured object in
 * the band, in the art's own green with the art's own gold, so the two read as one plate.
 * The "View all ›" line that used to sit under the artwork is gone — it was a second word
 * for the same tap once a labelled door exists — and the band is 116 dp instead of the
 * 152 dp a full-width hero took.
 *
 * ## What the banner is, and what it is not
 *
 * The artwork is the founder's own sheet, cut by `tools/reuse-banner/cut.py`; nothing is
 * redrawn or retyped. It sits on the page's own paper — no card, no frame, no hairline, no
 * green fill — because the sheet's ground is keyed to transparency and the band is the
 * page. Nothing is overlaid on the art either: the wordmark owns the left, the cheetah the
 * right, the strapline the bottom, and every corner is already used.
 *
 * ## Sizes
 *
 * The art is 96 dp tall at its own 2.444 ratio (234.6 dp wide) in a 116 dp band; a 360 dp
 * phone shrinks it with `contain` rather than cropping the wordmark. The band now sits in
 * a thin hairline frame on the white surface, so the banner reads as its own object on
 * the cream page. The rail card is 156 wide and its picture 52 — smaller, so more cards
 * show at once, with a soft shadow, a tinted photo stage and the tone spine.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import { RADII, SPACING, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';
import {
  REUSE_ART_HEIGHT,
  REUSE_BAND_HEIGHT,
  REUSE_DOOR_HEIGHT,
  REUSE_GOLD_RING,
  REUSE_GREEN_TOP,
} from './reuseBandTheme';

/** Rail card width, shared with the snap interval in `ReuseEntry.tsx`. */
export const REUSE_CARD_W = 156;
/** Gap between rail cards, shared with the snap interval. */
export const REUSE_CARD_GAP = 10;

export const styles = StyleSheet.create({
  /*
   * No frame. The founder's verdict on round 125's one-card window was blunt and right:
   * boxing the banner and the rails made the whole block smaller *and* further from the
   * edge it lives on — a 16 dp gutter, a 1 dp border and 10 dp of inner padding, all
   * taken off the width of a marketplace that needs width to look alive. The block is a
   * sequence on the page now: the band, then the rails.
   */
  block: {
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },

  /* One row: the art, then the door. The gap is the page's small step, so the door reads
   * as the band's own second half and not as a card parked next to a picture. */
  band: {
    height: REUSE_BAND_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    backgroundColor: WARM.surface,
    borderRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: WARM.sandBorder,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  /*
   * The art's box. Fixed height, flexible width: at 390 dp the box is 254 dp wide and the
   * art draws at its full 234.6 dp; on a narrower phone the box narrows and `contain`
   * scales the wordmark down instead of cropping it. `contentPosition="left center"` keeps
   * whatever slack is left on the *door's* side of the picture, not the page's.
   */
  bandArt: {
    flex: 1,
    height: REUSE_ART_HEIGHT,
    justifyContent: 'center',
  },
  bandArtPressed: { opacity: 0.9 },
  bandArtImage: { width: '100%', height: '100%' },

  /*
   * The door.
   *
   * A pill, because the band has no corners to fit a rounded rectangle into; green,
   * because the art it stands next to is green; and ringed in the art's gold, which is the
   * one colour on the sheet that is not already doing a job — it is the dot before "BUY"
   * and the swoosh under "Zaff". The gradient is vertical and only one stop deep, so the
   * pill reads as moulded rather than painted, and the shadow is the warm ink at 18% so it
   * floats off the paper instead of sitting in it.
   */
  explore: {
    height: REUSE_DOOR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 16,
    paddingRight: 13,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: REUSE_GOLD_RING,
    backgroundColor: REUSE_GREEN_TOP,
    shadowColor: WARM.shadow,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  explorePressed: {
    transform: [{ scale: 0.96 }],
    shadowOpacity: 0.1,
    elevation: 1,
  },
  /* The fill is its own layer so the pill's ring and shadow stay crisp above it. The
   * absolute fill comes from `StyleSheet.absoluteFill` at the call site — this type does
   * not expose the object form. */
  exploreFill: { borderRadius: RADII.full },
  exploreText: {
    ...TYPOGRAPHY.labelMd,
    // White measures 5.34:1 on the door's green top and 8.11:1 on its bottom.
    // `onPrimary` is the ink for a gold primary — on this green it was 3.26:1.
    color: SURFACE_CREAM.onSuccess,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  /* 10 between cards, and between the two rails: the founder asked for the rails closer,
   * and the chips on the cards now do the job the old headings did. */
  /* 10 between cards, and between the two rails: the founder asked for the rails closer,
   * and the chips on the cards now do the job the old headings did. */
  rail: {
    gap: REUSE_CARD_GAP,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
  },

  /*
   * The smaller premium card: a white plate on a soft warm shadow, a hairline outline,
   * and a tone spine so sale vs rent is read before a word is. The corner radius is the
   * 16 dp card radius, and the photo sits in a tinted stage that carries the same tone.
   */
  card: {
    width: REUSE_CARD_W,
    minHeight: 92,
    flexDirection: 'row',
    backgroundColor: WARM.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  /* The spine is what tells a customer "for rent" before they read a word: green = buy it,
   * amber = by the day. It is a state of the card, not decoration. */
  cardSpine: {
    width: 3,
    alignSelf: 'stretch',
    borderTopLeftRadius: RADII.lg,
    borderBottomLeftRadius: RADII.lg,
  },
  spineSale: { backgroundColor: WARM.leaf },
  spineRent: { backgroundColor: WARM.cta },
  cardPhoto: {
    width: 52,
    height: 52,
    borderRadius: RADII.md,
    marginLeft: SPACING.sm,
    marginRight: SPACING.xs,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoSale: { backgroundColor: SURFACE_CREAM.greenChipBg },
  photoRent: { backgroundColor: SURFACE_CREAM.amberChipBg },
  cardPhotoImg: { width: '100%', height: '100%' },
  cardBody: {
    flex: 1,
    paddingVertical: SPACING.xs + 2,
    paddingRight: SPACING.xs + 2,
    justifyContent: 'center',
    gap: 2,
  },
  cardTitle: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '700', lineHeight: 16 },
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
    marginTop: 1,
    color: WARM.ink,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
