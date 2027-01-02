/**
 * Layout for the home Food block — text banner, dishes rail, combos rail.
 *
 * No photos: the banner is a warm placeholder card with the title, promise
 * and call, and every dish card leads with a placeholder tile printing the
 * dish's initials. Everything else is the warm palette's paper with the sand
 * hairline (structure rule 10: tokens only, no literals).
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';

const webShadow = (): ViewStyle | null =>
  Platform.OS === 'web' ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as ViewStyle) : null;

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
    backgroundColor: WARM.sandTint,
    overflow: 'hidden',
    ...CARD_SHADOW,
    ...webShadow(),
  },
  bannerBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
  },
  bannerText: { flex: 1, gap: 2 },
  bannerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    color: WARM.ink,
  },
  bannerSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.muted,
  },
  bannerCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 36,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
  },
  bannerCtaText: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    color: WARM.goldInk,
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
    ...webShadow(),
  },
  cardPlaceholder: {
    width: '100%',
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.sandTint,
  },
  cardPlaceholderText: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: WARM.goldInk,
    letterSpacing: 1,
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
    ...webShadow(),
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
  comboAdded: {
    backgroundColor: WARM.mintBg,
  },
  comboAddedText: {
    color: WARM.mintInk,
  },
});
