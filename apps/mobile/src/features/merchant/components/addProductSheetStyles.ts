/**
 * Layout for AddProductSheet.
 *
 * Colours come from tokens only — the sheet sits inside the dark merchant chrome,
 * so it uses the `SURFACE_DARK` family rather than any literal value. See
 * docs/CODE_STRUCTURE.md for why styles live beside the screen they belong to.
 */
import { StyleSheet } from 'react-native';
import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  STATUS_COLORS,
  SURFACE_DARK,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheetScroll: { justifyContent: 'flex-end', flexGrow: 1 },
  sheet: {
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    backgroundColor: SURFACE_DARK.surface1,
    padding: 16,
    paddingBottom: 28,
    gap: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.borderStrong,
    marginBottom: 6,
  },
  title: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    color: SURFACE_DARK.textPrimary,
  },
  hint: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_DARK.textMuted,
    lineHeight: 18,
  },
  label: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
    color: SURFACE_DARK.textSecondary,
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    color: SURFACE_DARK.textPrimary,
    backgroundColor: SURFACE_DARK.surface2,
  },
  row: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    borderRadius: RADII.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: {
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  chipText: { fontSize: TYPOGRAPHY.bodySm.fontSize, color: SURFACE_DARK.textSecondary },
  chipTextActive: { color: BRAND_COLORS.charcoalBlack, fontWeight: '900' },
  errorText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: STATUS_COLORS.errorBright,
    fontWeight: '700',
  },
  savedText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_DARK.onSuccess,
    fontWeight: '800',
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  saveBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
  },
  cancelBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: TYPOGRAPHY.bodySm.fontSize, color: SURFACE_DARK.textSecondary },

  /* Master dish catalogue picker (Ask 6) — same dark family as the sheet. */
  dishList: {
    maxHeight: 264,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface1,
  },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: SURFACE_DARK.border,
  },
  dishRowActive: {
    backgroundColor: SURFACE_DARK.surface2,
    borderLeftWidth: 3,
    borderLeftColor: BRAND_COLORS.goldenYellow,
  },
  dishThumb: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    backgroundColor: SURFACE_DARK.surface2,
  },
  dishTextCol: { flex: 1, gap: 2 },
  dishName: {
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '700',
    color: SURFACE_DARK.textPrimary,
  },
  dishUnit: { fontSize: TYPOGRAPHY.bodySm.fontSize, color: SURFACE_DARK.textSecondary },
  dishGlyphWrap: { alignItems: 'center', justifyContent: 'center' },
  dishGlyph: { fontSize: TYPOGRAPHY.headlineMd.fontSize },
  dishEmpty: {
    padding: 12,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_DARK.textSecondary,
  },
});
