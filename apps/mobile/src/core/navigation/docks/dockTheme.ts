/**
 * The approved palette for the docked chrome: the bottom navigation dock, the
 * raised ZAFF button, its tabs, and the sticky basket pill.
 *
 * These are *specification* colours, not theme colours. They were approved as a
 * set ("Design 3: Metallic Gold-Trimmed Pearlescent Dock" and "1A Ultra-Slim
 * Crescent Saddle Sticky Cart Pill") and their whole point is that they do not
 * drift with the app's theme: the gold rim, the pearl ground and the espresso
 * shell have to stay the same material on the cream screens, over the dark home
 * hero, and in the pill that sits between them.
 *
 * They live in one module for two reasons:
 *
 *   1. **One place to argue about a hex.** `check-structure` caps hardcoded
 *      colour literals per file; before this module the same three golds were
 *      typed into four components and each one needed its own budget line. Now
 *      the literals are counted once, here, and every consumer imports a name.
 *   2. **The materials are shared.** The rim gradient on the dock and on the
 *      pill is the *same* gradient — if they diverged by a few degrees the two
 *      pieces of chrome would stop reading as one family, and nobody would be
 *      able to say why.
 *
 * Anything here that has a design-token equivalent is a last resort: the cream
 * ground is `SURFACE_CREAM.cream` at the call site, not a literal. What is here
 * is what the spec states as a value.
 */

/* ── the metals ─────────────────────────────────────────────────────────── */

/**
 * The metallic gold rim, left → right.
 *
 * Duller at the ends, brightest just past centre: a flat gold stroke reads as a
 * painted outline at 1.5dp, a three-stop one reads as metal catching light.
 */
export const GOLD_RIM_STOPS = ['#E8C56B', '#FFD84D', '#D9A73A'] as const;

/** Where each rim stop sits along the axis. */
export const GOLD_RIM_LOCATIONS = [0, 0.52, 1] as const;

/**
 * The 3D gold of every actionable gold surface (the ZAFF disc, the pill's CTA,
 * the product card's add button): highlight, body, turn-away.
 */
export const GOLD_3D = ['#FFE047', '#FFC700', '#F59E0B'] as const;

/** The body gold, for surfaces too small for a visible gradient. */
export const GOLD_SOLID = '#FFC700';

/** The amber the gold surfaces cast their shadow in — a same-hue shadow, never black. */
export const GOLD_SHADOW = '#F59E0B';

/* ── the surfaces ───────────────────────────────────────────────────────── */

/** Pearlescent warm-white dock ground, top → bottom. */
export const PEARL_TOP = '#FFFDF8';
export const PEARL_BOTTOM = '#FAF3E6';

/**
 * The pearl ring around a raised object (the disc's border, a thumbnail's
 * border). Deliberately the same value as `PEARL_TOP` but named separately:
 * one is a fill, the other is a hairline that must stay bright over the espresso
 * pill as well as over the pearl dock.
 */
export const PEARL_RING = '#FFFDF8';

/** Deep warm espresso: the pill's shell and every dark surface in the chrome. */
export const ESPRESSO = '#1C1917';

/** The shell's lifted top edge — one step off the espresso, so it reads as solid. */
export const ESPRESSO_TOP = '#241F1B';

/** A count disc on the espresso shell (the "+4" thumbnail overflow). */
export const ESPRESSO_RAISED = '#3A342E';

/* ── the inks ───────────────────────────────────────────────────────────── */

/** Ink on any gold surface. Espresso, never pure black. */
export const INK_ON_GOLD = ESPRESSO;

/** Ink on any dark surface. */
export const INK_ON_DARK = '#FFFFFF';

/** Inactive tab ink: warm grey that still clears 4.5:1 on the pearl ground. */
export const INK_MUTED = '#6B665E';

/** The selection dot under an active tab label. */
export const TAB_DOT = '#F59E0B';

/** Basket badge shell. Red is the shopping convention; the spec allows red/dark. */
export const BADGE_RED = '#DC2626';

/** Free-delivery confirmation. The app's success green, on espresso. */
export const FREE_GREEN = '#10B981';
