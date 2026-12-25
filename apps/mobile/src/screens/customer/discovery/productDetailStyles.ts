/**
 * What is left of the product page's own stylesheet: the page, the full-screen
 * photo and the one banner.
 *
 * Everything else moved to `features/catalog/pdp/pdpStyles.ts` with the
 * components it belongs to. Two stylesheets both claiming to own "the card" is
 * how the same 18 px radius ends up as 18 here and 16 there.
 */
import { StyleSheet } from 'react-native';
import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WARM.canvas },

  /* ── full-screen photo ──────────────────────────────────────────────── */
  photoBackdrop: {
    flex: 1,
    backgroundColor: SURFACE_DARK.canvasLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFull: { width: '100%', height: '72%' },
  photoCaption: {
    position: 'absolute',
    left: SPACING.xl,
    right: SPACING.xl,
    bottom: SPACING.xxl,
    gap: SPACING.xs,
  },
  photoCaptionTitle: { ...TYPOGRAPHY.headlineMd, color: BRAND_COLORS.pureWhite },
  photoCaptionSub: { ...TYPOGRAPHY.bodySm, color: SURFACE_DARK.textSecondary },
  photoClose: {
    position: 'absolute',
    top: SPACING.xxl + SPACING.lg,
    right: SPACING.lg,
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_DARK.borderStrong,
  },

  /* ── "it's back" banner ─────────────────────────────────────────────── */
  backInStock: {
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.md,
    backgroundColor: WARM.ctaSoft,
    borderRadius: CARD_RADIUS,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  backInStockText: { ...TYPOGRAPHY.bodySm, color: WARM.cta, fontWeight: '600', flex: 1 },
});

/** The one row that is not a card: "N neighbours bought this". */
export const stylesSocial = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    marginTop: SPACING.md,
  },
  text: { ...TYPOGRAPHY.bodySm, color: WARM.muted },
});

export const offerSheetStyles = StyleSheet.create({
  list: { gap: 10, paddingBottom: 12 },
  title: { ...TYPOGRAPHY.headlineMd, color: WARM.ink, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  rowActive: {
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: WARM.canvas,
  },
  info: { flex: 1, gap: 2, paddingRight: 10 },
  store: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  stock: { ...TYPOGRAPHY.captionMin, color: WARM.muted },
  price: { ...TYPOGRAPHY.headlineMd, color: WARM.ink, fontVariant: ['tabular-nums'] },
});
