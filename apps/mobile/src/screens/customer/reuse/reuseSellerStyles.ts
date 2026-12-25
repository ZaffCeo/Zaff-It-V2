/**
 * Styles for the ReUse seller surfaces: the photo strip in the post sheet, the hub's
 * "Your listings" row, and the sheet that lets a seller re-confirm or close a listing.
 *
 * Kept apart from `reuseStyles` so the posting sheet and the browse hub do not grow
 * every time the seller side learns a new control. Only `WARM` roles are used — no
 * literals of its own.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { SHEET_RADIUS, WARM } from '@zaff-it/shared/warm';

const PHOTO_TILE = 76;

export const sellerStyles = StyleSheet.create({
  /* ── the photo strip in the post sheet ─────────────────────────────────── */
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  photoTile: {
    width: PHOTO_TILE,
    height: PHOTO_TILE,
    borderRadius: RADII.md,
    overflow: 'hidden',
    backgroundColor: WARM.sand,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  photoImg: { width: '100%', height: '100%' },
  /* 26dp disc, padded to the 44dp floor with hitSlop 9 in the component. */
  photoRemove: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 26,
    height: 26,
    borderRadius: RADII.full,
    backgroundColor: WARM.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoAdd: {
    width: PHOTO_TILE,
    height: PHOTO_TILE,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: WARM.cta,
    backgroundColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  photoAddText: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.cta,
    fontWeight: '600',
    textAlign: 'center',
  },

  /* ── "Your listings" row on the hub ────────────────────────────────────── */
  mineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 44,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  mineBarText: {
    ...TYPOGRAPHY.labelMd,
    color: WARM.ink,
    flex: 1,
  },

  /* ── the seller's listing sheet ────────────────────────────────────────── */
  safe: { flex: 1, backgroundColor: WARM.canvas },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WARM.sandBorder,
  },
  headTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink, flex: 1 },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: SHEET_RADIUS,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  rowPhoto: {
    width: 56,
    height: 56,
    borderRadius: RADII.md,
    backgroundColor: WARM.sand,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rowPhotoImg: { width: '100%', height: '100%' },
  rowBody: { flex: 1, gap: SPACING.xs },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rowTitle: { ...TYPOGRAPHY.labelMd, color: WARM.ink, flex: 1 },
  pill: {
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  pillLive: { backgroundColor: WARM.mintBg },
  pillPaused: { backgroundColor: WARM.sandTint },
  pillSold: { backgroundColor: WARM.sand },
  pillText: { ...TYPOGRAPHY.captionMin, fontWeight: '700' },
  pillTextLive: { color: WARM.mintInk },
  pillTextPaused: { color: WARM.ink },
  pillTextSold: { color: WARM.muted },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.cta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnBusy: { opacity: 0.6 },
  primaryBtnText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '700' },
  ghostBtn: {
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: { ...TYPOGRAPHY.labelMd, color: WARM.ink, fontWeight: '600' },
  empty: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: { ...TYPOGRAPHY.bodySm, color: WARM.muted, textAlign: 'center' },

  /* ── the handover strip in a conversation ─────────────────────────────── */
  handoverStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md + 4,
    backgroundColor: WARM.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: WARM.sandBorder,
  },
  handoverCol: {
    gap: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md + 4,
    backgroundColor: WARM.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: WARM.sandBorder,
  },
  handoverBody: { flex: 1, gap: 1 },
  handoverAmount: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  handoverNote: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },
  /* The PIN the buyer reads aloud: large, spaced, selectable by nobody. */
  handoverPin: {
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: 10,
    fontWeight: '800',
    color: WARM.ink,
    textAlign: 'center',
  },
  handoverInput: {
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.canvas,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    letterSpacing: 4,
  },
  handoverError: { ...TYPOGRAPHY.captionMin, color: WARM.cta, fontWeight: '600' },
});
