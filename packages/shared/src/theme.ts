/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — THEME DERIVATION
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  Turns `PALETTE` (one brand hex) into every colour the app draws: button
 *  states, glows, borders, tints, gradients, shadow colours, full light and
 *  dark surface ramps, and the legacy token names the existing screens use.
 *
 *  Three rules hold everywhere:
 *
 *  1. BRAND-DRIVEN. Anything that means "this is ZAFF-IT" comes from
 *     `PALETTE.brand` by arithmetic in OKLCH. Nobody hand-picks a second gold.
 *
 *  2. SEMANTIC-DRIVEN. Anything that means "delivered / failed / pending" comes
 *     from `SEMANTIC` and never moves when the brand changes. A re-theme must
 *     not make a success state look like marketing.
 *
 *  3. CONTRAST-ENFORCED. Every foreground that sits on a coloured surface is
 *     chosen by measurement, not by eye. If a colour is unreadable, the engine
 *     moves it — or fails the build (`npm run palette:check`).
 *
 *  All functions are pure and synchronous: identical output in the app, in
 *  `node --test`, and in `scripts/check-palette.mjs`.
 */

import {
  AA_LARGE,
  AA_TEXT,
  AAA_TEXT,
  alpha,
  bestForeground,
  blend,
  composite,
  contrast,
  ensureContrast,
  hexToOklch,
  isHex,
  luminance,
  oklchToHex,
  rotateHue,
  shade,
  tint,
} from './color.ts';
import { DARK_BASE, PALETTE, SEMANTIC, type PaletteSpec } from './palette.ts';

const WHITE = '#FFFFFF';
const BLACK = '#000000';

/** Candidate inks for brand fills, best-contrast first in practice. */
const INK_CANDIDATES = [DARK_BASE, '#0B0C0E', '#FFFFFF'] as const;

// ── the light ramp ─────────────────────────────────────────────────────────

/**
 * Derive the light surface family from the brand hue.
 *
 * The canvas is a near-white carrying a trace of the brand hue, which is why a
 * gold app feels warm and an indigo app feels cool without anyone choosing a
 * background colour. Kept at very low chroma so it still reads as white and
 * product photography is not tinted.
 */
export function deriveLightSurfaces(spec: PaletteSpec) {
  const { c, h } = hexToOklch(spec.brand);
  const canvasOverride = spec.canvas;

  const canvas = canvasOverride ?? oklchToHex({ l: 0.974, c: Math.min(c * 0.045, 0.006), h });

  const paper = oklchToHex({ l: 0.987, c: Math.min(c * 0.03, 0.004), h });
  const surface2 = oklchToHex({ l: 0.951, c: Math.min(c * 0.05, 0.007), h });
  const surface3 = oklchToHex({ l: 0.925, c: Math.min(c * 0.055, 0.008), h });

  const border = oklchToHex({ l: 0.918, c: Math.min(c * 0.05, 0.008), h });
  const borderStrong = oklchToHex({ l: 0.878, c: Math.min(c * 0.06, 0.01), h });

  // Ink ramp: desaturated, warm-or-cool-neutral versions of the dark base.
  //
  // `textMuted` is enforced against `surface3`, the darkest light background it
  // is allowed to sit on (segmented controls, pressed chips). Measuring against
  // the page would let a caption pass on cream and fail on a chip — exactly the
  // 4.31:1 case the palette check caught.
  /*
   * A pinned ink sets the ramp's hue and base lightness; the rest of the steps
   * are still derived (and still measured). A palette that pins an ink too
   * light to read on the page gets it darkened by `ensureContrast` below
   * rather than shipped.
   */
  const inkBase = hexToOklch(spec.ink ?? DARK_BASE);
  const inkLightness = spec.ink ? Math.min(0.3, inkBase.l) : 0.235;
  const textPrimary = spec.ink
    ? ensureContrast(spec.ink, canvas, AA_TEXT)
    : oklchToHex({ l: 0.235, c: Math.min(inkBase.c, 0.012), h });
  const textSecondary = oklchToHex({
    l: Math.max(0.4, inkLightness + 0.135),
    c: Math.min(inkBase.c, 0.01),
    h: inkBase.h,
  });
  const textMuted = ensureContrast(
    oklchToHex({
      l: Math.max(0.545, inkLightness + 0.28),
      c: Math.min(inkBase.c, 0.008),
      h: inkBase.h,
    }),
    surface3,
    AA_TEXT,
  );

  return {
    background: canvas,
    canvas,
    canvasLowest: WHITE,
    surface1: WHITE,
    surface2,
    surface3,
    paper,
    frostedGlass: alpha(WHITE, 0.9),
    border,
    borderStrong,
    textPrimary,
    textSecondary,
    textMuted,
    /** Faintest label text; still >= 4.5:1 on canvas. */
    faint: ensureContrast(textMuted, canvas, AA_TEXT),
    overlayScrim: 'rgba(15, 17, 19, 0.5)',
    borderAlt: oklchToHex({ l: 0.945, c: Math.min(c * 0.04, 0.006), h }),
  } as const;
}

