import { StyleSheet } from 'react-native';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

/** Rider laundry board styles — same dark-card vocabulary as RiderTasksScreen. */
export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: SURFACE_DARK.background },
  container: { padding: SPACING.screenPadding, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  title: { ...TYPOGRAPHY.headlineLg, color: SURFACE_DARK.textPrimary },
  sectionLabel: { ...TYPOGRAPHY.labelLg, color: BRAND_COLORS.goldenYellow },
  taskCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  taskCardMine: {
    borderColor: BRAND_COLORS.goldenYellow,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface3,
  },
  statusChipText: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.brandOnDark },
  metaLine: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textPrimary },
  addressLine: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary },
  notesLine: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textMuted },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  phoneText: { ...TYPOGRAPHY.labelLg, color: BRAND_COLORS.goldenYellow },
  priceText: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.brandOnDark,
    fontVariant: ['tabular-nums'],
  },
  actionBtn: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  actionBtnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
  noticeText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.brandOnDark },
  errorText: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
});
