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
  /**
   * Optional: pin the body ink. Omit to use a near-neutral dark derived from
   * `DARK_BASE`.
   *
   * This exists because "warm minimalist" is mostly *ink*: a green brand on a
   * bone page still reads clinical with a blue-black headline, and warm with an
   * olive-charcoal one. The pin only supplies the hue — contrast is still
   * measured, and a pin that fails AA is darkened until it passes.
   */
  ink?: string;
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
 *    marks of the apps a customer keeps beside us, taken from their published
 *    hexes: `#F8CB46`, `#FF2D55` / `#950EDB`, `#FC8019`, `#A5CD39`, `#E23744`.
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
   * The old gold `#FFC703` sits **ΔE 2.3** (OKLab) from the app next door's
   * `#F8CB46` — we were, measurably, the same yellow, and it could never be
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
   * ACTIVE. Leaf green on warm alabaster.
   *
   * The "warm minimalist quick-commerce" palette: a bone page, white cards, one
   * leaf green that means *action*, one terracotta that means *offer*, and a
   * muted gold kept for the brand mark and the ZAFF button's ring.
   *
   * The brief's green is `#609E31`; measured, white on it is **3.26:1** — legal
   * only for large text, and the dock's tab label is 11pt. So the *fill* is the
   * AA-safe sibling of the same hue (`#4C7F27`, white 4.80:1) and `#609E31`
   * survives as `warm.leaf` for tints, dots, borders and icons where no text
   * sits on it. Same colour family, one of them legal under a label.
   */
  leaf: {
    id: 'leaf',
    name: 'Leaf',
    character: 'leaf green, alabaster page, olive-charcoal ink',
    spec: { brand: '#4C7F27', canvas: '#F1EEEA', ink: '#31310F' },
    why: 'white on brand 4.80:1 · ink on page 11.5:1 · ΔE 25.7 from the nearest competitor',
  },

  /**
   * Yesterday's palette, kept for one-line rollback.
   *
   * Warm marble gold on cream: unmistakably Rajasthan, and the reason the app
   * reads "bright" rather than "premium" — at `#FFC703` the brand is fill-only
   * (1.43:1 as text) and ΔE 2.3 from the app next door.
   */
  makrana: {
    id: 'makrana',
    name: 'Makrana',
    character: 'marble gold, cream page, dark ink',
    spec: { brand: '#FFC703' },
    why: 'dark ink on brand 11.8:1 · brand as text is 1.43:1 (fills only) · ΔE 2.3 from the app next door',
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

  /** Warm Amber Gold on Warm Cream (#FDFBF7) with high-contrast Obsidian (#181A20) ink. */
  amberGold: {
    id: 'amberGold',
    name: 'Amber Gold',
    character: 'amber gold brand, warm cream page, obsidian ink',
    spec: { brand: '#F5A623', canvas: '#FDFBF7' },
    why: 'obsidian ink on amber gold 8.58:1 · ΔE 8.53 from rival yellow · light warm cream #FDFBF7 canvas',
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
export const ACTIVE_PALETTE_ID: PaletteId = 'amberGold';

export const PALETTE: PaletteSpec = { ...PALETTES[ACTIVE_PALETTE_ID].spec };

/**
 * ── HISTORICAL PRESETS ──────────────────────────────────────────────────────
 * Kept so nothing that imported `PALETTE_PRESETS` breaks. New code should use
 * `PALETTES` (specs + rationale) or `ACTIVE_PALETTE_ID`.
 */
export const PALETTE_PRESETS = {
  leaf: PALETTES.leaf.spec,
  saffron: PALETTES.kesari.spec,
  makranaGold: PALETTES.makrana.spec,
  teal: PALETTES.teal.spec,
  plum: PALETTES.plum.spec,
  ink: PALETTES.ink.spec,
  amberGold: PALETTES.amberGold.spec,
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
  /*
   * Delivered · verified · approve · in stock (v2.0 Mint Green).
   * White on #137333 is 5.97:1; #137333 on #E6F4EA Mint surface is 5.24:1;
   * OKLCH hue is 148.95°, >14° away from leaf (134.6°).
   */
  success: '#137333',
  warning: '#B45309', // pending · low stock · action needed
  danger: '#C81E1E', // failed · destructive · blocked
  info: '#1D4ED8', // neutral information
  premium: '#8A6A00', // gold-leaf accents that stay gold in every theme
};

/**
 * ── DARK SURFACE BASE (OBSIDIAN) ────────────────────────────────────────────
 * Merchant and rider surfaces are dark by deliberate product decision (the
 * customer app is light cream, staff apps and primary high-contrast pills are Obsidian).
 */
export const DARK_BASE = '#181A20';
