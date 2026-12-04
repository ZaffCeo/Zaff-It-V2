import { BRAND_COLORS, SEMANTIC, SURFACE_CREAM } from '@zaff-it/shared/tokens';

/**
 * The sign-in screen's derived palette, shared by the screen and its StyleSheet.
 *
 * Every value is DERIVED from the shared tokens; none is a hand-picked hex.
 * These were module constants in LoginOtpScreen.tsx and moved here when the
 * StyleSheet was extracted, so the two files cannot drift apart.
 */
// ── design palette ─────────────────────────────────────────────────────────
// Cream + brand. Every value below is DERIVED from `palette.ts`; none is a
// hand-picked hex. Re-brand the app and this screen follows automatically —
// including the cream paper, the hairline rules and the deep gold accents.
// `SEMANTIC.success` is used for the secure/verified line because that is a
// state, and states must not move when the brand does.
export const CREAM = SURFACE_CREAM.background;
export const CREAM_SHEET = SURFACE_CREAM.cream;
export const INK = SURFACE_CREAM.textPrimary;
export const INK_SOFT = SURFACE_CREAM.textSecondary;
export const GOLD = BRAND_COLORS.goldenYellow;
export const GOLD_DEEP = BRAND_COLORS.goldInkDeep;
export const GOLD_LINE = SURFACE_CREAM.creamBorder;
export const CARD = SURFACE_CREAM.surface1;
export const TRUST_BG = SURFACE_CREAM.creamDeep;
export const GREEN = SEMANTIC.success;
