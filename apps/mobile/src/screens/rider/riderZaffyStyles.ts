/**
 * Layout for RiderZaffyScreen.
 *
 * Style objects hold no state, so they live outside the screen (see
 * docs/CODE_STRUCTURE.md). Tokens only — no raw colour literals.
 */
import { StyleSheet } from 'react-native';
import {
  BRAND_COLORS,
  BRAND_FAMILY,
  RADII,
  SPACING,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BRAND_COLORS.goldenYellow },
  flex: { flex: 1, backgroundColor: SURFACE_DARK.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  headerCenter: { flex: 1, marginLeft: SPACING.xxs },
  headerTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
  },
  headerSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    color: BRAND_FAMILY.onBrand,
    fontWeight: '600',
  },
  listContent: { padding: SPACING.md, paddingBottom: SPACING.lg, flexGrow: 1 },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xl,
  },
  emptyTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    color: SURFACE_DARK.textPrimary,
  },
  emptySub: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: 20,
    color: SURFACE_DARK.textSecondary,
    marginTop: SPACING.sm,
  },
  suggestionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  suggestionChip: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: SURFACE_DARK.surface1,
  },
  suggestionText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    color: BRAND_COLORS.goldSoftStrong,
    fontWeight: '600',
  },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', marginVertical: SPACING.xs },
  userBubble: {
    maxWidth: '82%',
    backgroundColor: BRAND_COLORS.goldenYellowHover,
    borderRadius: RADII.md,
    borderTopRightRadius: RADII.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  userText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: BRAND_COLORS.charcoalBlack,
    fontWeight: '600',
  },
  zaffyRow: { flexDirection: 'row', marginVertical: SPACING.xs },
  zaffyBubble: {
    maxWidth: '88%',
    backgroundColor: SURFACE_DARK.surface1,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    borderRadius: RADII.md,
    borderTopLeftRadius: RADII.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  zaffyName: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.goldSoftStrong,
    marginBottom: SPACING.xxs,
  },
  zaffyText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: 20,
    color: SURFACE_DARK.textPrimary,
  },
  errorBubble: {
    maxWidth: '88%',
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: BRAND_COLORS.charcoalBlack,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  errorText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: SURFACE_DARK.textSecondary,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    backgroundColor: SURFACE_DARK.surface1,
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    backgroundColor: SURFACE_DARK.surface2,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: SURFACE_DARK.textPrimary,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
});