// ── the dark ramp ─────────────────────────────────────────────────────────

/**
 * Dark surfaces for merchant / rider.
 *
 * Same idea in the other direction: the steps are perceptual, so a gold theme's
 * dark UI and an indigo theme's dark UI have identical perceived separation
 * between background, card and chip — only the temperature differs.
 */
export function deriveDarkSurfaces(spec: PaletteSpec) {
  const { c, h } = hexToOklch(spec.brand);
  const warm = Math.min(c * 0.03, 0.006);

  const background = DARK_BASE;
  const surface1 = oklchToHex({ l: 0.225, c: warm, h });
  const surface2 = oklchToHex({ l: 0.272, c: warm, h });
  const surface3 = oklchToHex({ l: 0.325, c: warm, h });

  return {
    background,
    canvasLowest: oklchToHex({ l: 0.14, c: warm, h }),
    surface1,
    surface2,
    surface3,
    frostedGlass: alpha(surface1, 0.82),
    border: 'rgba(255, 255, 255, 0.1)',
    borderStrong: 'rgba(255, 255, 255, 0.18)',
    borderAlt: 'rgba(255, 255, 255, 0.06)',
    textPrimary: oklchToHex({ l: 0.985, c: Math.min(c * 0.02, 0.004), h }),
    textSecondary: ensureContrast(oklchToHex({ l: 0.87, c: warm, h }), background, AA_TEXT),
    textMuted: ensureContrast(oklchToHex({ l: 0.72, c: warm, h }), background, AA_TEXT),
    /**
     * The brand, as a *foreground*, on the dark ramp.
     *
     * Measured, not assumed: the raw brand fails as text on charcoal for every
     * palette we ship — kesari 3.41:1 on `surface1`, teal 3.13, plum 1.42, ink
     * 1.16 (AA for body text is 4.5). Only makrana gold survives, because light
     * yellow is the one hue that is *brighter* than charcoal.
     *
     * So the dark ramp gets its own brand. It is the same hue, lightened only as
     * far as `surface3` requires (the lightest step is the worst case), which is
     * what the "desaturate, do not invert" rule actually means in practice: the
     * accent keeps its identity and stops vibrating.
     */
    brandOnDark: ensureContrast(spec.brand, surface3, AA_TEXT),
    overlayScrim: 'rgba(8, 9, 11, 0.62)',
  } as const;
}

// ── the cream ramp ────────────────────────────────────────────────────────

/**
 * Customer-facing cream surfaces (the founder's Product Details reference).
 *
 * Cream is a *brand-derived* surface: it is the brand hue at very high
 * lightness with a little chroma. A gold app gets warm ivory, an indigo app gets
 * cool pearl, and both still look like premium paper rather than a grey sheet.
 */
