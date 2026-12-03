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
 *  THE ACTIVE PALETTE — THIS IS THE ONLY LINE YOU NEED TO TOUCH
 * ═══════════════════════════════════════════════════════════════════════════
 */
export const PALETTE: PaletteSpec = {
  brand: '#FFC703', // ZAFF gold — Makrana marble, warm, unmistakably Rajasthan
};

/**
 * ── ALTERNATIVE PRESETS ─────────────────────────────────────────────────────
 * Complete, contrast-checked candidates. Swap the line above for one of these
 * to see the whole app in that theme.
 */
export const PALETTE_PRESETS = {
  /** Today. Warm marble gold, premium, distinct from Blinkit's yellow. */
  makranaGold: PALETTE,

  /** Saffron — the Rajasthan-flag read. Warmer and redder than Blinkit yellow. */
  saffron: { brand: '#FF6A00' },

  /** Indigo — premium fintech. Cool, calm, catalogue-friendly. */
  indigo: { brand: '#4F46E5' },

  /** Teal — fresh, delivery-adjacent without being Blinkit green. */
  teal: { brand: '#0D9488' },

  /** Blush — warm rose, gifting and festive surfaces. */
  blush: { brand: '#E11D74' },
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
