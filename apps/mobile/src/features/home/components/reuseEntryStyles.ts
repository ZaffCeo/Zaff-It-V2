/**
 * The home screen's two ReUse pieces: a 62 px banner and a rail of real things.
 *
 * The banner is deliberately the height of one product row — any taller and it pushes
 * the breakfast shelf below the fold on a 390 × 844 phone, which is the shelf that
 * sells at 7 a.m.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.lg,
    height: 62,
    paddingHorizontal: SPACING.md,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.gold,
    backgroundColor: WARM.surface,
  },
  bannerMark: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.ctaSoft,
  },
  bannerInfinity: { ...TYPOGRAPHY.titleMd, color: WARM.cta, marginTop: -2 },
  bannerText: { flex: 1, minWidth: 0 },
  bannerTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  bannerTitleGreen: { color: WARM.cta },
  bannerSub: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },
  bannerCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: WARM.cta,
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
  },
  bannerCtaText: { ...TYPOGRAPHY.labelMd, color: WARM.surface },

  railSection: { marginTop: SPACING.lg },
  railHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
  },
  railTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  railLink: { ...TYPOGRAPHY.labelMd, color: WARM.cta },
  railLinkArrow: { ...TYPOGRAPHY.titleMd, color: WARM.cta },
  rail: { gap: SPACING.md, paddingHorizontal: SPACING.screenPadding, paddingBottom: SPACING.xs },

  railCard: {
    /* 156, and two lines of name: at 148 a single line ellipsised "Godrej 3-seat
     * so…" on every card, which makes a rail of strangers' things look like a
     * technical glitch rather than a shop. */
    width: 156,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    padding: SPACING.sm,
    gap: 2,
  },
  railPhoto: {
    height: 96,
    borderRadius: RADII.md,
    backgroundColor: WARM.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  railPhotoImg: { width: '100%', height: '100%' },
  railBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: WARM.cta,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  railBadgeText: { ...TYPOGRAPHY.captionMin, color: WARM.surface, fontWeight: '600' },
  railPrice: {
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  railName: { ...TYPOGRAPHY.labelMd, color: WARM.muted },
  railDistanceRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  railDistance: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },

  railEnd: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 6 },
  railEndDisc: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.cta,
  },
  railEndText: { ...TYPOGRAPHY.captionMin, color: WARM.cta, textAlign: 'center' },
});