export function deriveCreamSurfaces(spec: PaletteSpec) {
  const { c, h } = hexToOklch(spec.brand);
  const warm = Math.min(c * 0.11, 0.017);

  /**
   * A pinned canvas wins.
   *
   * `PaletteSpec.canvas` is documented as "pin the light canvas", and
   * `deriveLightSurfaces` has always honoured it — but the **customer** surfaces
   * (the cream family, which is what 90% of the app actually paints) derived
   * their page from the brand hue and ignored the pin entirely. Measured: a spec
   * with `canvas: '#FAF6EC'` still produced `#FEF2EB` (the brand-hued peach).
   * That is why a brand could be pinned to a bone page and the app would still
   * open peach.
   *
   * When a canvas is pinned, the whole ramp is rebuilt *from it* — lightened for
   * the raised cream, shaded for borders and chips, and only the hero gradient
   * is allowed to borrow the brand hue.
   */
  const pinned = spec.canvas;
  const isV2Cream = pinned?.toUpperCase() === '#FDFBF7';
  const background = pinned ?? oklchToHex({ l: 0.968, c: warm, h });
  const cream = isV2Cream
    ? '#FFFDF9'
    : pinned
      ? blend(background, WHITE, 0.42)
      : oklchToHex({ l: 0.978, c: warm * 1.25, h });
  const creamDeep = pinned ? shade(background, 0.05) : oklchToHex({ l: 0.955, c: warm * 1.6, h });

  const light = deriveLightSurfaces(spec);

  return {
    background,
    heroTop: isV2Cream
      ? '#FAF0D1'
      : pinned
        ? blend(background, spec.brand, 0.1)
        : oklchToHex({ l: 0.94, c: warm * 1.9, h }),
    heroBottom: isV2Cream
      ? '#FDFBF7'
      : pinned
        ? blend(background, WHITE, 0.5)
        : oklchToHex({ l: 0.972, c: warm * 1.1, h }),
    canvasLowest: WHITE,
    surface1: WHITE,
    surface2: isV2Cream
      ? '#F7F4EE'
      : pinned
        ? shade(background, 0.05)
        : oklchToHex({ l: 0.949, c: warm * 0.5, h }),
    surface3: pinned ? shade(background, 0.09) : oklchToHex({ l: 0.925, c: warm * 0.7, h }),
    cream,
    creamDeep,
    creamBorder: isV2Cream
      ? '#EFECE6'
      : pinned
        ? shade(background, 0.07)
        : oklchToHex({ l: 0.925, c: warm * 1.3, h }),
    border: isV2Cream
      ? '#EFECE6'
      : pinned
        ? shade(background, 0.08)
        : oklchToHex({ l: 0.922, c: warm * 0.9, h }),
    borderStrong: pinned ? shade(background, 0.15) : oklchToHex({ l: 0.882, c: warm * 1.1, h }),
    textPrimary: light.textPrimary,
    textSecondary: light.textSecondary,
    textMuted: light.textMuted,
    faint: light.faint,
    selectedBorder: ensureContrast(tint(spec.brand, 0.42), WHITE, AA_LARGE),
    selectBorder: ensureContrast(tint(spec.brand, 0.42), WHITE, AA_LARGE),
    selectText: ensureContrast(shade(spec.brand, 0.42), WHITE, AA_TEXT),
    stockGreyText: light.textMuted,
    overlayScrim: 'rgba(15, 17, 19, 0.5)',
    frostedGlass: alpha(WHITE, 0.92),
  } as const;
}

// ── the brand ramp ────────────────────────────────────────────────────────

/**
 * Every brand-driven colour.
 *
 * The steps are perceptual, so "hover" and "pressed" are the same *visible*
 * amount of change whether the brand is pale gold or deep indigo — the failure
 * mode of the old sRGB-blended version, where gold's hover vanished and
 * indigo's washed out.
 */
