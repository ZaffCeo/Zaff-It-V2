/**
 * Styles for the account / compliance screen.
 *
 * Extracted verbatim from the screen. Kept in its own module because it is a
 * quarter of the file and changes for reasons the screen logic does not: a
 * token bump, a new palette, a spacing pass. Nothing here reads component
 * state, so the extraction is a pure move.
 */
import { StyleSheet } from 'react-native';

import {
  BRAND_COLORS,
  RADII,
  SPACING,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  headerTitle: {
    ...TYPOGRAPHY.headlineMd,
  },
  phoneSub: {
    ...TYPOGRAPHY.bodySm,
    marginTop: 1,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  successBanner: {
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  successBannerText: {
    ...TYPOGRAPHY.bodyMd,
    fontWeight: '600',
  },
  heroCard: {
    padding: SPACING.lg,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: 72,
    height: 72,
    borderRadius: RADII.full,
  },
  avatarText: {
    ...TYPOGRAPHY.displayLg,
    fontWeight: '900',
  },
  heroTextWrap: {
    flex: 1,
    gap: 3,
  },
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  heroName: {
    ...TYPOGRAPHY.headlineMd,
    flexShrink: 1,
  },
  nameEditBtn: {
    width: 28,
    height: 28,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPhone: {
    ...TYPOGRAPHY.bodySm,
  },
  heroChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: 3,
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  heroChipText: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '800',
  },
  statsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  groupCard: {
    gap: SPACING.xs,
    paddingTop: SPACING.cardPadding,
  },
  groupTitle: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '800',
    marginBottom: SPACING.xs,
  },
  comingSection: {
    gap: SPACING.xs,
  },
  comingScroll: {
    gap: SPACING.md,
    paddingRight: SPACING.screenPadding,
  },
  comingNoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    marginTop: SPACING.xs,
  },
  comingNoteText: {
    ...TYPOGRAPHY.bodySm,
    flex: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  choiceChip: {
    minHeight: TOUCH_TARGETS.minSize - 8,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceChipText: {
    ...TYPOGRAPHY.labelMd,
  },
  roleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  roleChip: {
    minHeight: TOUCH_TARGETS.minSize - 8,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteWrap: {
    marginTop: SPACING.sm,
  },
  modalScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  modalTitle: {
    ...TYPOGRAPHY.headlineMd,
  },
  nameInput: {
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyLg,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    justifyContent: 'flex-end',
  },
  modalCancel: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    ...TYPOGRAPHY.labelMd,
  },
  modalSave: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDelete: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    ...TYPOGRAPHY.labelMd,
  },
  legalBody: {
    maxHeight: 260,
  },
  legalText: {
    ...TYPOGRAPHY.bodyMd,
    marginBottom: SPACING.sm,
    lineHeight: 20,
  },
  personaCard: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: SPACING.xs,
  },
  personaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  personaIconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personaTitleCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  personaTitle: {
    ...TYPOGRAPHY.labelLg,
  },
  personaSub: {
    ...TYPOGRAPHY.captionMin,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  activePillText: {
    ...TYPOGRAPHY.captionMin,
    color: BRAND_COLORS.pureWhite,
  },
  personaDesc: {
    ...TYPOGRAPHY.bodySm,
    lineHeight: 19,
  },
  personaSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginTop: SPACING.xs,
  },
  personaSwitchText: {
    ...TYPOGRAPHY.labelMd,
  },
  bizBanner: {
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  bizTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  bizTitle: {
    ...TYPOGRAPHY.titleMd,
    color: BRAND_COLORS.charcoalBlack,
    flex: 1,
  },
  bizSub: {
    ...TYPOGRAPHY.bodySm,
    color: BRAND_COLORS.charcoalBlack,
    opacity: 0.8,
    lineHeight: 19,
  },
  bizCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs,
    backgroundColor: BRAND_COLORS.charcoalBlack,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    marginTop: SPACING.xs,
  },
  bizCtaText: {
    ...TYPOGRAPHY.labelMd,
    color: BRAND_COLORS.goldenYellow,
  },
  proToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.lg,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
  },
  guestCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
  },
  guestCtaTitle: { fontSize: 15.5, fontWeight: '800' },
  guestCtaSub: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  zaffIdCard: {
    borderWidth: 1.5,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: SPACING.xs,
  },
  zaffIdBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  zaffIdBadgeText: {
    ...TYPOGRAPHY.captionMin,
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 1,
  },
  zaffIdValue: {
    ...TYPOGRAPHY.titleMd,
  },
  zaffIdExplainer: {
    ...TYPOGRAPHY.bodySm,
    lineHeight: 18,
  },
  zaffIdFootRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  zaffIdStatus: {
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  zaffIdStatusText: {
    ...TYPOGRAPHY.captionMin,
  },
  trustStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  trustText: {
    ...TYPOGRAPHY.bodySm,
    flex: 1,
    lineHeight: 18,
  },
  deleteFoot: {
    ...TYPOGRAPHY.bodySm,
    marginTop: SPACING.xs,
    lineHeight: 17,
    textAlign: 'center',
  },
  nameLimitBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
  },
  nameLimitText: {
    ...TYPOGRAPHY.bodySm,
    flex: 1,
    lineHeight: 17,
  },
  nameErrorText: {
    ...TYPOGRAPHY.bodySm,
  },
});
