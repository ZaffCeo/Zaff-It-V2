/**
 * Layout for AdminReadinessCard.
 *
 * The card lives under `features/` because a screen may not import another screen
 * (`arch:check` enforces it), so it cannot borrow the ops board's StyleSheet. The
 * shell below is the same three declarations as `funnelCardStyles` — surface1,
 * `RADII.lg`, hairline border — and if a third card ever needs it, that is the
 * moment to promote the shell into `shared/ui`, not before.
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
  readinessPct: {
    ...TYPOGRAPHY.headlineMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  readinessCount: {
    ...TYPOGRAPHY.bodyMd,
    color: SURFACE_DARK.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 12,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.electricGreen,
  },
  readinessMetaRow: { flexDirection: 'row', gap: SPACING.sm },
  metaChip: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.textSecondary,
    backgroundColor: SURFACE_DARK.surface2,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.sm,
  },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  flagTextCol: { flex: 1, gap: SPACING.xxs },
  flagLabel: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  flagSub: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  switchBox: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
