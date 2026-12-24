import { StyleSheet } from 'react-native';
import {
  BRAND_COLORS,
  NUMERIC,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    backgroundColor: SURFACE_CREAM.heroTop,
  },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
  },
  vegPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 2,
    borderRadius: RADII.full,
    backgroundColor: WARM.mintBg,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  vegPillText: {
    color: WARM.mintInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },

  controlsWrap: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
    backgroundColor: WARM.canvas,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, paddingVertical: 0 },

  filterRow: { gap: 8, alignItems: 'center', paddingRight: SPACING.md },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  filterPillIdle: {
    backgroundColor: WARM.surface,
    borderColor: WARM.sandBorder,
  },
  filterPillActive: {
    backgroundColor: WARM.cta,
    borderColor: WARM.cta,
  },
  filterPillText: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '700',
  },

  activeChipRow: { gap: 8, alignItems: 'center', paddingRight: SPACING.md },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.heroTop,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  activeChipText: {
    color: WARM.ink,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    fontVariant: NUMERIC.fontVariant,
  },

  indexRow: { gap: 6, alignItems: 'center', paddingRight: SPACING.md },
  indexChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  indexChipIdle: {
    backgroundColor: WARM.surface,
    borderColor: WARM.sandBorder,
  },
  indexChipActive: {
    backgroundColor: WARM.cta,
    borderColor: WARM.cta,
  },
  indexChipText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },

  gridScroll: { paddingTop: 10 },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: CARD_RADIUS,
    backgroundColor: SURFACE_CREAM.heroTop,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  offlineText: { fontSize: 12, lineHeight: 16, fontWeight: '600', flex: 1 },

  bannerWrap: {
    marginHorizontal: SPACING.screenPadding,
    marginBottom: 8,
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  bannerImage: { width: '100%', maxHeight: 200 },

  gridWrap: { paddingHorizontal: 10 },
  gridRow: { flexDirection: 'row', alignItems: 'stretch' },
  gridSpacer: { flex: 1, margin: 6 },

  stateWrap: { padding: SPACING.screenPadding },
  streetEnd: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.screenPadding,
  },
  streetEndRule: {
    width: 44,
    height: 3,
    borderRadius: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  streetEndText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    textAlign: 'center',
  },
});
