/**
 * Layout styles for OrderTrackingScreen (ZAFF-IT v2.0).
 *
 * Keeps Screen 5 styling separate from state/telemetry logic so the screen stays
 * scannable and every card matches the shared Warm Cream tokens.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import { BRAND_COLORS, RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import {
  CARD_EDGE_TOKENS,
  CARD_RADIUS,
  CARD_SHADOW,
  GLASS_SURFACE,
  WARM,
} from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: WARM.canvas,
  },
  pad: {
    flex: 1,
    padding: SPACING.screenPadding,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  noticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: GLASS_SURFACE.light.fillMintTint,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.light.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  noticeText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
    color: WARM.mintInk,
  },
  errorStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    ...CARD_SHADOW,
  },
  card: {
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  escalationCard: {
    borderColor: BRAND_COLORS.goldenYellow,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  goldBadgeCircle: {
    width: 38,
    height: 38,
    borderRadius: RADII.full,
    backgroundColor: WARM.goldStart,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
    color: WARM.ink,
  },
  cardSubtitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.muted,
    marginTop: 2,
  },
  escalationNotice: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.ink,
    fontWeight: '500',
  },
  escalationActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  escPrimaryBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: WARM.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  escPrimaryText: {
    color: WARM.surface,
    fontWeight: '800',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  escSecondaryBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  escSecondaryText: {
    color: WARM.ink,
    fontWeight: '700',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  escCancelBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  escCancelText: {
    color: WARM.muted,
    fontWeight: '700',
    fontSize: TYPOGRAPHY.bodySm.fontSize,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.8,
  },
});
