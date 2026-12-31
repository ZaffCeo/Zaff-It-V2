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
import { DARK_BASE } from './palette.ts';
import { BRAND_FAMILY, RADIUS_ROLE, SPACING, SURFACE_CREAM, SURFACE_LIGHT } from './tokens.ts';

/**
 * Status Mint dot green (`#22C55E`, decorative check dots & progress rail).
 * For Mint text labels use `WARM.mintInk` (`#137333`, 5.24:1 on `#E6F4EA`).
 */
export const LEAF = '#22C55E';

/**
 * Hairline card border (`#EFECE6`) — clean 1dp separator on cream & white cards.
 */
export const SAND = '#EFECE6';

/**
 * Warm terracotta — "offer / low stock / urgency" badges, white ink (4.73:1).
 *
 * Not the danger red: a failed payment and a 20% OFF badge must not look alike.
 */
export const OFFER = '#C74B13';

/**
 * Amber Gold — `#F5A623` (`#FFD600 -> #F5A623` gradient brand stop).
 * On Obsidian `#181A20` it measures 8.58:1 (AAA).
 */
export const GOLD = '#F5A623';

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
 * Obsidian gradient for dark chrome: `#181A20` → `#23262F` → `#2E323D`.
 */
export const INK_GRADIENT = ['#181A20', '#23262F', '#2E323D'] as const;

/** The warm role map. Prefer these names over a literal anywhere else. */
export const WARM = {
  /** Page behind every card. Pinned by the palette (`#FDFBF7`). */
  canvas: SURFACE_CREAM.background,
  /** Card / sheet surface. Pure white, no tint: the cards are the quiet part. */
  surface: SURFACE_CREAM.surface1,
  /** Ink, headings, prices. Obsidian `#181A20`. */
  ink: DARK_BASE,
  /** Secondary text (`#5C5F66`, 6.19:1 on `#FDFBF7`). */
  muted: '#5C5F66',
  /** Tertiary / strikethrough / metadata floor (`>= 4.5:1` on cream/white). */
  faint: SURFACE_LIGHT.textMuted,
  /** High-contrast primary action fill, white ink (17.39:1). */
  cta: DARK_BASE,
  /** The action's pressed/hover shade, and its soft mint/gold family. */
  ctaHover: '#262932',
  ctaSoft: '#E6F4EA',
  leaf: LEAF,
  mintBg: '#E6F4EA',
  mintInk: '#137333',
  mintDot: '#22C55E',
  sand: SAND,
  /** Warm tint for chip fills & aurora highlights. */
  sandTint: '#FFF6E0',
  /** 1dp card outline / hairline (`#EFECE6`). */
  sandBorder: '#EFECE6',
  offer: OFFER,
  /**
   * Error copy on a cream/white card — `SURFACE_CREAM.dangerText`, 8.5:1 on
   * `surface`. Referenced, not retyped, and deliberately not `offer`: a wrong
   * handover PIN must not read as a 20% OFF badge.
   */
  danger: SURFACE_CREAM.dangerText,
  gold: GOLD,
  /** Deep amber ink with >=5.5:1 contrast on #FFFFFF, #FDFBF7, and #FFF6E0. */
  goldInk: '#8F5700',
  goldStart: '#FFD600',
  brand: BRAND_FAMILY.brand,
  /** The one shadow colour: Obsidian warm ink. */
  shadow: DARK_BASE,
} as const;

/** Card / sheet geometry. */
export const CARD_RADIUS = 20;
export const SHEET_RADIUS = 20;
/** Full-pill radius for buttons, search, chips and badges. */
export const PILL_RADIUS = RADIUS_ROLE.pill ?? 9999;

/** Vertical rhythm the screens share. */
export const GUTTER = SPACING.lg;
export const CARD_GAP = SPACING.md;

/**
 * The card shadow — crisp ambient + warm elevation so pure-white cards pop clearly
 * above `#FDFBF7` warm-cream pages without heavy dark outlines.
 */
export const CARD_SHADOW = {
  shadowColor: WARM.shadow,
  shadowOpacity: 0.085,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 5 },
  elevation: 3,
} as const;

/** Pronounced tactile card depth for product cards, stores, and promo tiles. */
export const CARD_ELEVATION_STRONG = {
  shadowColor: WARM.shadow,
  shadowOpacity: 0.11,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 7 },
  elevation: 4,
} as const;

/** Warm stone perimeter borders + dual-layer Web box-shadows (contact + ambient + inner top rim). */
export const CARD_EDGE_TOKENS = {
  border: 'rgba(214, 203, 184, 0.94)',
  borderSubtle: 'rgba(224, 215, 198, 0.88)',
  goldAccentBorder: 'rgba(245, 166, 35, 0.42)',
  specularTop: 'rgba(255, 255, 255, 0.96)',
  stageSeparator: 'rgba(232, 224, 210, 0.68)',
  webShadow:
    '0 6px 18px rgba(24, 26, 32, 0.075), 0 1.5px 4px rgba(24, 26, 32, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.92)',
  webShadowStrong:
    '0 10px 26px rgba(24, 26, 32, 0.10), 0 2px 6px rgba(24, 26, 32, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
  webGlassShadow:
    '0 8px 24px rgba(24, 26, 32, 0.085), 0 1.5px 4px rgba(24, 26, 32, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
} as const;

/** Frosted warm-cream & obsidian translucent surfaces for headers, pills, sheets, and sticky bars. */
export const GLASS_SURFACE = {
  light: {
    fill: 'rgba(255, 253, 249, 0.78)',
    fillStrong: 'rgba(255, 253, 249, 0.89)',
    fillPill: 'rgba(255, 255, 255, 0.74)',
    fillWarmTint: 'rgba(255, 245, 219, 0.78)',
    fillMintTint: 'rgba(230, 244, 234, 0.84)',
    border: 'rgba(218, 207, 189, 0.90)',
    borderHighlight: 'rgba(255, 255, 255, 0.95)',
    goldBorder: 'rgba(245, 166, 35, 0.42)',
    blur: 'blur(16px) saturate(165%)',
    blurSubtle: 'blur(12px) saturate(145%)',
  },
  dark: {
    fill: 'rgba(24, 26, 32, 0.82)',
    fillStrong: 'rgba(24, 26, 32, 0.90)',
    fillPill: 'rgba(255, 255, 255, 0.11)',
    border: 'rgba(255, 255, 255, 0.18)',
    goldBorder: 'rgba(255, 214, 0, 0.36)',
    blur: 'blur(18px) saturate(160%)',
  },
} as const;

/** Same shadow, tighter — chips, floating pills, the sticky cart bar. */
export const PILL_SHADOW = {
  shadowColor: WARM.shadow,
  shadowOpacity: 0.1,
  shadowRadius: 12,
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
