/**
 * The approved palette for the docked chrome: the bottom navigation dock, the
 * raised ZAFF button, its tabs, and the sticky basket pill.
 *
 * Two families live here, split by what they are:
 *
 *   - **materials (brand-derived).** The gold rim, the 3D gold and the ink on
 *     gold now come from the live brand. They have to: when the palette moved
 *     from marble gold `#FFC703` to kesari saffron `#B45309`, a literal gold
 *     dock next to a saffron CTA read as two apps. Metal is brand.
 *   - **grounds (fixed).** The pearl whites, the espresso shell and the greys
 *     are *surfaces*, not brand — they must stay the same material under any
 *     palette, or a re-theme would repaint the chrome's neutrality too.
 *
 * This also fixed a real readability bug: `INK_ON_GOLD` was espresso, which on
 * the saffron brand is 3.68:1 — fine for a "+" glyph, too low for the stepper's
 * digits. It now uses the engine's computed `onBrand` (white, 5.02:1).
 *
 * The original intent — one module, one place to argue about a hex — is
 * unchanged. They were approved as a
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

import { BRAND_FAMILY } from '@zaff-it/shared/tokens';

/** The live brand family. Metal is brand; see the note above. */
const BRAND = BRAND_FAMILY;

/* ── the metals (brand-derived) ─────────────────────────────────────────── */

/**
 * The metallic rim, left → right.
 *
 * Duller at the ends, brightest just past centre: a flat stroke reads as a
 * painted outline at 1.5dp, a three-stop one reads as metal catching light.
 * Sheen → mid → deep keeps that relationship for whatever the brand is.
 */
export const GOLD_RIM_STOPS = [BRAND.brandSheen, BRAND.brandMid, BRAND.brandDeep] as const;

/**
 * The 3D gold of every actionable gold surface (the ZAFF disc, the pill's CTA,
 * the product card's add button): highlight, body, turn-away.
 */
export const GOLD_3D = [BRAND.brandSheen, BRAND.brand, BRAND.brandDeep] as const;

/** The brand's own deep tone as a shadow — a same-hue shadow, never black. */
export const GOLD_SHADOW = BRAND.brandDeep;

/* ── the surfaces ───────────────────────────────────────────────────────── */

/**
 * Pearlescent warm-white dock ground, top → bottom.
 *
 * These were both `#FFFFFF`, which made the dock's gradient a no-op: a flat
 * white slab with a sand hairline, i.e. the "white layer" the founder rejected.
 * The fall is 3% warm at the bottom — enough that the bar has a light source and
 * its lower edge separates from a white card behind it, and small enough that it
 * never reads as a tinted panel.
 */
export const PEARL_TOP = '#FFFDF8';
export const PEARL_BOTTOM = '#FAF3E6';

/**
 * The pearl ring around a raised object (the disc's border, a thumbnail's
 * border). Deliberately the same value as `PEARL_TOP` but named separately:
 * one is a fill, the other is a hairline that must stay bright over the espresso
 * pill as well as over the pearl dock.
 */
export const PEARL_RING = '#FFFDF8';

/* ── the inks ───────────────────────────────────────────────────────────── */

/**
 * Ink on any brand surface: the engine's computed best foreground.
 *
 * Was espresso. Espresso on kesari saffron is 3.68:1 — legal for an icon, not
 * for the 12px quantity digits that sit in the same pill.
 */
export const INK_ON_GOLD = BRAND.onBrand;

/** Ink on any dark surface. */
export const INK_ON_DARK = '#FFFFFF';

/** Inactive tab ink: warm grey that still clears 4.5:1 on the pearl ground. */
export const INK_MUTED = '#6B665E';

/** The selection dot under an active tab label. */
export const TAB_DOT = BRAND.brandDeep;

/** Basket badge shell. Red is the shopping convention; the spec allows red/dark. */
export const BADGE_RED = '#DC2626';

/**
 * Warm-sand hairline around the floating dock.
 *
 * The warm palette drops the metallic rim on the *bar* (the gold survives on the
 * raised ZAFF ring, where the brief wants it). A 35% sand line is what separates
 * a white pill from an alabaster page without drawing a border you can see.
 */
export const SAND_HAIRLINE = 'rgba(199, 179, 162, 0.35)';

/**
 * The disc's specular band, per material.
 *
 * Gold needs a 0.6 highlight to read as moulded metal; the ink button falls
 * apart at that strength (a 0.6 white band lifts `#31310F` to mid green-grey and
 * the dark button stops being dark). Two stops, two materials, one place.
 */
export const DISC_SPECULAR_GOLD = ['rgba(255,255,255,0.6)', 'rgba(255,255,255,0)'] as const;
export const DISC_SPECULAR_INK = ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0)'] as const;

/** Free-delivery confirmation. The app's success green, on espresso. */
export const FREE_GREEN = '#10B981';
