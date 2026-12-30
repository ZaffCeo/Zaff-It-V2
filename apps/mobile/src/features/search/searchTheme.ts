/**
 * The smart search system's palette, metrics and type — one file.
 *
 * ## Warm gold, not lavender
 *
 * The first version of this bar followed the reference literally: a lavender →
 * cyan → rose edge and a deep indigo "All" pill. Sitting under the champagne-gold
 * header it read as a second product's identity — the top of the screen was warm
 * brass and the search under it was cool violet. The founder's instruction was to
 * put the whole UI on the app's theme, so the *structure* of the reference is kept
 * except the rim (see `FIELD_SHADOW_TINT`) and every hue is drawn from the brand:
 * charcoal → espresso for the filled pill, gold for the tick, the glow and the
 * mascot.
 *
 * ## What "glass" means without a blur engine
 *
 * A translucent fill with a hairline highlight reads as glass on cream. (An SVG
 * stroke with a three-stop gradient *is* a shifting rim, which is why the first
 * version had one — it was also a second border around a bordered pill, so it is
 * gone.) A real `backdrop-filter: blur(24px)` is not available in this app's stack (`expo-blur`
 * is not installed, and the dock's BlurView was deliberately removed because it
 * greyed the page behind it). So the glass is built from what it *looks like*
 * rather than what it samples: warm-white at 78% over the page, a 1dp white top
 * edge and a gold-tinted shadow.
 *
 * ## Budget
 *
 * Colour literals, all in this file: the shadow tint, the ink/muted/faint trio,
 * the two stops of the active gradient, its glow, and one badge ink. Everything else is an `rgba()` of those. The structure guard counts
 * them per file, so the visual language cannot quietly fork.
 */

import { WARM } from '@zaff-it/shared/warm';

/** The capsule's fill: frosted warm cream translucent glass floating over the header aurora. */
export const GLASS_FILL = 'rgba(255, 253, 249, 0.84)';
/** The 1dp crisp stone glass edge. */
export const GLASS_EDGE = 'rgba(214, 203, 184, 0.94)';
export const GLASS_WASH_FROM = 'rgba(255, 255, 255, 0.92)';
export const GLASS_WASH_TO = 'rgba(255, 253, 249, 0.72)';

/** Warm subtle ambient shadow under the search capsule. */
export const FIELD_SHADOW_TINT = WARM.shadow;

/** Primary ink: the magnifier, typed query, pill labels. */
export const INK = WARM.ink;
/** Placeholder and secondary text. */
export const INK_MUTED = WARM.muted;
/** Icon buttons at rest (mic, scan) — crisp neutral charcoal. */
export const INK_FAINT = '#292929';

/** Active filter pill: solid Obsidian with crisp white text. */
export const ACTIVE_FROM = WARM.cta;
export const ACTIVE_TO = WARM.cta;
export const ACTIVE_GLOW = WARM.shadow;

/** Inactive filter pill: frosted translucent glass pill with crisp hairline border. */
export const PILL_FILL = 'rgba(255, 255, 255, 0.76)';
export const PILL_EDGE = 'rgba(214, 203, 184, 0.92)';
export const BADGE_INK = WARM.muted;

/* ─────────────────────────────── metrics ─────────────────────────────── */

/** The capsule's height. 56dp: the app's existing search height, kept so the feed does not jump. */
export const FIELD_HEIGHT = 56;
/** A true capsule end. */
export const FIELD_RADIUS = FIELD_HEIGHT / 2;
/** Side padding inside the capsule, before the first icon. */
/*
 * 16 → 14 with `ROW_GAP` at 6: the reference's 8dp gaps are between the *pills*,
 * where there is room. Inside the capsule the four controls plus the mascot have to
 * share 358dp with a 26-character placeholder, and at 8dp gaps the placeholder
 * truncated to "Search anything, any…" on a 390dp phone — measured, not guessed.
 */
export const FIELD_PAD_X = 14;

/** Between the capsule's controls. Tighter than the pill row, which is 8dp. */
export const ROW_GAP = 6;

/** Thumb-sized hit areas. 32dp visible, 44dp with hitSlop. */
/* 30dp: the mic and the scanner are 19–20dp glyphs, so a 30dp well still leaves a
 * 44dp touch target once `ACTION_HIT_SLOP` is added — and it buys four of the
 * pixels the placeholder needed. */
export const ACTION_SIZE = 30;
/**
 * 9dp, not 8: 30 + 8 + 8 was 46dp of tap area on the mic and the scanner, but the
 * mascot's well is 26dp, so 26 + 16 = 42 — two points under the 44dp minimum on the
 * one control that opens a conversation. One constant for all four wells has to clear
 * the smallest of them.
 */
export const ACTION_HIT_SLOP = 9;

/**
 * The assistant's mark at the end of the capsule.
 *
 * There used to be a 36dp white disc behind it. The circle made the mascot read as
 * a *button inside a button* — every other control in the capsule is a bare glyph,
 * so the one with a filled background looked like it belonged to another design.
 * It is now a 26dp glyph on the glass, the same weight as the mic and the scanner,
 * and its hit area is still 44dp through `ACTION_HIT_SLOP`.
 */
export const ZAFFY_SIZE = 26;

/** The pill row. */
export const PILL_HEIGHT = 38;
export const PILL_RADIUS = PILL_HEIGHT / 2;
/**
 * 6dp, not 8.
 *
 * Measured at 390dp: with 8dp gaps and 13dp of side padding the fourth pill began at
 * x=394 — 4dp past the right edge, i.e. completely invisible, so "Services" could not
 * be discovered without a swipe. Tightening the gap and the padding is what buys the
 * 53dp sliver that tells the customer the row continues.
 */
export const PILL_GAP = 6;
/** Side padding inside a pill: 13 → 10, for the same measurement. */
export const PILL_PAD_X = 10;
/**
 * 8dp on a 320dp phone, where the row has 256dp to hold three labels.
 *
 * Measured at 320: All 48–97, Products 103–231, Shops 237–337 — the third pill ran
 * 17dp past the padded edge, so "Shops 3" was cut mid-badge and its tap target was
 * half off-screen. Dropping 2dp a side buys 6dp of the 17; the rest comes from the
 * count badge (see `SmartFilterPills`), which is the only part of a pill that is
 * decoration rather than the control's name.
 */
export const PILL_PAD_X_COMPACT = 8;
/** Below this width the pill row switches to the compact density. */
export const PILL_COMPACT_BELOW = 360;
/** Space between the capsule and the pill row — the brief's 8–12dp. */
export const FIELD_TO_PILLS = 12;

export const SEARCH_TYPE = {
  /** The query itself. */
  input: { fontSize: 13.5, fontWeight: '500' as const, letterSpacing: 0 },
  /** A pill's label. */
  pill: { fontSize: 12.5, fontWeight: '700' as const, letterSpacing: 0.1 },
  /** A pill's count. */
  count: { fontSize: 11, fontWeight: '800' as const, letterSpacing: 0 },
  /** Suggestion rows. */
  rowTitle: { fontSize: 13.5, fontWeight: '700' as const },
  rowSubtitle: { fontSize: 11, fontWeight: '500' as const },
  sectionLabel: { fontSize: 11, fontWeight: '800' as const, letterSpacing: 0.6 },
} as const;
