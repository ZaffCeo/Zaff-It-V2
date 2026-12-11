/**
 * The smart search system's palette, metrics and type — one file.
 *
 * ## Warm gold, not lavender
 *
 * The first version of this bar followed the reference literally: a lavender →
 * cyan → rose rim and a deep indigo "All" pill. Sitting under the champagne-gold
 * header it read as a second product's identity — the top of the screen was warm
 * brass and the search under it was cool violet. The founder's instruction was to
 * put the whole UI on the app's theme, so the *structure* of the reference is kept
 * exactly (glass capsule, three-stop rim, one filled pill, counts in badges) and
 * every hue is now drawn from the brand: champagne → gold → rose-gold for the rim,
 * charcoal → espresso for the filled pill, gold for the tick, the glow and the
 * mascot.
 *
 * ## What "glass" means without a blur engine
 *
 * A translucent fill with a hairline highlight reads as glass on cream, and an SVG
 * stroke with a three-stop gradient *is* a shifting rim. A real
 * `backdrop-filter: blur(24px)` is not available in this app's stack (`expo-blur`
 * is not installed, and the dock's BlurView was deliberately removed because it
 * greyed the page behind it). So the glass is built from what it *looks like*
 * rather than what it samples: warm-white at 78% over the page, a 1dp white top
 * edge, a gold-tinted shadow, and the rim.
 *
 * ## Budget
 *
 * Eleven colour literals, all in this file: the three rim stops, their glow, the
 * ink/muted/faint trio, the two stops of the active gradient, its glow, and one
 * badge ink. Everything else is an `rgba()` of those. The structure guard counts
 * them per file, so the visual language cannot quietly fork.
 */

/** The capsule's fill: warm white, translucent, so the page tints it. */
export const GLASS_FILL = 'rgba(255,255,255,0.78)';
/** The 1dp top highlight that makes a translucent fill read as a surface. */
export const GLASS_EDGE = 'rgba(255,255,255,0.92)';
/** The wash across the capsule: brighter at the top-left, per the reference. */
export const GLASS_WASH_FROM = 'rgba(255,255,255,0.55)';
export const GLASS_WASH_TO = 'rgba(255,255,255,0.06)';

/**
 * The rim, left → right: champagne, gold, rose-gold.
 *
 * These three are the whole "hybrid" idea in one line — the same family as the
 * header's ambient wash (`#FDF8EB`), the brand gold, and the warmer end of the
 * cream ramp. A gradient stop is a position on a ramp, which is why they live here
 * rather than in the token file.
 */
export const RIM_STOPS = ['#F2D9A6', '#E7B84B', '#EFA98B'] as const;
/** The glow the rim throws onto the page — gold, not violet. */
export const RIM_GLOW = '#C9962B';

/** Primary ink: the magnifier, the typed query, the pill labels. */
export const INK = '#17140E';
/** Placeholder and secondary text: warm grey, not blue-grey. */
export const INK_MUTED = '#6B6357';
/** Icon buttons at rest (mic, scan) — a step quieter than the magnifier. */
export const INK_FAINT = '#9A9184';

/**
 * The active pill: charcoal → espresso.
 *
 * The same material as the sticky cart pill and the dock (`#121416`), warmed a
 * little on the right so it does not read as a hole in a champagne page. The gold
 * dot says "this filter is live" without competing with the badge.
 */
export const ACTIVE_FROM = '#121416';
export const ACTIVE_TO = '#3A2A12';
/**
 * The active pill's ambient glow.
 *
 * There used to be a gold indicator dot as well, in the pill's top-right corner. With
 * the count now printed as plain type the dot landed on the number, and a filled pill
 * with white type already answers "which filter is on" — the dot was a third signal
 * for a two-state control.
 */
export const ACTIVE_GLOW = '#C9962B';

/** An inactive pill: frosted glass, one hairpin border in the header's own tint. */
export const PILL_FILL = 'rgba(255,255,255,0.66)';
export const PILL_EDGE = 'rgba(150,132,96,0.34)';
/**
 * A pill's count.
 *
 * It used to sit in a filled well — a small grey capsule inside the pill's capsule,
 * four of them in a row. That is two rounded rectangles of chrome per filter for a
 * two-digit number, and at 390dp each well cost the row the ~14dp that pushed the
 * fourth pill off screen. The count is plain tabular type now, which reads faster and
 * lets all four filters share the width.
 */
export const BADGE_INK = '#5A5245';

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
  count: { fontSize: 10, fontWeight: '800' as const, letterSpacing: 0 },
  /** Suggestion rows. */
  rowTitle: { fontSize: 13.5, fontWeight: '700' as const },
  rowSubtitle: { fontSize: 11, fontWeight: '500' as const },
  sectionLabel: { fontSize: 10.5, fontWeight: '800' as const, letterSpacing: 0.6 },
} as const;
