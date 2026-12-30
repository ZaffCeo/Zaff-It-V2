/**
 * Styles for the cart / checkout screen.
 *
 * Extracted verbatim from a 1,572-line file. Nothing here reads state, so the
 * only way this can change behaviour is a token change — which is the point of
 * separating it.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';

import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_FAMILY,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  /*
   * A row: the title takes what it needs, the close button sits at the end.
   *
   * It had no `flexDirection`, so the two children stacked — the 28pt title sat on
   * top of a 44pt button and the header read as a title with a cross under it. The
   * bug was invisible in source review and obvious in a screenshot.
   */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  headerTextCol: {
    flex: 1,
  },
  headerCountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 32,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
  },
  headerCountText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  headerTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '700',
  },
  /*
   * One promise for the whole basket. Sits where the shop name used to: the
   * thing a customer wants to read at the top of a basket is when it arrives.
   */
  /* The art carries its own pill, so the wrapper contributes nothing but the gap below. */
  promiseArt: {
    width: '100%',
    height: 68,
    marginBottom: 12,
  },
  promiseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: BRAND_COLORS.pureWhite,
    borderWidth: 1,
    borderRadius: RADII.lg,
    borderColor: brandAlpha(0.28),
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  promiseIconWrap: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    backgroundColor: BRAND_FAMILY.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitPayNote: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  promiseText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
    color: BRAND_FAMILY.brandInk,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  scrollContent: {
    padding: SPACING.screenPadding,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  /* The refused-charge notice (139). Not an error: nothing failed and nothing
     was charged — the server declined a price the customer had not seen. It sits
     where the error banner sits, in the brand's warning tone, because the next
     action is the customer's. */
  priceChangeCard: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: SURFACE_CREAM.cream,
    gap: SPACING.xs,
  },
  priceChangeTitle: {
    fontFamily: TYPOGRAPHY.titleMd.fontFamily,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    lineHeight: TYPOGRAPHY.titleMd.lineHeight,
    fontWeight: TYPOGRAPHY.titleMd.fontWeight,
    color: SURFACE_CREAM.textPrimary,
  },
  priceChangeAmount: {
    fontFamily: TYPOGRAPHY.headlineMd.fontFamily,
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    lineHeight: TYPOGRAPHY.headlineMd.lineHeight,
    fontWeight: TYPOGRAPHY.headlineMd.fontWeight,
    color: SURFACE_CREAM.textPrimary,
  },
  priceChangeBody: {
    fontFamily: TYPOGRAPHY.bodySm.fontFamily,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    color: SURFACE_CREAM.textSecondary,
  },
  addressCard: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  addressIconCircle: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addressTextWrap: {
    flex: 1,
  },
  addressLabelTitle: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  addressSubText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    marginTop: 2,
  },
  storeIssueBrowseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  storeIssueActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storeIssueBrowseText: {
    color: BRAND_COLORS.charcoalBlack,
    fontWeight: '800',
    fontSize: 12,
  },
  changeLinkText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
    color: BRAND_COLORS.electricGreen,
  },
  sectionCard: {
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    gap: SPACING.md,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  promoRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  promoInput: {
    flex: 1,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  promoBtn: {
    minWidth: 88,
    minHeight: TOUCH_TARGETS.recommendedSize,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoBtnText: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  promoFeedback: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
  },
  /** 209: the launch-coupon line under the promo input — a bordered tap target. */
  promoLaunch: {
    marginTop: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  promoLaunchText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '600',
    textAlign: 'center',
  },
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  itemText: {
    flex: 1,
  },
  itemName: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  itemMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.electricGreen,
    borderRadius: RADII.sm,
    minHeight: TOUCH_TARGETS.minSize,
  },
  stepperBtn: {
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.labelMd.fontSize,
    fontWeight: '800',
    minWidth: 18,
    textAlign: 'center',
  },
  lineTotal: {
    minWidth: 56,
    textAlign: 'right',
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  billHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.electricGreenSurface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  verifiedText: {
    color: BRAND_COLORS.electricGreen,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
  billLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  billLabel: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  billValue: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '600',
  },
  totalDivider: {
    height: 1,
  },
  contentWrap: {
    flex: 1,
  },
  itemThumb: {
    width: 56,
    height: 56,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  itemThumbFallback: {
    width: 56,
    height: 56,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemThumbEmoji: {
    fontSize: 30,
  },
  /*
   * The footer bar now holds one thing: the Infinity-Z drag.
   *
   * It used to be a row — the payable total on the left, a 220 dp CTA on the right
   * — because the total lived down here. The total moved into the bill card, and
   * the founder's slider is a full-width capsule by design: squeezed into a 220 dp
   * column its 88 % snap happens 190 dp from the start, which reads as a flicker
   * rather than a gesture. So the bar is a column and the slider spans it.
   */
  blockedReason: {
    ...TYPOGRAPHY.captionMin,
    textAlign: 'center',
    marginBottom: SPACING.xs,
  },
  bottomBar: {
    borderTopWidth: 1,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
  },
  bottomTotalWrap: {
    flexShrink: 1,
  },
  bottomTotalLabel: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
  },
  bottomTotalValue: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
    letterSpacing: TYPOGRAPHY.headlineMd.letterSpacing,
  },
  /* The pay CTA: a full-width dark pill with a gold edge, matching the dock's
   * charcoal + gold language so the two never look like different products. */
  payButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 20,
    borderRadius: RADII.full,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  payButtonDim: { opacity: 0.55 },
  payButtonPressed: { opacity: 0.85 },
  payButtonText: {
    flex: 1,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: SURFACE_CREAM.surface1,
    fontVariant: ['tabular-nums'],
  },
  bottomCtaWrap: {
    alignSelf: 'stretch',
  },
  grandLabel: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '700',
  },
  grandValue: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
  },
  paymentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    gap: SPACING.md,
  },
  paymentTextWrap: {
    flex: 1,
  },
  paymentOptionDisabled: {
    opacity: 0.55,
  },
  appealBackdrop: {
    flex: 1,
    backgroundColor: SURFACE_CREAM.overlayScrim,
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  appealCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    padding: SPACING.lg,
    gap: SPACING.sm,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  appealTitle: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '800',
  },
  appealBody: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: 20,
  },
  appealInput: {
    borderRadius: RADII.md,
    minHeight: 96,
    padding: SPACING.md,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textAlignVertical: 'top',
  },
  appealFeedback: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: 20,
  },
  appealSubmit: {
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    justifyContent: 'center',
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
  },
  appealSubmitBusy: {
    opacity: 0.6,
  },
  appealSubmitText: {
    color: SURFACE_CREAM.onPrimary,
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '800',
  },
  appealCancel: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  appealCancelText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textDecorationLine: 'underline',
  },
  codAppealRow: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    justifyContent: 'center',
    paddingTop: SPACING.sm,
  },
  codAppealText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    textDecorationLine: 'underline',
  },
  paymentTitle: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  upiBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: brandAlpha(0.12),
    borderColor: brandAlpha(0.4),
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  upiBadgeText: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  paymentSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
  forgotSub: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    marginTop: 2,
  },
  forgotScroll: {
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    paddingRight: SPACING.sm,
  },
  forgotCard: {
    width: 116,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 2,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  forgotThumb: {
    width: '100%',
    height: 52,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  forgotThumbEmoji: {
    fontSize: 30,
    textAlign: 'center',
    height: 52,
  },
  forgotName: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '600',
    minHeight: 32,
  },
  forgotMeta: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
  },
  forgotBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  forgotPrice: {
    fontSize: TYPOGRAPHY.labelLg.fontSize,
    fontWeight: '700',
  },
  forgotAddBtn: {
    width: 30,
    height: 30,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  safeGuaranteeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: SPACING.xs,
  },
  safeGuaranteeText: {
    fontSize: 12,
    fontWeight: '600',
    color: WARM.muted,
  },
});
