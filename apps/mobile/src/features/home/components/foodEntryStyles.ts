/**
 * Layout for the home Food block — banner, dishes rail, combos rail.
 *
 * The banner is the founder's art, so this file only owns its frame: screen
 * padding, the card radius, and the 2:1 box that shows the webp at its natural
 * ratio without cropping. Everything else is the warm palette's paper with the
 * sand hairline (structure rule 10: tokens only, no literals). Sizes are
 * fixed — no measured dimensions anywhere.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  block: {
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  bannerPress: {
    marginHorizontal: SPACING.screenPadding,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    overflow: 'hidden',
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  bannerImage: {
    width: '100%',
    /** The founder's banner is a 4:1 canvas (4096×1024 source) — match it so it never letterboxes. */
    aspectRatio: 4,
    backgroundColor: WARM.sandTint,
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
    borderColor: CARD_EDGE_TOKENS.border,
    overflow: 'hidden',
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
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
    borderColor: CARD_EDGE_TOKENS.border,
    overflow: 'hidden',
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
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