export function deriveBrand(spec: PaletteSpec) {
  const b = spec.brand;

  // ── ink first, then states ──────────────────────────────────────────────
  // The ink is chosen against the BASE fill, then every state is only allowed
  // to move as far as that ink stays readable. Typing a fixed `0.12` darken
  // and hoping the ink survives is how a themed app ends up with a pressed
  // button nobody can read — the saffron case: dark ink clears 6.4:1 at rest
  // and 3.5:1 once darkened, and white ink never clears at all.
  const onBrand = bestForeground(
    b,
    spec.onBrand ? [spec.onBrand, ...INK_CANDIDATES] : INK_CANDIDATES,
    AA_TEXT,
  );

  /**
   * Largest step (down to `min`) that keeps `onBrand` readable on the result.
   * Returns the direction and magnitude the fill is allowed to travel.
   */
  const safeStep = (lighten: boolean, preferred: number, min: number): string => {
    for (let step = preferred; step >= min; step -= 0.02) {
      const candidate = lighten ? tint(b, step) : shade(b, step);
      if (contrast(onBrand, candidate) >= AA_TEXT) return candidate;
    }
    // Nothing safe: stay at the base colour rather than ship a dim button.
    return b;
  };

  const brandHover = safeStep(false, 0.12, 0.04);
  const brandPressed = safeStep(false, 0.22, 0.08);
  const brandLight = safeStep(true, 0.16, 0.06);
  const brandDark = shade(b, 0.34);

  // Deepest brand ink for fine print on brand-tinted surfaces. Contrast is
  // enforced against the tint it will actually sit on, not against white.
  const brandSoft = tint(b, 0.88);
  const brandSoftStrong = tint(b, 0.64);
  const brandInk = ensureContrast(shade(b, 0.58), brandSoft, AA_TEXT);
  const brandInkOnSoft = ensureContrast(brandInk, brandSoft, AA_TEXT);

  return {
    brand: b,
    brandHover,
    brandPressed,
    brandLight,
    brandDark,
    brandGlow: alpha(b, 0.16),
    brandBorder: alpha(b, 0.5),
    brandSoft,
    brandSoftStrong,
    onBrand,
    brandInk,
    brandInkOnSoft,
    /** Brand colour with enough contrast to be used as *text* on white. */
    brandText: ensureContrast(shade(b, 0.5), WHITE, AA_TEXT),
    // ── gradient stops, named so screens never invent a second gold ──
    /** Slightly deeper than brand — the dark stop of a CTA gradient. */
    brandDeep: shade(b, 0.18),
    /** A mid-tone step between brand and its hover state. */
    brandMid: tint(b, 0.1),
    /** A light sheen used at the top of premium gradients. */
    brandSheen: tint(b, 0.34),
    /** Second stop of a hero gradient, a touch off the brand. */
    brandLight2: tint(b, 0.12),
    /**
     * Brand colour as it can appear on charcoal.
     *
     * A deep indigo that looks rich on cream is 2.9:1 on #121416 — invisible.
     * Dark surfaces therefore get a lightened brand, which is what every
     * serious dark theme does; the alternative is losing the accent entirely.
     */
    brandOnDark: ensureContrast(b, DARK_BASE, AA_LARGE),
  } as const;
}

// ── gradients & glow ──────────────────────────────────────────────────────

export function deriveGradients(spec: PaletteSpec) {
  const b = spec.brand;
  return {
    /** Signature CTA: tint → brand → deep. Kept as three stops for the sheen. */
    brand: [tint(b, 0.18), b, shade(b, 0.12)] as const,
    /** Warm promo wash behind banners and the Ask-Zaffy card. */
    brandWarm: [tint(b, 0.9), tint(b, 0.4)] as const,
    /** Halo behind splash art and dark headers. */
    brandHalo: [blend(b, DARK_BASE, 0.82), DARK_BASE] as const,
    /** Fixed: charcoal chrome and success gradients are not brand. */
    charcoal: ['#1A1D21', '#0B0C0E'] as const,
    green: [tint(SEMANTIC.success, 0.16), SEMANTIC.success] as const,
    /** A cool counterpoint for "premium" surfaces, hue-rotated from brand. */
    accent: [tint(rotateHue(b, 200), 0.55), rotateHue(b, 200)] as const,
  };
}

export function deriveGlow(spec: PaletteSpec) {
  const b = spec.brand;
  return {
    brand: {
      shadowColor: b,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.38,
      shadowRadius: 16,
      elevation: 10,
    },
    brandSoft: {
      shadowColor: b,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.22,
      shadowRadius: 10,
      elevation: 6,
    },
    green: {
      shadowColor: SEMANTIC.success,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 8,
    },
    dark: {
      shadowColor: BLACK,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.35,
      shadowRadius: 20,
      elevation: 12,
    },
  } as const;
}

// ── semantic ramps ────────────────────────────────────────────────────────

/**
 * A complete, contrast-safe set per semantic colour: the fill, a tinted
 * surface, and text that is readable on BOTH the tint and white.
 *
 * Screens should ask for `SEMANTIC_RAMPS.success.textOnLight`, not a hex.
 */
