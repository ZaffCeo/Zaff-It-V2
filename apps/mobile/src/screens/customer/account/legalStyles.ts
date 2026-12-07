/**
 * Reader styling for the Legal & Safety sheet.
 *
 * Extracted from the shared `styles.ts` on purpose: that stylesheet is imported
 * by the 951-line account screen and the structure gate counts its budget, while
 * these constants are only ever read by `LegalModal.tsx`. Keeping them local
 * means a future tweak to legal typography cannot push the account screen over
 * its cap.
 *
 * The geometry follows the sheet metaphor rather than the card metaphor used
 * elsewhere in Account: full-height, edge-to-edge, a fixed header that stays
 * while the body scrolls, and a fixed footer holding the only button. A legal
 * document is something you are *inside*, and the layout should say so.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export const legalStyles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1 },
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  updated: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promiseBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  promiseText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  section: { marginBottom: SPACING.lg },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 6,
  },
  num: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontSize: 11, fontWeight: '900' },
  sectionTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  sectionBody: {
    fontSize: 13,
    lineHeight: 20,
    paddingLeft: 31, // aligns under the heading, past the number chip
  },
  footnote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    paddingTop: SPACING.md,
    marginTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footnoteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
