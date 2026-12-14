/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — THE PALETTE FILE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *  ONE line of colour re-themes the entire app.
 *
 *      brand: '#FFC703'
 *
 *  That is the whole interface. Change it, run `npm run palette:check`, build.
 *  Every hover, pressed, glow, border, tint, gradient, shadow, selected chip,
 *  raised disc and dark-surface accent is derived from that one value.
 *
 *  ─────────────────────────────────────────────────────────────────────────
 *  WHY ONE VALUE AND NOT SEVEN
 *  ─────────────────────────────────────────────────────────────────────────
 *  A palette file that asks you to hand-pick `onBrand` and `brandInk` is not a
 *  single source of truth — it is seven sources, and they rot independently.
 *  Pick a pale brand and the hand-picked white ink is unreadable; pick deep
 *  indigo and the hand-picked dark ink is unreadable. Someone has to notice.
 *
 *  Here the *ink is computed*: the engine measures the brand colour and chooses
 *  whichever foreground clears WCAG AA. You cannot ship the unreadable version,
 *  because there is no place to type it.
 *
 *  ─────────────────────────────────────────────────────────────────────────
 *  WHAT DOES *NOT* FOLLOW THE BRAND — AND WHY
 *  ─────────────────────────────────────────────────────────────────────────
 *  States are not brand. Green means delivered / verified / approved /
 *  in stock. Red means failed / destructive / blocked. Amber means pending.
 *  If the brand were allowed to re-colour those, a teal theme would make a
 *  delivered order look "branded" and a payment failure look cheerful.
 *
 *  So `SEMANTIC` below is constant and lives in the engine, not in your file.
 *  This is the same split Scratch makes: block categories are themeable, but
 *  the green "run" flag stays green.
 *
 *  Neutral surfaces are also not "your" decision — the engine builds a full
 *  light ramp and dark ramp around the brand with correct contrast at every
 *  step, so you never pick a grey.
 * ═══════════════════════════════════════════════════════════════════════════
 */

/**
 * The entire configuration surface.
 *
 * `brand` may be any valid hex. Everything else — including whether text on it
 * should be black or white — is measured, not typed.
 */