export function deriveSemanticRamp(base: string) {
  const surface = base === SEMANTIC.success ? '#E6F4EA' : tint(base, 0.86);
  return {
    base,
    hover: shade(base, 0.12),
    pressed: shade(base, 0.22),
    surface,
    surfaceStrong: tint(base, 0.7),
    border: alpha(base, 0.42),
    /** On a light page. */
    textOnLight: ensureContrast(shade(base, 0.18), WHITE, AA_TEXT),
    /** On the tinted surface above. */
    textOnSurface:
      base === SEMANTIC.success
        ? ensureContrast('#137333', surface, AA_TEXT)
        : ensureContrast(shade(base, 0.32), surface, AA_TEXT),
    /** On charcoal. */
    textOnDark: ensureContrast(tint(base, 0.34), DARK_BASE, AA_TEXT),
    onBase: bestForeground(base, INK_CANDIDATES, AA_TEXT),
  } as const;
}

export function deriveSemantics() {
  return {
    success: deriveSemanticRamp(SEMANTIC.success),
    warning: deriveSemanticRamp(SEMANTIC.warning),
    danger: deriveSemanticRamp(SEMANTIC.danger),
    info: deriveSemanticRamp(SEMANTIC.info),
    premium: deriveSemanticRamp(SEMANTIC.premium),
  } as const;
}

/** Flattened key-value view of the semantic ramps for legacy token shapes. */
export function deriveStatusColors() {
  const s = deriveSemantics();
  return {
    success: s.success.base,
    successBright: tint(s.success.base, 0.18),
    successBgDark: alpha(s.success.base, 0.18),
    successBgLight: s.success.surface,
    successTextLight: s.success.textOnSurface,

    warning: s.warning.base,
    warningBright: tint(s.warning.base, 0.2),
    warningBgDark: alpha(s.warning.base, 0.18),
    warningBgLight: s.warning.surface,
    warningTextLight: s.warning.textOnSurface,

    error: s.danger.base,
    errorBright: tint(s.danger.base, 0.16),
    errorBgDark: alpha(s.danger.base, 0.18),
    errorBgLight: s.danger.surface,
    errorTextLight: s.danger.textOnSurface,

    info: s.info.base,
    infoBgDark: alpha(s.info.base, 0.18),
    infoBgLight: s.info.surface,
    infoTextLight: s.info.textOnSurface,
  } as const;
}

// ── the full theme ────────────────────────────────────────────────────────

/**
 * The complete derived theme. `THEME` in `tokens.ts` is this, computed once for
 * the active palette.
 */
export function deriveTheme(spec: PaletteSpec = PALETTE) {
  const brand = deriveBrand(spec);
  const light = deriveLightSurfaces(spec);
  const dark = deriveDarkSurfaces(spec);
  const cream = deriveCreamSurfaces(spec);
  const semantics = deriveSemantics();
  const gradients = deriveGradients(spec);
  const glow = deriveGlow(spec);

  const canvas = light.canvas;

  return {
    spec,
    brand,
    light,
    dark,
    cream,
    semantics,
    gradients,
    glow,

    // Convenience: the values most screens reach for.
    ink: light.textPrimary,
    canvas,
    muted: light.textMuted,
    success: semantics.success.base,
    danger: semantics.danger.base,
  } as const;
}

export type ZaffThemeDerived = ReturnType<typeof deriveTheme>;

/**
 * The active theme instance. Import this and use `THEME.brand.brand` etc.;
 * prefer `APP_THEME` from `tokens.ts`, which is this plus the legacy aliases.
 */
export const derivedTheme = deriveTheme(PALETTE);

// ── legacy compatibility ──────────────────────────────────────────────────

/**
 * Old names → new values.
 *
 * 54 files import `goldenYellow`, `electricGreen`, `goldSoft` and friends. Those
 * names were left in place so the palette rewrite could land without a
 * three-thousand-line rename — but they are ONLY aliases now. Every one of them
 * resolves through the derivation above, so `goldenYellow` is the current brand
 * colour even if that colour is indigo, and `electricGreen` is the semantic
 * success colour in every theme.
 *
 * Do not add to this map. New code should import `APP_THEME`.
 */
