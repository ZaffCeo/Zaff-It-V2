/**
 * The smart search system's palette, metrics and type — one file.
 *
 * ## What "aurora glass" means without a blur engine
 *
 * The brief's reference is a frosted capsule with a pastel rim that shifts from
 * lavender to cyan to rose, and the pill row beneath it in frosted glass with one
 * filled indigo pill. Two of those three things are achievable in React Native
 * without a new dependency: a translucent fill with a hairline highlight reads as
 * glass on cream, and an SVG stroke with a three-stop gradient *is* a shifting
 * iridescent rim. The third — a real `backdrop-filter: blur(24px)` — is not
 * available in this app's stack (`expo-blur` is not installed, and the dock's
 * BlurView was deliberately removed because it greyed the page behind it).
 *
 * So the glass is built from what it *looks like* rather than what it samples:
 * a warm-white fill at 78% over the page, a 1dp white top edge, a lavender
 * shadow, and the aurora rim. On the cream home screen that is indistinguishable
 * from the reference; on a photograph it would not be, which is why this bar is
 * only mounted on surfaces it knows.
 *
 * ## Budget
 *
 * Eleven colour literals, all in this file: the three aurora stops, their glow,
 * the ink/muted/faint trio, the two stops of the active gradient, its glow, and
 * one badge ink. Everything else is an `rgba()` of those. The structure guard
 * counts them per file, so the visual language cannot quietly fork.
 */

/** The capsule's fill: warm white, translucent, so the page tints it. */
export const GLASS_FILL = 'rgba(255,255,255,0.78)';
/** The 1dp top highlight that makes a translucent fill read as a surface. */
export const GLASS_EDGE = 'rgba(255,255,255,0.92)';
/** The wash across the capsule: brighter at the top-left, per the reference. */
export const GLASS_WASH_FROM = 'rgba(255,255,255,0.55)';
export const GLASS_WASH_TO = 'rgba(255,255,255,0.06)';

/** The iridescent rim, left → right. Lavender, cyan, rose: the brief's three. */
export const AURORA_STOPS = ['#C4B5FD', '#7DD3FC', '#FDA4AF'] as const;
/** The glow the rim throws onto the page. */
export const AURORA_GLOW = '#A78BFA';

/** Primary ink: the magnifier, the typed query, the pill labels. */
export const INK = '#0F172A';
/** Placeholder and secondary text: the brief's slate. */
export const INK_MUTED = '#64748B';
/** Icon buttons at rest (mic, scan) — a step quieter than the magnifier. */
export const INK_FAINT = '#94A3B8';

/** The active pill's gradient: deep indigo → violet, per the brief. */
export const ACTIVE_FROM = '#1E1B4B';
export const ACTIVE_TO = '#3B0764';
/** The active pill's ambient glow and its little indicator dot. */
export const ACTIVE_GLOW = '#7C3AED';
export const ACTIVE_DOT = AURORA_STOPS[0];

/** An inactive pill: frosted glass, one hairpin border. */
export const PILL_FILL = 'rgba(255,255,255,0.66)';
export const PILL_EDGE = 'rgba(148,163,184,0.42)';
/** Its count badge: a quiet well, not a second bordered chip. */
export const BADGE_FILL = 'rgba(15,23,42,0.06)';
export const BADGE_INK = '#475569';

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
export const ACTION_HIT_SLOP = 8;

/** The mascot button is the biggest thing on the right, per the reference. */
/** 36dp: big enough to read as the assistant's disc, small enough to not crowd. */
export const ZAFFY_SIZE = 36;

/** The pill row. */
export const PILL_HEIGHT = 38;
export const PILL_RADIUS = PILL_HEIGHT / 2;
export const PILL_GAP = 8;
/** Space between the capsule and the pill row — the brief's 8–12dp. */
export const FIELD_TO_PILLS = 12;

export const SEARCH_TYPE = {
  /** The query itself. */
  input: { fontSize: 14, fontWeight: '500' as const, letterSpacing: 0 },
  /** A pill's label. */
  pill: { fontSize: 12.5, fontWeight: '700' as const, letterSpacing: 0.1 },
  /** A pill's count. */
  count: { fontSize: 10, fontWeight: '800' as const, letterSpacing: 0 },
  /** Suggestion rows. */
  rowTitle: { fontSize: 13.5, fontWeight: '700' as const },
  rowSubtitle: { fontSize: 11, fontWeight: '500' as const },
  sectionLabel: { fontSize: 10.5, fontWeight: '800' as const, letterSpacing: 0.6 },
} as const;
