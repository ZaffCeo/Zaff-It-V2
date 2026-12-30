/**
 * Styles for the admin reject dialog.
 *
 * Extracted from `screens/admin/adminApprovalsStyles.ts` when the dialog moved to
 * `features/`. A feature may not import a screen's file (structure rule and
 * depcruise agree), so the stylesheet travels with the component. `rejectBtn` and
 * `rejectText` stayed behind — the screen still uses them on its own rows.
 */
import { StyleSheet } from 'react-native';
import { RADII, SEMANTIC_RAMPS, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  keyboardWrap: { flex: 1 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(10,11,12,0.55)', justifyContent: 'flex-end' },
  modalCard: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: 8,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  closeBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  modalSub: { fontSize: 12 },
  /* The scrim is a dim, not a colour — it is the one literal this file keeps. */
  noteInput: {
    borderWidth: 1.2,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 84,
    textAlignVertical: 'top',
    marginTop: 4,
  },
  rejectErr: { color: SEMANTIC_RAMPS.danger.textOnLight, fontSize: 12, fontWeight: '700' },
  rejectConfirm: {
    backgroundColor: SEMANTIC_RAMPS.danger.base,
    borderRadius: RADII.full,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  rejectConfirmText: { color: SEMANTIC_RAMPS.danger.onBase, fontWeight: '900', fontSize: 13.5 },
  /* Cancel button. The screen keeps its own rejectBtn for inline row actions; this
     copy exists so the dialog does not reach back into a screen's stylesheet. */
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.4,
    borderRadius: RADII.full,
    paddingVertical: 11,
  },
  rejectText: { fontWeight: '800', fontSize: 13 },

  /* Cancel + Confirm side by side; Cancel first so the destructive action is
     never the reflex tap. */
  dialogActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
});