export function deriveLegacyAliases(spec: PaletteSpec = PALETTE) {
  const t = deriveTheme(spec);
  return {
    // brand
    goldenYellow: t.brand.brand,
    goldenYellowHover: t.brand.brandHover,
    goldenYellowPressed: t.brand.brandPressed,
    goldenYellowGlow: t.brand.brandGlow,
    goldenYellowLight: t.brand.brandLight,
    goldSoft: t.brand.brandSoft,
    goldSoftStrong: t.brand.brandSoftStrong,
    goldBorder: t.brand.brandBorder,
    goldPressedText: t.brand.brandInkOnSoft,
    goldInkDeep: t.brand.brandInk,
    goldDeep: t.brand.brandDeep,
    goldMid: t.brand.brandMid,
    goldSheen: t.brand.brandSheen,
    cream: t.cream.cream,

    // neutrals
    pureWhite: WHITE,
    softWhite: t.light.canvas,
    charcoalBlack: DARK_BASE,
    inkDeep: shade(DARK_BASE, 0.07),
    slateMuted: t.light.textMuted,

    // semantic (fixed, brand-independent)
    electricGreen: t.semantics.success.base,
    electricGreenLight: tint(t.semantics.success.base, 0.16),
    electricGreenSurface: t.semantics.success.surface,
    successGreen: t.semantics.success.base,
    greenInk: ensureContrast(
      shade(t.semantics.success.base, 0.55),
      t.semantics.success.surface,
      AA_TEXT,
    ),
    coralRed: t.semantics.danger.base,
  } as const;
}

// ── public helper re-exports ──────────────────────────────────────────────
// Consumers historically imported helpers from `theme`; keep one import site.

export {
  AA_LARGE,
  AA_TEXT,
  AAA_TEXT,
  alpha,
  bestForeground,
  blend,
  contrast,
  contrast as contrastRatio,
  composite as flatten,
  ensureContrast,
  hexToOklch,
  isHex,
  luminance,
  oklchToHex,
  rotateHue,
  shade,
  tint,
};

/** Historic alias: `mix(a, b, t)` blended in linear light. */
export { blend as mix };

/** Historic alias: `withAlpha(hex, a)` → `rgba()`. */
export { alpha as withAlpha };

/** Historic alias: `readableOn(bg, candidates, target)` → best foreground. */
export { bestForeground as readableOn };

/** Historic alias: hex → `OKLCH` coordinates. */
export const hexToRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`[theme] not a hex colour: ${hex}`);
  let h = m[1];
  if (h.length === 3)
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  const n = Number.parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Historic alias: channels → hex. */
export const rgbToHex = (r: number, g: number, b: number): string => {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
};

/** Historic alias: derivation of the flat palette (brand ramp + neutrals). */
export const derivePalette = (spec: PaletteSpec = PALETTE) => {
  const t = deriveTheme(spec);
  return {
    ...t.brand,
    success: t.semantics.success.base,
    successLight: t.semantics.success.surface,
    successSurface: t.semantics.success.surface,
    danger: t.semantics.danger.base,
    dangerSurface: t.semantics.danger.surface,
    dangerInk: t.semantics.danger.textOnSurface,
    ink: t.light.textPrimary,
    inkDeep: shade(DARK_BASE, 0.07),
    canvas: t.light.canvas,
    softBg: t.light.surface2,
    softWhite: t.light.canvas,
    pureWhite: WHITE,
    muted: t.light.textMuted,
  } as const;
};

/** True when `color` is readable as body text on `background`. */
export const isReadable = (color: string, background: string, target = AA_TEXT) =>
  contrast(color, background) >= target;

/** True when `color` clears AAA on a light surface. */
export const isAAA = (color: string, background = WHITE) => contrast(color, background) >= AAA_TEXT;

/** Perceptual distance, for tests that assert two steps are distinguishable. */
export const oklchDistance = (a: string, b: string): number => {
  const p = hexToOklch(a);
  const q = hexToOklch(b);
  return Math.sqrt((p.l - q.l) ** 2 + (p.c - q.c) ** 2 + (p.h - q.h) ** 2);
};

/** Where a colour sits on the light/dark axis (0 = black, 1 = white). */
export const lightnessOf = (color: string): number => luminance(color);
