/**
 * Styles for `RiderEarningsScreen`.
 *
 * Rider surfaces are dark (`SURFACE_DARK`) and read in sunlight on a phone held
 * one-handed, so: charcoal canvas, one card family, money in the largest type on
 * the screen, and colour only where it means something (owed cash, verified,
 * rejected). No decorative tint — a rider scanning this at a doorstep must see the
 * number before the styling.
 */
import { StyleSheet } from 'react-native';
import {
  ELEVATION,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: SURFACE_DARK.background },
  scroll: { flex: 1 },
  container: { padding: SPACING.screenPadding, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  headerText: { flex: 1 },
  title: { ...TYPOGRAPHY.headlineLg, color: SURFACE_DARK.textPrimary },
  subtitle: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary, marginTop: SPACING.xxs },
  refreshButton: {
    width: TOUCH_TARGETS.iconButtonSize,
    height: TOUCH_TARGETS.iconButtonSize,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
  },

  heroCard: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    ...ELEVATION.md,
  },
  heroEyebrow: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.brandOnDark,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  heroAmount: { ...TYPOGRAPHY.displayLg, color: SURFACE_DARK.textPrimary, marginTop: SPACING.xs },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  heroMeta: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  heroDivider: { width: 1, height: 12, backgroundColor: SURFACE_DARK.border },

  statRow: { flexDirection: 'row', gap: SPACING.md },
  statCard: {
    flex: 1,
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.xxs,
  },
  statValue: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary },
  statLabel: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },

  card: {
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    gap: SPACING.md,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary },
  cardBody: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary },

  codBanner: {
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xxs,
    borderWidth: 1,
    backgroundColor: STATUS_COLORS.warningBgDark,
    borderColor: STATUS_COLORS.warningBright,
  },
  codBannerOverdue: {
    backgroundColor: STATUS_COLORS.errorBgDark,
    borderColor: STATUS_COLORS.errorBright,
  },
  codBannerTitle: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.textPrimary },
  codAmount: { ...TYPOGRAPHY.headlineLg, color: SURFACE_DARK.textPrimary },

  /* The one place on this screen that shouts. A shortfall is money the platform has
   * already counted as collected; it blocks new COD orders, so it earns the loudest
   * border in the palette — and nothing else here uses red. */
  shortfallRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    padding: SPACING.md,
    borderWidth: 1,
    backgroundColor: STATUS_COLORS.errorBgDark,
    borderColor: STATUS_COLORS.errorBright,
  },
  shortfallBody: { flex: 1, gap: SPACING.xxs },
  shortfallTitle: { ...TYPOGRAPHY.labelLg, color: STATUS_COLORS.errorBright },

  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: TOUCH_TARGETS.chipMinHeight,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: RADII.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: SURFACE_DARK.border,
  },
  checkboxOn: {
    backgroundColor: SURFACE_DARK.brandOnDark,
    borderColor: SURFACE_DARK.brandOnDark,
  },
  orderText: { flex: 1, gap: SPACING.xxs },
  orderCode: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary },
  orderTime: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  orderAmount: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary },

  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
  },
  totalLabel: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary },
  totalValue: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary },

  depositRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: SURFACE_DARK.border,
  },
  depositBody: { flex: 1, gap: SPACING.xxs },
  depositAmount: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary },
  depositMeta: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xxs, borderRadius: RADII.sm },
  chipText: { ...TYPOGRAPHY.captionMin },

  emptyBox: { alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xl },
  emptyTitle: { ...TYPOGRAPHY.titleMd, color: SURFACE_DARK.textPrimary, textAlign: 'center' },
  emptyBody: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textSecondary,
    textAlign: 'center',
    paddingHorizontal: SPACING.lg,
  },
  footnote: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted, textAlign: 'center' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACING.md },
});
