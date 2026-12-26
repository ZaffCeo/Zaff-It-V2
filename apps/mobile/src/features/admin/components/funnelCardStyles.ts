/**
 * Layout for FunnelCard, on the dark ops board.
 *
 * Same card shell as `adminOpsBoardStyles` — surface1 on the dark ramp, `RADII.lg`,
 * a hairline border — because the card sits between two of those and a second
 * interpretation of "card" is exactly the drift the design ratchets exist to stop.
 */
import { StyleSheet } from 'react-native';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  card: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  window: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textSecondary },
  note: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
  },
  rowLabel: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary, flexShrink: 1 },
  rowRight: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.sm },
  rowCount: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowRate: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  footerChip: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textSecondary,
    backgroundColor: SURFACE_DARK.surface2,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  retry: {
    alignSelf: 'flex-start',
    minHeight: TOUCH_TARGETS.minSize,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
  },
  retryText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.brandOnDark },
});
