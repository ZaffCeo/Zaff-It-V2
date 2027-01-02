/**
 * Zaff Food's dark-gold palette.
 *
 * The Zaff Food mini app is its own surface: near-black canvas, one warm metal
 * for accents, hairlines for structure — the reference the founder attached.
 * Every colour is derived from the repo's own tokens (`SURFACE_DARK` and the
 * brand ramp), so a theme change moves this screen with the rest of the app.
 *
 * Gold as TEXT on dark is `brandOnDark` (measured for AA), never the raw brand.
 * The raw gold is only a FILL, with `onGold` ink on top.
 */
import { BRAND_COLORS, BRAND_FAMILY, SURFACE_DARK } from '@zaff-it/shared/tokens';

const GOLD = BRAND_COLORS.goldenYellow;

/** `#RRGGBB` → `rgba(r, g, b, a)`. Keeps washes derived from the live brand. */
const wash = (hex: string, opacity: number): string => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`;
};

export const FOOD = {
  canvas: SURFACE_DARK.background,
  surface: SURFACE_DARK.surface1,
  surfaceAlt: SURFACE_DARK.surface2,
  surfaceHi: SURFACE_DARK.surface3,
  border: SURFACE_DARK.border,
  borderStrong: SURFACE_DARK.borderStrong,
  text: SURFACE_DARK.textPrimary,
  sub: SURFACE_DARK.textSecondary,
  muted: SURFACE_DARK.textMuted,
  /** Gold as text or an icon on the dark canvas (AA measured). */
  gold: SURFACE_DARK.brandOnDark,
  /** Gold as a fill, with `onGold` ink on top. */
  goldFill: GOLD,
  onGold: BRAND_FAMILY.onBrand,
  goldWash: wash(GOLD, 0.1),
  goldWashStrong: wash(GOLD, 0.18),
  goldBorder: wash(GOLD, 0.35),
  scrim: SURFACE_DARK.overlayScrim,
  white: BRAND_COLORS.pureWhite,
  success: BRAND_COLORS.electricGreen,
  onSuccess: SURFACE_DARK.onSuccess,
} as const;
