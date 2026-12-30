/**
 * Layout for MerchantStoreScreen.
 *
 * Extracted from the screen: this file was carrying both the layout and a
 * StyleSheet, so the reader had to skip hundreds of lines of padding to reach
 * the logic. Style objects hold no state, which is why this move is provable by
 * tsc and the export build rather than by testing.
 * See docs/CODE_STRUCTURE.md.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  refreshBtn: {
    width: TOUCH_TARGETS.minSize,
    height: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  noteText: {
    ...TYPOGRAPHY.bodySm,
    flex: 1,
  },
  retryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
  },
  retryText: {
    ...TYPOGRAPHY.bodyMd,
    fontWeight: '600',
  },
  loadingText: {
    ...TYPOGRAPHY.bodySm,
  },
  emptyWrap: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
  },
  emptyText: {
    ...TYPOGRAPHY.bodySm,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  storeCard: {
    gap: SPACING.sm,
  },
  storeTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  storeNameWrap: {
    flex: 1,
    gap: 2,
  },
  storeName: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  storeSub: {
    ...TYPOGRAPHY.bodySm,
  },
  openToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  openToggleLabel: {
    ...TYPOGRAPHY.captionMin,
  },
  factsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  fact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  factText: {
    ...TYPOGRAPHY.captionMin,
    fontVariant: ['tabular-nums'],
  },
  editBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  editBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  editScrim: {
    flex: 1,
    backgroundColor: 'rgba(10,11,12,0.55)',
    justifyContent: 'flex-end',
  },
  editSheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  editTitle: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  editSub: {
    ...TYPOGRAPHY.bodySm,
  },
  editRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  editLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  editInput: {
    minHeight: TOUCH_TARGETS.minSize,
    borderWidth: 1.2,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  editHint: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 4,
  },
  editErr: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '700',
  },
  editActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  editCancelBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  editCancelText: {
    fontSize: 13,
    fontWeight: '700',
  },
  editSaveBtn: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: RADII.full,
  },
  editSaveText: {
    fontSize: 13,
    fontWeight: '900',
  },
  customerSwitchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  customerSwitchTitle: {
    ...TYPOGRAPHY.labelLg,
  },
  customerSwitchSub: {
    ...TYPOGRAPHY.bodySm,
    marginTop: 2,
  },
});