export type PaletteSpec = {
  /** THE colour of ZAFF-IT. Any hex. */
  brand: string;
  /**
   * Optional readability override. Leave it out and the engine picks the
   * highest-contrast ink automatically. Set it only when a designer has
   * deliberately chosen a quieter-but-still-legal ink.
   */
  onBrand?: string;
  /**
   * Optional: pin the light canvas. Omit to use a neutral derived from the
   * brand's hue, so the page background feels related to the accent instead of
   * being a stock grey sitting under a warm colour.
   */
  canvas?: string;
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  THE PALETTES — five complete, measured candidates
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Every entry is a full spec (brand + pinned canvas), not a swatch: the engine
 * derives 200+ colours from it. The numbers in each `why` are measured by
 * `apps/mobile/__tests__/palette-registry.test.ts` on every run — they are not
 * marketing copy, and if a brand value is changed without re-measuring, the test
 * fails and prints the real figure.
 *
 * ## How the candidates were chosen (see docs/design/colour-research.md)
 *
 * 1. **Category differentiation, measured.** Perceptual distance (OKLCH) to the
 *    brands we share a home screen with: Blinkit `#F8CB46`, Zepto `#FF2D55` /
 *    `#950EDB`, Instamart `#FC8019`, BigBasket `#A5CD39`, Zomato `#E23744`.
 * 2. **AA-safe without hand-picking ink.** The engine computes `onBrand`; the
 *    test proves it clears 4.5:1 on every candidate.
 * 3. **A canvas we chose, not one the hue chose for us.** `canvas` pins the
 *    page; before this, a warm brand silently repainted the whole app peach.
 */
export type PaletteEntry = {
  readonly id: string;
  readonly name: string;
  /** What it feels like in five words or fewer. */
  readonly character: string;
  readonly spec: PaletteSpec;
  /** Why this exists, with the measured numbers a reviewer can re-run. */
  readonly why: string;
};

export const PALETTES = {
  /**
   * ACTIVE. Kesari saffron on a bone page.
   *
   * The old gold `#FFC703` sits **ΔE 2.3** (OKLab) from Blinkit's `#F8CB46` — we were,
   * measurably, the same yellow as the app next door, and it could never be
   * used as text (1.43:1 on cream). Kesari is the same saffron idea taken deep
   * enough to work: white ink at 5.02:1, brand-as-text on the page at 4.65:1,
   * and ΔE 11.1 from the nearest rival hue. Gold does not disappear — it
   * survives as `SEMANTIC.premium`, the jeweller's detail on VIP/Z-Coins.
   */
  kesari: {
    id: 'kesari',
    name: 'Kesari',
    character: 'deep saffron, bone page, white ink',
    spec: { brand: '#B45309', canvas: '#FAF6EC' },
    why: 'white on brand 5.02:1 · brand text on page 4.65:1 · ΔE 11.1 from the nearest competitor',
  },

  /**
   * Yesterday's palette, kept for one-line rollback.
   *
   * Warm marble gold on cream: unmistakably Rajasthan, and the reason the app
   * reads "bright" rather than "premium" — at `#FFC703` the brand is fill-only
   * (1.43:1 as text) and ΔE 2.3 from Blinkit.
   */
  makrana: {
    id: 'makrana',
    name: 'Makrana',
    character: 'marble gold, cream page, dark ink',
    spec: { brand: '#FFC703' },
    why: 'dark ink on brand 11.8:1 · brand as text is 1.43:1 (fills only) · ΔE 2.3 from Blinkit',
  },

  /**
   * Cool and clinical. The most differentiated hue we measured (ΔE 30.4), and
   * the one that makes fresh produce look freshest — but it competes with
   * `SEMANTIC.success`, so green states need care on this palette.
   */
  teal: {
    id: 'teal',
    name: 'Nilgiri',
    character: 'deep teal, cool page, white ink',
    spec: { brand: '#0F766E', canvas: '#F4F7F6' },
    why: 'white on brand 5.47:1 · ΔE 30.4 from the nearest competitor · coolest of the five',
  },

  /** Festive, gifting, Z-Coins energy. Deep and slightly luxurious; not for the everyday grid. */
  plum: {
    id: 'plum',
    name: 'Jamun',
    character: 'plum, blush page, white ink',
    spec: { brand: '#5B1E4F', canvas: '#FAF5F7' },
    why: 'white on brand 12.05:1 · ΔE 29.7 from the nearest competitor · the celebration palette',
  },

  /**
   * No hue at all: ink is the brand and the page is paper. The most "premium
   * software" of the five, and the least grocery — a CTA that is the same
   * colour as the headline needs the layout to do all the work.
   */
  ink: {
    id: 'ink',
    name: 'Syahi',
    character: 'ink brand, paper page, white ink',
    spec: { brand: '#1F2937', canvas: '#FAFAF8' },
    why: 'white on brand 14.68:1 · ΔE 39.5 from the nearest competitor · zero warmth',
  },
} as const satisfies Record<string, PaletteEntry>;

export type PaletteId = keyof typeof PALETTES;

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  THE ACTIVE PALETTE — THIS IS THE ONLY LINE YOU NEED TO TOUCH
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Change the id, rebuild. `makrana` is the one-line rollback to the gold app.
 */
export const ACTIVE_PALETTE_ID: PaletteId = 'kesari';

export const PALETTE: PaletteSpec = { ...PALETTES[ACTIVE_PALETTE_ID].spec };

/**
 * ── HISTORICAL PRESETS ──────────────────────────────────────────────────────
 * Kept so nothing that imported `PALETTE_PRESETS` breaks. New code should use
 * `PALETTES` (specs + rationale) or `ACTIVE_PALETTE_ID`.
 */
export const PALETTE_PRESETS = {
  makranaGold: PALETTES.makrana.spec,
  saffron: PALETTES.kesari.spec,
  teal: PALETTES.teal.spec,
  plum: PALETTES.plum.spec,
  ink: PALETTES.ink.spec,
} as const satisfies Record<string, PaletteSpec>;

/**
 * ── SEMANTIC COLOURS — fixed on purpose ─────────────────────────────────────
 *
 * These are exported so screens can reference a *meaning* ("in stock") rather
 * than a hex. They deliberately ignore `PALETTE.brand`.
 *
 * Each has a light and a dark variant because a green that sings on a white
 * card is too dark on a charcoal surface, and vice versa. The engine enforces
 * contrast on both.
 */
export type SemanticSpec = {
  success: string;
  warning: string;
  danger: string;
  info: string;
  /** Brand-independent accent for "premium / verified" gold-leaf moments. */
  premium: string;
};

export const SEMANTIC: SemanticSpec = {
  success: '#0C831F', // delivered · verified · approve · in stock
  warning: '#B45309', // pending · low stock · action needed
  danger: '#C81E1E', // failed · destructive · blocked
  info: '#1D4ED8', // neutral information
  premium: '#8A6A00', // gold-leaf accents that stay gold in every theme
};

/**
 * ── DARK SURFACE BASE ──────────────────────────────────────────────────────
 * Merchant and rider surfaces are dark by deliberate product decision (the
 * customer app is light cream, staff apps are charcoal). The base is here so
 * the ramp is generated from one anchor rather than three parallel greys.
 */
export const DARK_BASE = '#121416';
