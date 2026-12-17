/**
 * The home screen's two ReUse pieces: the founder's banner, and the two rails.
 *
 * The banner keeps the artwork's own ratio (1080 × 460 → 358 × 152 on a 390 dp phone)
 * rather than being cropped into a 62 dp strip: a cover crop of that art takes the
 * cheetah's ears and the "BUY · SELL · RENT" line with it. The height that costs is
 * paid back by the card below it — the rail cards lost a third of their height in the
 * same pass (see `railCard`), so the block takes less room than it did.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: SPACING.screenPadding,
    /* 12, not 16: the block now sits directly under the category grid and the founder
     * asked for the rails to be closer to the banner, so the air above it is the first
     * place that could be given back. */
    marginTop: SPACING.md,
    /* The art's own ratio, on the wrapper: React Native Web sizes an image box from
     * the asset's pixels, so a ratio set on the image itself is right on a device and
     * wrong in the browser. */
    aspectRatio: 1080 / 460,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.gold,
    backgroundColor: WARM.surface,
    padding: SPACING.sm,
  },
  bannerPressed: { backgroundColor: WARM.canvas },
  bannerArt: { flex: 1, minHeight: 0 },
  bannerArtImage: { width: '100%', height: '100%' },
  /* One arrow, beside the art rather than on top of it: the cheetah's shoe and the
   * strapline live in the corners, and a disc over either is a smudge. The art already
   * says "BUY · SELL · RENT", so the arrow is the only word the card adds. */
  bannerGo: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.cta,
  },

  /* 8 between "Used items" and "Rented items" (it was 16 twice over: a 16 margin and an
   * 8 heading gap, so two rails that belong together read as two separate sections).
   * The founder asked for them closer; the two headings are what separates them now,
   * not empty space. */
  railSection: { marginTop: SPACING.sm },
  railHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.xs,
  },
  railTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  railLink: { ...TYPOGRAPHY.labelMd, color: WARM.cta },
  railLinkArrow: { ...TYPOGRAPHY.titleMd, color: WARM.cta },
  rail: { gap: SPACING.md, paddingHorizontal: SPACING.screenPadding, paddingBottom: SPACING.xs },

  railCard: {
    /* 124 wide, 76 of photograph: three cards and a sliver of the fourth on a 390 dp
     * phone, which is what makes a rail look like something to swipe. The card is
     * ~134 dp tall against the 180 it was, and the price moving onto the photo is most
     * of the saving. */
    width: 124,
    backgroundColor: WARM.surface,
    borderRadius: RADII.md + 4,
    padding: 6,
    gap: 2,
  },
  railPhoto: {
    height: 76,
    borderRadius: RADII.md,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  railPhotoImg: { width: '100%', height: '100%' },
  railBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    backgroundColor: WARM.cta,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: RADII.sm,
  },
  railBadgeText: { ...TYPOGRAPHY.captionMin, color: WARM.surface, fontWeight: '600' },
  /* The price on the photograph: white chip, ink number, tabular so two cards side by
   * side line up their digits. */
  railPriceChip: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    maxWidth: '92%',
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  railPriceText: {
    ...TYPOGRAPHY.labelMd,
    color: WARM.ink,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  railName: { ...TYPOGRAPHY.labelMd, color: WARM.ink, minHeight: 30, marginTop: 2 },
  railDistanceRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  railDistance: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },

  railEnd: { width: 64, alignItems: 'center', justifyContent: 'center', gap: 4 },
  railEndDisc: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.cta,
  },
  railEndText: { ...TYPOGRAPHY.captionMin, color: WARM.cta, textAlign: 'center' },
});
