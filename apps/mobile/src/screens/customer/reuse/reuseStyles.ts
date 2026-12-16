/**
 * Zaff ReUse styles.
 *
 * Same page, same card, same radius as the product page: this is a corner of the same
 * shop, not a separate app. The one thing it adds is a *row* card — a neighbour's
 * listing has no photograph yet, and a 130 px photo-shaped hole per card would make an
 * empty marketplace look broken instead of early.
 */
import { StyleSheet } from 'react-native';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, SHEET_RADIUS, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WARM.canvas },
  header: { paddingHorizontal: SPACING.screenPadding, paddingTop: SPACING.md },
  title: { ...TYPOGRAPHY.headlineMd, color: WARM.ink },
  subtitle: { ...TYPOGRAPHY.bodyMd, color: WARM.muted, marginTop: SPACING.xs },

  tabs: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
  },
  tab: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  tabActive: { backgroundColor: WARM.cta, borderColor: WARM.cta },
  tabText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  tabTextActive: { color: WARM.surface },

  toast: {
    ...TYPOGRAPHY.bodySm,
    color: WARM.ink,
    backgroundColor: WARM.ctaSoft,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
  },

  list: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 96,
    gap: SPACING.md,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    padding: SPACING.md,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WARM.ctaSoft,
  },
  cardBody: { flex: 1, gap: 2, minWidth: 0 },
  cardTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  cardMeta: { ...TYPOGRAPHY.labelMd, color: WARM.muted },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.sm, marginTop: 2 },
  price: { ...TYPOGRAPHY.titleMd, color: WARM.ink, fontVariant: ['tabular-nums'] },
  priceAlt: { ...TYPOGRAPHY.labelMd, color: WARM.muted },

  empty: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink, textAlign: 'center' },
  emptyBody: { ...TYPOGRAPHY.bodySm, color: WARM.muted, textAlign: 'center' },

  note: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400', marginTop: SPACING.sm },

  postButton: {
    position: 'absolute',
    left: SPACING.screenPadding,
    right: SPACING.screenPadding,
    bottom: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: WARM.cta,
    paddingVertical: SPACING.md,
    borderRadius: RADII.lg,
  },
  postButtonText: { ...TYPOGRAPHY.labelLg, color: WARM.surface },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(49, 49, 15, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: WARM.surface,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    padding: SPACING.lg,
    maxHeight: '90%',
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  sheetTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  label: { ...TYPOGRAPHY.labelMd, color: WARM.muted, marginBottom: 4 },
  input: {
    ...TYPOGRAPHY.bodyMd,
    color: WARM.ink,
    backgroundColor: WARM.canvas,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  inputError: { borderColor: WARM.offer },
  error: { ...TYPOGRAPHY.captionMin, color: WARM.offer, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  chipActive: { backgroundColor: WARM.ctaSoft, borderColor: WARM.cta },
  chipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  chipTextActive: { color: WARM.cta, fontWeight: '700' },
  publish: {
    backgroundColor: WARM.cta,
    paddingVertical: SPACING.md,
    borderRadius: RADII.md,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  publishBusy: { opacity: 0.7 },
  publishText: { ...TYPOGRAPHY.labelMd, color: WARM.surface, fontWeight: '700' },
});
