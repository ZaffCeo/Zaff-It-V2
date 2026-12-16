/**
 * Styles for the product page, in one file so the components stay layout.
 *
 * Every colour is a token (`WARM` for the warm-minimalist roles, `SURFACE_CREAM`
 * for the ramp) and every radius is a named one (`SHEET_RADIUS` 20 for the hero,
 * `CARD_RADIUS` 18 for cards, `PILL_RADIUS` for anything pill-shaped) — the
 * design-scale ratchet bans a raw 18 px radius, and hand-typed hexes here
 * would be the fourth palette in a repo that has exactly one.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, PILL_RADIUS, SHEET_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  /* ── header ─────────────────────────────────────────────────────────── */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  headerActions: { flexDirection: 'row', gap: SPACING.sm },
  circleButton: {
    width: TOUCH_TARGETS.iconButtonSize,
    height: TOUCH_TARGETS.iconButtonSize,
    borderRadius: PILL_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  wordmark: {
    ...TYPOGRAPHY.headlineMd,
    color: WARM.ink,
    letterSpacing: 1.4,
    flex: 1,
    textAlign: 'center',
  },
  /* The scrolled header: the product's own name and price, left-aligned next to
     the back button. Tighter than the wordmark because it is a sentence, not a
     logo, and it has to fit one line between two circles. */
  /* `minWidth: 0` is what lets the name ellipsise inside a flex row on web; without
     it the row refuses to shrink and the price wraps onto a second line. */
  headerTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  headerTitle: {
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    flexShrink: 1,
  },
  headerPrice: {
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },

  /* ── hero ───────────────────────────────────────────────────────────── */
  heroCard: {
    marginHorizontal: SPACING.screenPadding,
    backgroundColor: WARM.surface,
    borderRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  heroPage: { alignItems: 'center', justifyContent: 'center' },
  heroArt: { width: '100%', height: '100%' },
  heroFallback: { alignItems: 'center', justifyContent: 'center', gap: SPACING.sm },
  dots: {
    position: 'absolute',
    bottom: SPACING.md,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  dot: { width: 7, height: 7, borderRadius: PILL_RADIUS },
  offerPill: {
    position: 'absolute',
    top: SPACING.md,
    left: SPACING.md,
    backgroundColor: WARM.offer,
    borderRadius: PILL_RADIUS,
    paddingHorizontal: SPACING.md,
    minHeight: 32,
    justifyContent: 'center',
  },
  offerText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '800' },
  etaPill: {
    position: 'absolute',
    top: SPACING.md,
    right: SPACING.md,
    backgroundColor: WARM.cta,
    borderRadius: PILL_RADIUS,
    paddingHorizontal: SPACING.md,
    minHeight: 32,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  etaText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '800' },
  stockPill: {
    position: 'absolute',
    bottom: SPACING.xl,
    alignSelf: 'center',
    backgroundColor: WARM.ink,
    opacity: 0.86,
    borderRadius: PILL_RADIUS,
    paddingHorizontal: SPACING.lg,
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stockPillText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '700' },
  stockPillAge: { fontSize: 11, color: WARM.surface, opacity: 0.8 },

  /* ── title + price ──────────────────────────────────────────────────── */
  titleBlock: { paddingHorizontal: SPACING.screenPadding, paddingTop: SPACING.lg },
  title: { ...TYPOGRAPHY.headlineLg, color: WARM.ink },
  subtitle: { ...TYPOGRAPHY.bodyMd, color: WARM.muted, marginTop: SPACING.xs },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  price: {
    ...TYPOGRAPHY.displayLg,
    color: WARM.ink,
    fontVariant: ['tabular-nums'],
  },
  mrp: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.faint,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
  },
  qualityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: WARM.ctaSoft,
    borderRadius: PILL_RADIUS,
    paddingHorizontal: SPACING.sm,
    minHeight: 28,
  },
  dropRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  dropText: {
    fontSize: 12,
    fontWeight: '700',
    color: WARM.leaf,
  },
  qualityText: { ...TYPOGRAPHY.labelMd, color: WARM.cta, fontWeight: '700' },

  /* ── sections ───────────────────────────────────────────────────────── */
  section: { paddingHorizontal: SPACING.screenPadding, marginTop: SPACING.xl },
  sectionTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink, marginBottom: SPACING.md },

  /* ── pack pills ─────────────────────────────────────────────────────── */
  packRow: { gap: SPACING.sm, paddingRight: SPACING.screenPadding },
  packPill: {
    minHeight: TOUCH_TARGETS.chipMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: PILL_RADIUS,
    borderWidth: 1.5,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  packPillActive: {
    borderColor: WARM.leaf,
    backgroundColor: WARM.ctaSoft,
  },
  packPillText: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.ink,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  packPillTextActive: { color: WARM.cta, fontWeight: '800' },
  /* The price half of a pack chip: same size, lighter weight, so the size still
     leads the eye and the money answers it. */
  packPillPrice: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.muted,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  packPillOff: { opacity: 0.45 },

  /* ── trust chips ────────────────────────────────────────────────────── */
  /* Three chips on one line, equal width: they are peers, and a row that wraps
   * 2 + 1 reads as "the third one is different". */
  /* Auto width, not `flex: 1`: equal columns force the longest label to
   * truncate ("Quality Che…") while the shortest has room to spare. The three
   * labels together fit one 390 pt line with the icon and padding included. */
  chipRow: { flexDirection: 'row', gap: SPACING.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xxs + 2,
    minHeight: TOUCH_TARGETS.chipMinHeight,
    paddingHorizontal: SPACING.xs,
    borderRadius: PILL_RADIUS,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  chipText: { ...TYPOGRAPHY.captionMin, color: WARM.ink, flexShrink: 1 },

  /* ── details card ───────────────────────────────────────────────────── */
  card: {
    marginHorizontal: SPACING.screenPadding,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    padding: SPACING.lg,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  cardBody: { ...TYPOGRAPHY.bodyMd, color: WARM.muted, marginTop: SPACING.md },

  /* ── facts card (the design's details table) ────────────────────────── */
  facts: { marginTop: SPACING.sm },
  factRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
  },
  /* The label never shrinks and never wraps: it is two or three words, and a
   * label broken across two lines reads as part of the value next to it. The
   * value takes the rest of the row and is the thing allowed to wrap. */
  factLabel: { ...TYPOGRAPHY.bodyMd, color: WARM.muted, flexShrink: 0 },
  factValue: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.ink,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  /* The green line that closes the table — a promise, not another row. */
  factPromise: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.ctaSoft,
  },
  factPromiseText: { ...TYPOGRAPHY.bodySm, color: WARM.cta, fontWeight: '600', flexShrink: 1 },
  /* Where the facts came from. Small, muted, and last: a receipt line, not a claim. */
  factFootnote: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.muted,
    fontWeight: '400',
    letterSpacing: 0.2,
    textTransform: 'none',
    marginTop: SPACING.md,
    marginHorizontal: SPACING.xs,
  },

  /* ── nutrition card ─────────────────────────────────────────────────── */
  /* Four cells in two columns: a 2×2 grid reads as a summary, a single column of
   * numbers reads as a table — and the table is what the footnote points at. */
  nutriHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  nutriBasis: { ...TYPOGRAPHY.labelMd, color: WARM.muted, flexShrink: 1, textAlign: 'right' },
  nutriGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  nutriCell: {
    width: '48%',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: WARM.canvas,
    gap: 2,
  },
  nutriLabel: { ...TYPOGRAPHY.labelMd, color: WARM.muted },
  nutriValue: {
    ...TYPOGRAPHY.titleMd,
    color: WARM.ink,
    fontVariant: ['tabular-nums'],
  },
  /* A caption, not a heading: the same weight the "from the pack label" line uses,
   * so the two notes read as one voice and neither competes with a value. */
  nutriNote: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.muted,
    fontWeight: '400',
    letterSpacing: 0.2,
    marginTop: SPACING.md,
  },

  /* ── trust strip ────────────────────────────────────────────────────── */
  trustStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.xl,
    paddingVertical: SPACING.md,
  },
  trustItem: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: SPACING.xs },
  trustDivider: { width: 1, height: 28, backgroundColor: WARM.sandBorder },
  trustLabel: { ...TYPOGRAPHY.labelMd, color: WARM.muted, textAlign: 'center' },

  /* ── similar rail ───────────────────────────────────────────────────── */
  rail: { gap: SPACING.md, paddingRight: SPACING.screenPadding },
  railCard: {
    width: 148,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  railArt: {
    width: '100%',
    height: 96,
    borderRadius: RADII.md,
    /* white, not cream: a contained pack shot letterboxes, and a cream gutter
     * either side of it reads as a broken frame. */
    backgroundColor: WARM.surface,
    overflow: 'hidden',
  },
  railName: { ...TYPOGRAPHY.bodySm, color: WARM.ink, fontWeight: '600' },
  railUnit: { ...TYPOGRAPHY.labelMd, color: WARM.muted, fontVariant: ['tabular-nums'] },
  railFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  railPrice: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.ink,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  railAdd: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: 32,
    paddingHorizontal: SPACING.sm,
    borderRadius: PILL_RADIUS,
    borderWidth: 1.5,
    borderColor: WARM.leaf,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railAddText: { ...TYPOGRAPHY.labelMd, color: WARM.cta, fontWeight: '800' },

  /* ── sticky bar ─────────────────────────────────────────────────────── */
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    backgroundColor: WARM.surface,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
  },
  barLeft: { gap: 2 },
  barUnit: { ...TYPOGRAPHY.labelMd, color: WARM.muted, fontVariant: ['tabular-nums'] },
  barPrice: { ...TYPOGRAPHY.headlineMd, color: WARM.ink, fontVariant: ['tabular-nums'] },
  barCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    minWidth: 176,
    paddingHorizontal: SPACING.xl,
    borderRadius: PILL_RADIUS,
    backgroundColor: WARM.cta,
  },
  barCtaText: { ...TYPOGRAPHY.labelLg, color: WARM.surface, fontWeight: '800' },
  barNotify: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    minWidth: 176,
    paddingHorizontal: SPACING.lg,
    borderRadius: PILL_RADIUS,
    borderWidth: 1.5,
    borderColor: WARM.ink,
    backgroundColor: WARM.surface,
  },
  barNotifyText: { ...TYPOGRAPHY.labelLg, color: WARM.ink, fontWeight: '800' },
});
