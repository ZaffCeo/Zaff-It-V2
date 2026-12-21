/**
 * Layout for the home Food block — banner, dishes rail, combos rail.
 *
 * Colours come from tokens only (structure rule 10): the warm gradient is the
 * brand's own, the card is the warm palette's paper with the sand hairline, and
 * the door is a cream pill on gold so it reads as the one tappable object in
 * the band. Sizes are fixed — no measured dimensions anywhere.
 */
import { StyleSheet } from 'react-native';

import { BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

const GOLD_INK = BRAND_COLORS.goldInkDeep;

export const styles = StyleSheet.create({
  block: {
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  bannerPress: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
  },
  bannerTile: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    backgroundColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerText: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: GOLD_INK,
  },
  bannerSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: GOLD_INK,
    opacity: 0.85,
  },
  door: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: WARM.surface,
    borderRadius: RADII.full,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  doorText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    color: GOLD_INK,
  },
  railRow: {
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: SPACING.xs,
  },
  card: {
    width: 168,
    backgroundColor: WARM.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    overflow: 'hidden',
  },
  cardPhoto: {
    width: '100%',
    height: 104,
    backgroundColor: WARM.sandTint,
  },
  cardBody: {
    padding: SPACING.sm,
    gap: 4,
  },
  cardName: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
    color: WARM.ink,
    minHeight: TYPOGRAPHY.labelMd.fontSize * 2.4,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardPrice: {
    flex: 1,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    color: WARM.ink,
  },
  cardStore: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.ink,
    opacity: 0.6,
  },
  comboCard: {
    width: 236,
    backgroundColor: WARM.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    overflow: 'hidden',
  },
  comboMain: {
    padding: SPACING.sm,
    gap: 4,
  },
  comboChip: {
    alignSelf: 'flex-start',
    backgroundColor: WARM.sandTint,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  comboChipText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    color: WARM.ink,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  comboName: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '900',
    color: WARM.ink,
  },
  comboItems: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.ink,
    opacity: 0.75,
    minHeight: TYPOGRAPHY.bodySm.fontSize * 2.4,
  },
  comboStore: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.ink,
    opacity: 0.6,
  },
  comboPrice: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: WARM.ink,
  },
  comboAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
    backgroundColor: WARM.sandTint,
    paddingVertical: 10,
  },
  comboAddText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    color: WARM.ink,
  },
});
