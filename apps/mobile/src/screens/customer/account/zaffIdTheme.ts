import { BRAND_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import type { ZaffIdPalette } from './ZaffIdSurfaces';

/**
 * Midnight Obsidian + brushed champagne gold, derived rather than hand-picked.
 *
 * ── HOW THIS RELATES TO THE FOUNDER'S REFERENCE ────────────────────────────
 * The reference names #090B0F (canvas) and #12151C (card). This repo derives
 * every surface from one brand hex in OKLCH, and the structure gate counts raw
 * colour literals per file, so a screen holding the reference's eight hexes
 * would be a rule violation rather than a style choice.
 *
 * So the canvas is `SURFACE_DARK` (the repo's own obsidian, #121416) and the
 * card is one step up that ramp (`surface1`, #1D1C19) — the same relationship
 * the reference draws between its canvas and its card, at the repo's
 * temperature. The two canvases differ by three points of lightness; on an OLED
 * phone both read as black with a hair of warmth. What carries the design is
 * structure — hairline borders, the lit top lip, gold only where it means
 * something — and that is reproduced exactly.
 *
 * ── NO SECOND GOLD ─────────────────────────────────────────────────────────
 * The metal is the brand ramp: `goldSheen` → `goldenYellow` → `goldDeep`. Every
 * gold this screen shows therefore moves when the brand moves, and there is no
 * place in the app where a champagne gradient can drift away from a saffron
 * CTA. The wash/border tones are built with `rgba()` from the brand hex at call
 * time rather than typed as `rgba(255,199,3,…)`, because a hard-coded channel
 * triple is a second gold wearing a disguise.
 */

/** `#RRGGBB` → `rgba(r, g, b, a)`. Keeps washes derived from the live brand. */
const wash = (hex: string, opacity: number): string => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`;
};

const GOLD = BRAND_COLORS.goldenYellow;

export const ZAFFID_PALETTE: ZaffIdPalette = {
  /* Midnight obsidian, the repo's own. */
  canvas: SURFACE_DARK.background,
  card: SURFACE_DARK.surface1,
  /* The founder's 8% hairline, against the darker canvas. `borderAlt` is 6% and
   * disappears at this brightness; `border` (10%) is a shade too bright. */
  cardBorder: 'rgba(255,255,255,0.08)',
  cardLip: 'rgba(255,255,255,0.05)',
  hairline: 'rgba(255,255,255,0.10)',
  badgeFill: 'rgba(255,255,255,0.04)',
  /* The lit edge of a gold fill — white, not gold, because it is a highlight. */
  specular: 'rgba(255,255,255,0.55)',
  recess: SURFACE_DARK.canvasLowest,

  /* Metal, light → mid → deep. */
  gold: GOLD,
  goldLight: BRAND_COLORS.goldSheen,
  goldDeep: BRAND_COLORS.goldDeep,

  /* Washes, at the reference's opacities. */
  goldWash: wash(GOLD, 0.08),
  goldBorderSoft: wash(GOLD, 0.32),
  goldGlow: wash(GOLD, 0.16),

  textPrimary: SURFACE_DARK.textPrimary,
  textSecondary: SURFACE_DARK.textSecondary,
  textMuted: SURFACE_DARK.textMuted,
};

/**
 * The CTA's ink. Gold is a light metal and needs dark text on it — this is the
 * same near-black the emblem's plate uses, so the button and the mark share one
 * ink instead of two blacks that almost match.
 */
export const ZAFFID_CTA_INK = ZAFFID_PALETTE.recess;
