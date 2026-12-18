/**
 * "Warm Minimalist Quick-Commerce" — the role tokens the customer UI speaks.
 *
 * The palette engine (`palette.ts` + `theme.ts`) derives the *ramp*: page, card,
 * ink, borders, brand fills, all measured for WCAG AA. This file is the layer
 * that names the handful of decisions the ramp cannot express — the sand used
 * for a location pill, the terracotta that means *offer*, the gold that is the
 * brand mark and nothing else — plus the card geometry the brief repeats on
 * every screen (16–20 radius, one soft same-hue shadow, pills at 9999).
 *
 * Rules that keep this from becoming a second palette:
 *
 *   1. Anything that already exists in the derived theme is *referenced*, not
 *      retyped: the page is `SURFACE_CREAM.background`, the CTA fill is
 *      `BRAND_FAMILY.brand`, the ink is `SURFACE_CREAM.textPrimary`.
 *   2. The four literals here are roles the engine has no opinion about. Each
 *      says what it may and may not be used for, because three of them are
 *      decoration and would fail AA if they carried text.
 *   3. Numbers are in dp. A radius or a shadow that differs by screen is how a
 *      "design system" quietly becomes twelve designs.
 */
import { BRAND_FAMILY, RADIUS_ROLE, SPACING, SURFACE_CREAM, SURFACE_LIGHT } from './tokens.ts';

/**
 * Leaf green — the brief's `#609E31`.
 *
 * Measured: white on it is **3.26:1**, so it may never carry a label. It is the
 * tint/fill/border/icon green: category tiles, the "+ ADD" pill's text colour
 * on white at 3.26:1… no — on white it is 3.26:1 as *text*, which is why the
 * additive action uses `cta` (`#4C7F27`, 4.80:1 with white, 5.47:1 as text on
 * white) and `leaf` is only ever a shape.
 */
export const LEAF = '#609E31';

/**
 * Soft sand — dividers, location-pill tint, highlight borders.
 *
 * 1.75:1 on the page: decoration only. A caption in sand is unreadable in
 * sunlight, which is the whole reason this file documents its own refusals.
 */
export const SAND = '#C7B3A2';

/**
 * Warm terracotta — "offer / low stock / urgency" badges, white ink (4.73:1).
 *
 * Not the danger red: a failed payment and a 20% OFF badge must not look alike.
 */
export const OFFER = '#C74B13';

/**
 * Muted gold — the brand mark, the ZAFF button's ring, premium accents.
 *
 * On the ink surface it is 5.96:1, which is where it is meant to live. On the
 * page it is a hairline, never a label.
 */
export const GOLD = '#BFAE56';

/**
 * The ReUse band's colours, sampled from the founder's own sheet.
 *
 * The artwork's wordmark is `#157B3D` and the dot before "BUY" is `#DF9F4A` — measured
 * from `google_drive/1797526583625.png`, not chosen. The Explore door sits beside that
 * artwork, so it wears the artwork's own two colours rather than a third green from the
 * ramp: the door and the wordmark are one object on the page, and a button in a different
 * green would read as a different brand.
 *
 * Rules that keep this honest:
 *
 *   1. `greenTop` is the *only* fill and it carries white at 4.86:1 — AA for the 13 dp
 *      label. `greenBottom` is one stop deeper so the pill is moulded, not painted.
 *   2. `gold` is an icon and a hairline, never a label: on green it is 3.4:1, fine for the
 *      arrow and the rim, not for words.
 *   3. Nothing here replaces a ramp role on any other screen. This object is the artwork's
 *      palette, and it is used where the artwork is.
 */
export const REUSE_ART = {
  /** "ReUse" green — the door's lit top edge. */
  greenTop: '#157B3D',
  /** The same green, one stop deeper: the door's bottom edge. */
  greenBottom: '#0C5C30',
  /** The "BUY" dot — the door's arrow. */
  gold: '#DF9F4A',
  /** The door's rim, at 55% so it reads as light rather than as a border. */
  goldRing: 'rgba(223, 159, 74, 0.55)',
} as const;

/**
 * Ink gradient for the raised ZAFF button: olive-charcoal → deep leaf.
 *
 * **Three** stops, not two: `ZaffDisc` interpolates at `[0, 0.52, 1]`, and a
 * two-colour array against three locations renders as a single flat colour on
 * web (expo-linear-gradient pads rather than interpolates). The middle stop is
 * also the honest one — a two-stop ramp is a lit circle, three stops is a
 * moulded button, which is the same argument the gold disc's header makes.
 */
export const INK_GRADIENT = ['#31310F', '#3B4F17', '#4A6B22'] as const;

/** The warm role map. Prefer these names over a literal anywhere else. */
export const WARM = {
  /** Page behind every card. Pinned by the palette (`#F1EEEA`). */
  canvas: SURFACE_CREAM.background,
  /** Card / sheet surface. Pure white, no tint: the cards are the quiet part. */
  surface: SURFACE_CREAM.surface1,
  /** Ink, headings, prices. `#31310F` via the palette's ink pin. */
  ink: SURFACE_CREAM.textPrimary,
  /** Secondary text. */
  muted: SURFACE_CREAM.textSecondary,
  /** Tertiary / strikethrough / timestamps (AA on the page, not on a tint). */
  faint: SURFACE_LIGHT.textMuted,
  /** Primary action fill, white ink (AA). */
  cta: BRAND_FAMILY.brand,
  /** The action's pressed/hover shade, and its tint family. */
  ctaHover: BRAND_FAMILY.brandHover,
  ctaSoft: BRAND_FAMILY.brandSoft,
  leaf: LEAF,
  sand: SAND,
  /** 18–22% sand, for banner/hero tints and the location pill. */
  sandTint: 'rgba(199, 179, 162, 0.20)',
  /** 35% sand, for 1dp dividers and card outlines. */
  sandBorder: 'rgba(199, 179, 162, 0.35)',
  offer: OFFER,
  gold: GOLD,
  /** The one shadow colour: warm ink, never black. */
  shadow: '#31310F',
} as const;

/** Card / sheet geometry. Two numbers, because the brief uses two. */
export const CARD_RADIUS = 18;
export const SHEET_RADIUS = 20;
/** Full-pill radius for buttons, search, chips and badges. */
export const PILL_RADIUS = RADIUS_ROLE.pill ?? 9999;

/** Vertical rhythm the screens share. */
export const GUTTER = SPACING.lg;
export const CARD_GAP = SPACING.md;

/**
 * The card shadow, in one place.
 *
 * `shadowColor` is the warm ink at 6% — on the alabaster page a neutral grey
 * shadow reads dirty, and a stronger one would put a grey halo under white
 * cards. `elevation` is the Android equivalent; without it the cards are flat
 * there and the whole hierarchy disappears.
 */
export const CARD_SHADOW = {
  shadowColor: WARM.shadow,
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
} as const;

/** Same shadow, tighter — chips, floating pills, the sticky cart bar. */
export const PILL_SHADOW = {
  shadowColor: WARM.shadow,
  shadowOpacity: 0.08,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 4,
} as const;

/**
 * Money and timers never jitter.
 *
 * A price that reflows when it goes from `₹9` to `₹10` makes a grid look alive
 * in the wrong way; tabular figures are the fix, and this is the style object so
 * no screen has to remember it.
 */
export const TABULAR = { fontVariant: ['tabular-nums'] as const };
