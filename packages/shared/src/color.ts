/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — COLOUR ENGINE (OKLCH)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  The foundation under `palette.ts`. Nothing here knows about ZAFF-IT, brand,
 *  or tokens — it is pure colour mathematics, and everything the app draws is a
 *  consequence of it.
 *
 *  WHY OKLCH AND NOT sRGB
 *  ──────────────────────
 *  The obvious way to derive "hover" is to blend the brand colour with white:
 *
 *      hover = mix(brand, white, 0.10)
 *
 *  That is what this codebase used to do, and it is subtly wrong. sRGB is
 *  *gamma-encoded* — the numbers are not proportional to light, so a 10% blend
 *  is a different amount of visible change depending on where you start. On
 *  gold (#FFC703) it barely shows; on indigo (#4F46E5) it washes out. Worse, it
 *  drags the hue: mixing yellow with white drifts toward cream, mixing blue
 *  with white drifts toward periwinkle. Re-colour the app and every state starts
 *  looking slightly "off" in a different direction.
 *
 *  OKLCH is *perceptually uniform*: L is lightness as the eye sees it, C is
 *  chroma (saturation), H is hue angle. So "+0.08 L" is a step of the same
 *  visible size on every hue, and C/H can be held exactly constant while L
 *  moves. A gold hover and an indigo hover then feel like the same gesture.
 *  This is the same reason Tailwind v4, Stripe and Material 3 moved here.
 *
 *  GAMUT HANDLING
 *  ──────────────
 *  OKLCH describes colours sRGB cannot show. Naively clamping RGB channels
 *  produces the flat, muddy edges that make auto-generated themes look cheap.
 *  `oklchToHex` instead holds L and H and *reduces chroma* until the colour is
 *  representable — the standard gamut-mapping approach. You lose saturation,
 *  never hue, and never get a clipped channel.
 *
 *  Everything is pure, dependency-free and integer-free at the boundary, so it
 *  runs identically in the app, in tests, and in the CI palette checker.
 */

// ── types ──────────────────────────────────────────────────────────────────

/** Red/green/blue, each 0…255. */
export type RGB = readonly [number, number, number];

/** Perceptual colour: lightness 0…1, chroma ~0…0.4, hue 0…360. */
export type OKLCH = { l: number; c: number; h: number };

// ── sRGB ↔ linear light ────────────────────────────────────────────────────
// The sRGB transfer function. Colours must be linearised before ANY arithmetic
// that should model light (blending, luminance); doing it after is the classic
// source of "why does my 50/50 blend look wrong" bugs.

export function srgbToLinear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(v: number): number {
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return s * 255;
}

// ── hex parsing / formatting ───────────────────────────────────────────────

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseHex(hex: string): RGB {
  const m = HEX_RE.exec(hex.trim());
  if (!m) throw new Error(`[color] not a hex colour: ${hex}`);
  let h = m[1];
  if (h.length === 3)
    h = h
      .split('')
      .map((ch) => ch + ch)
      .join('');
  const n = Number.parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isHex(value: string): boolean {
  return HEX_RE.test(value.trim());
}

export function toHex(rgb: RGB): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`.toUpperCase();
}

// ── linear RGB ↔ OKLab / OKLCH ─────────────────────────────────────────────
// Björn Ottosson's OKLab (2020) and its polar form OKLCH. Matrices are the
// published ones; no approximation, no lookup table.

function linearToOklab([r, g, b]: [number, number, number]) {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

function oklabToLinear({ L, a, b }: { L: number; a: number; b: number }) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ] as [number, number, number];
}

/** Any hex → perceptual coordinates. */
export function hexToOklch(hex: string): OKLCH {
  const rgb = parseHex(hex);
  const lin = [srgbToLinear(rgb[0]), srgbToLinear(rgb[1]), srgbToLinear(rgb[2])] as [
    number,
    number,
    number,
  ];

  const { L, a, b } = linearToOklab(lin);
  const c = Math.sqrt(a * a + b * b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;

  return { l: L, c, h: c < 1e-6 ? 0 : h };
}

const inGamut = (rgb: [number, number, number]) => rgb.every((v) => v >= -1e-6 && v <= 1 + 1e-6);

/**
 * OKLCH → hex, mapping out-of-gamut colours by reducing chroma (never hue).
 *
 * Binary search on C: if the requested chroma is representable we keep it
 * exactly; otherwise we halve the interval until the colour fits in sRGB. This
 * is why a teal at L=0.95 does not turn grey or clip to a flat channel — it
 * simply becomes the most saturated teal that *is* visible at that lightness.
 */
export function oklchToHex({ l, c, h }: OKLCH): string {
  const L = Math.max(0, Math.min(1, l));
  const rad = (h * Math.PI) / 180;

  const render = (chroma: number): [number, number, number] => {
    const a = Math.cos(rad) * chroma;
    const b = Math.sin(rad) * chroma;
    return oklabToLinear({ L, a, b });
  };

  let linear = render(Math.max(0, c));
  if (!inGamut(linear)) {
    let lo = 0;
    let hi = Math.max(0, c);
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      if (inGamut(render(mid))) lo = mid;
      else hi = mid;
    }
    linear = render(lo);
  }

  const rgb = linear.map((v) => linearToSrgb(Math.max(0, Math.min(1, v)))) as unknown as RGB;
  return toHex(rgb);
}

// ── perceptual operations ──────────────────────────────────────────────────

/**
 * Lightness step. Positive lightens, negative darkens. Chroma and hue are held
 * constant, so the result reads as "the same colour, lighter" rather than a new
 * tint — and the step is the same visible size on every hue.
 */
/**
 * Perceptual distance between two colours, in OKLab.
 *
 * Euclidean OKLab is not a full ΔE2000, but it is honest enough for the one
 * question we actually ask: *are these two brands the same colour to a
 * customer?* Roughly — under 2 is imperceptible, under 10 is "same family",
 * over 20 is a different brand.
 *
 * This is how we found that our old gold `#FFC703` sits **1.8** from a
 * neighbouring app's `#F8CB46`: not similar, not inspired — the same yellow.
 */
export function deltaEOk(a: string, b: string): number {
  const p = hexToOklch(a);
  const q = hexToOklch(b);
  const h = (deg: number) => (deg * Math.PI) / 180;
  const a1 = p.c * Math.cos(h(p.h));
  const b1 = p.c * Math.sin(h(p.h));
  const a2 = q.c * Math.cos(h(q.h));
  const b2 = q.c * Math.sin(h(q.h));
  return Math.sqrt((p.l - q.l) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2) * 100;
}

export function stepLightness(hex: string, delta: number): string {
  const { l, c, h } = hexToOklch(hex);
  return oklchToHex({ l: l + delta, c, h });
}

/**
 * Nudge chroma. Used to keep tints from looking chalky: a lighten alone washes
 * saturation out perceptually, so tint helpers restore a little C.
 */
export function stepChroma(hex: string, delta: number): string {
  const { l, c, h } = hexToOklch(hex);
  return oklchToHex({ l, c: Math.max(0, c + delta), h });
}

/**
 * Rotate hue. Used only for tonal families (e.g. a warm secondary from brand),
 * never for semantic colours.
 */
export function rotateHue(hex: string, degrees: number): string {
  const { l, c, h } = hexToOklch(hex);
  return oklchToHex({ l, c, h: (h + degrees + 360) % 360 });
}

/** A tint: same hue, higher L, slightly lower C — the way designers actually tint. */
export function tint(hex: string, amount: number): string {
  const { l, c, h } = hexToOklch(hex);
  return oklchToHex({
    l: l + (1 - l) * amount,
    c: c * (1 - amount * 0.45),
    h,
  });
}

/** A shade: same hue, lower L, slightly higher C (deep tones read richer). */
export function shade(hex: string, amount: number): string {
  const { l, c, h } = hexToOklch(hex);
  return oklchToHex({
    l: l * (1 - amount),
    c: Math.min(c * (1 + amount * 0.25), 0.37),
    h,
  });
}

/**
 * Mix two colours in LINEAR LIGHT (not sRGB). Blending in gamma space is the
 * reason CSS `color-mix` defaults look duller than designers expect; linear
 * light is what a physical mixture of light does.
 */
export function blend(from: string, to: string, t: number): string {
  const a = parseHex(from).map(srgbToLinear);
  const b = parseHex(to).map(srgbToLinear);
  const mixed = a.map((v, i) => v + (b[i] - v) * t);
  return toHex(mixed.map(linearToSrgb) as unknown as RGB);
}

/** A colour plus an alpha channel, as `rgba()` — for glows and tinted fills. */
export function alpha(hex: string, opacity: number): string {
  const [r, g, b] = parseHex(hex);
  const o = Math.max(0, Math.min(1, opacity));
  return `rgba(${r}, ${g}, ${b}, ${Number(o.toFixed(3))})`;
}

// ── WCAG ───────────────────────────────────────────────────────────────────

/** WCAG 2.1 relative luminance of a linear-light colour. */
function linearLuminance(linear: [number, number, number]): number {
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/**
 * Composite a translucent colour over an opaque one.
 *
 * Contrast must be measured against what the eye sees. The derived palette is
 * full of alpha colours (glows, tinted surfaces); measuring one directly is how
 * a "passes AA" claim becomes unreadable fine print in production.
 */
export function composite(color: string, over = '#FFFFFF'): string {
  const m = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
  if (!m) return color;
  const parts = m[1].split(',').map((v) => Number.parseFloat(v.trim()));
  const [r, g, b] = parts;
  const a = parts.length > 3 ? parts[3] : 1;
  if ([r, g, b].some(Number.isNaN)) return color;
  const base = parseHex(over);
  return toHex([
    base[0] + (r - base[0]) * a,
    base[1] + (g - base[1]) * a,
    base[2] + (b - base[2]) * a,
  ]);
}

/** WCAG relative luminance of any hex or rgba colour, composited if translucent. */
export function luminance(color: string, over = '#FFFFFF'): number {
  const [r, g, b] = parseHex(composite(color, over));
  return linearLuminance([srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)]);
}

/** WCAG contrast ratio, 1…21. Translucent inputs are composited first. */
export function contrast(a: string, b: string): number {
  const bg = composite(b);
  const fg = composite(a, bg);
  const la = luminance(fg);
  const lb = luminance(bg);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG AA for body text. */
export const AA_TEXT = 4.5;
/** WCAG AA for large text and non-text UI. */
export const AA_LARGE = 3;
/** WCAG AAA for body text. */
export const AAA_TEXT = 7;

/**
 * Pick the readable foreground for a background.
 *
 * Returns the first candidate that clears `target`, or — if none do — whichever
 * has the most headroom, so the result degrades gracefully instead of failing.
 * This is the single rule that lets one palette file serve a pale gold and a
 * deep indigo without anyone hand-picking ink per theme.
 */
export function bestForeground(
  background: string,
  candidates: readonly string[],
  target = AA_TEXT,
): string {
  let winner = candidates[0];
  let best = -1;
  for (const c of candidates) {
    const ratio = contrast(c, background);
    if (ratio >= target) return c;
    if (ratio > best) {
      best = ratio;
      winner = c;
    }
  }
  return winner;
}

/**
 * Nudge a colour along L until it clears `target` against `background`.
 *
 * This exists so derived *text* colours (fine print on a tinted surface) are
 * guaranteed readable rather than hoped to be. Direction is chosen by which way
 * has more room — dark text gets darker, light text gets lighter.
 */
export function ensureContrast(
  color: string,
  background: string,
  target = AA_TEXT,
  maxSteps = 24,
): string {
  if (contrast(color, background) >= target) return color;

  const bgL = luminance(background);
  const direction = bgL > 0.18 ? -1 : 1; // light background → go darker
  let current = color;

  for (let i = 0; i < maxSteps; i += 1) {
    current = stepLightness(current, direction * 0.025);
    if (contrast(current, background) >= target) return current;
  }
  return direction < 0 ? '#000000' : '#FFFFFF';
}
