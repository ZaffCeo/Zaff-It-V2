/**
 * ZAFF-IT Design System Tokens v2.0
 *
 * ── HOW COLOUR WORKS NOW ────────────────────────────────────────────────────
 * `palette.ts` holds ONE brand hex. `theme.ts` derives the entire theme from it
 * in OKLCH (perceptual colour space) and enforces WCAG AA on every pair.
 *
 * This file is the bridge to the existing screens. It exposes the derived theme
 * under both the new names (`THEME`, `SURFACE_*`, `SEMANTICS`) and the
 * historical ones (`BRAND_COLORS.goldenYellow`, `STATUS_COLORS`), so 54
 * importing files did not have to change in the same commit.
 *
 * The historical names are aliases, not constants: `goldenYellow` is whatever
 * the brand currently is. Do not read the word "gold" as a promise — read
 * `APP_THEME.brand.brand`.
 *
 * Naming rule going forward: a token that means ZAFF-IT comes from `brand`;
 * a token that means a STATE comes from `SEMANTIC`. Never mix them.
 */
import { PALETTE, SEMANTIC } from './palette.ts';
import {
  ACCENT_BUDGET,
  CARD,
  CHOREO,
  GRID,
  IMAGE,
  INK,
  NUMERIC,
  RADIUS_ROLE,
  RADIUS_SCALE,
  RHYTHM,
  SKELETON,
  SURFACE_BUDGET,
  TYPE_FLOOR,
} from './premium.ts';
import { DURATION, EASING, RECIPES, SPRING } from './motion.ts';
import {
  deriveBrand,
  deriveCreamSurfaces,
  deriveDarkSurfaces,
  deriveGradients,
  deriveGlow,
  deriveLegacyAliases,
  deriveLightSurfaces,
  deriveSemantics,
  deriveStatusColors,
} from './theme.ts';

const DERIVED = deriveLegacyAliases(PALETTE);
const DERIVED_GRADIENTS = deriveGradients(PALETTE);
const DERIVED_GLOW = deriveGlow(PALETTE);
const DERIVED_LIGHT = deriveLightSurfaces(PALETTE);
const DERIVED_DARK = deriveDarkSurfaces(PALETTE);
const DERIVED_CREAM = deriveCreamSurfaces(PALETTE);
const DERIVED_SEMANTICS = deriveSemantics();

/**
 * State colours as complete, contrast-safe ramps.
 *
 * Prefer these over a raw hex whenever a colour MEANS something:
 * `SEMANTIC_RAMPS.success.surface` (a delivered tint),
 * `SEMANTIC_RAMPS.warning.textOnDark` (a pending chip on charcoal).
 * They never change when the brand does.
 */
export const SEMANTIC_RAMPS = DERIVED_SEMANTICS;
const DERIVED_BRAND = deriveBrand(PALETTE);

/**
 * The legacy brand map. Every value is derived — see `palette.ts`.
 *
 * `greenInk` sits here rather than in `SEMANTIC` because it is the ink that
 * goes on a green FILL (approve buttons), which is a state, not a brand.
 */
export const BRAND_COLORS = {
  ...DERIVED,
} as const;

/**
 * The **derived** brand family: `brand`, `brandSheen`, `brandMid`, `brandDeep`,
 * `brandSoft`, `brandInk`, `onBrand`, `brandOnDark`, the gradients' stops.
 *
 * `BRAND_COLORS` above is the historical alias map; this is the family that is
 * actually derived in OKLCH, and it is what chrome materials need — a metal is
 * *three* stops of one hue, not one gold. Used by the dock/pill gold, and by any
 * surface that has to read as the same material as the brand without copying the
 * hex.
 */
export const BRAND_FAMILY = DERIVED_BRAND;

/**
 * Dark surfaces — merchant, rider, admin chrome.
 *
 * Generated from the brand hue at low chroma, so the ramp's *temperature*
 * follows the theme while the steps stay perceptually even. `textMuted`,
 * `textSecondary` and `onPrimary` are contrast-enforced, not typed.
 */
export const SURFACE_DARK = {
  background: DERIVED_DARK.background,
  canvasLowest: DERIVED_DARK.canvasLowest,
  surface1: DERIVED_DARK.surface1,
  surface2: DERIVED_DARK.surface2,
  surface3: DERIVED_DARK.surface3,
  frostedGlass: DERIVED_DARK.frostedGlass,
  border: DERIVED_DARK.border,
  borderStrong: DERIVED_DARK.borderStrong,
  borderAlt: DERIVED_DARK.borderAlt,
  textPrimary: DERIVED_DARK.textPrimary,
  textSecondary: DERIVED_DARK.textSecondary,
  textMuted: DERIVED_DARK.textMuted,
  /** Ink that sits on a brand fill in dark chrome — measured, not assumed. */
  onPrimary: DERIVED_BRAND.onBrand,
  /**
   * The brand as *text or an icon* on charcoal. Never use the raw brand here:
   * it fails AA on every palette we ship except makrana gold (kesari 3.41:1,
   * teal 3.13, plum 1.42, ink 1.16 on `surface1`). Derived to clear 4.5:1 on
   * the lightest step, so it holds on all four.
   */
  brandOnDark: DERIVED_DARK.brandOnDark,
  onSuccess: DERIVED_SEMANTICS.success.onBase,
  overlayScrim: DERIVED_DARK.overlayScrim,
} as const;

/**
 * Neutral light surfaces — settings, forms, table-like screens.
 *
 * Same derivation as the cream family; kept separate because some screens
 * genuinely want a plain white card rather than warm paper.
 */
export const SURFACE_LIGHT = {
  background: DERIVED_LIGHT.background,
  canvasLowest: DERIVED_LIGHT.canvasLowest,
  surface1: DERIVED_LIGHT.surface1,
  surface2: DERIVED_LIGHT.surface2,
  surface3: DERIVED_LIGHT.surface3,
  frostedGlass: DERIVED_LIGHT.frostedGlass,
  border: DERIVED_LIGHT.border,
  borderStrong: DERIVED_LIGHT.borderStrong,
  borderAlt: DERIVED_LIGHT.borderAlt,
  textPrimary: DERIVED_LIGHT.textPrimary,
  textSecondary: DERIVED_LIGHT.textSecondary,
  textMuted: DERIVED_LIGHT.textMuted,
  onPrimary: DERIVED_BRAND.onBrand,
  onSuccess: DERIVED_SEMANTICS.success.onBase,
  overlayScrim: DERIVED_LIGHT.overlayScrim,
} as const;

/**
 * W29 (PR #85) CREAM surface family — the premium light-cream language of
 * the founder's Product Details reference, now the standard for all
 * customer-facing screens. Merchant/rider surfaces stay dark (SURFACE_DARK).
 */
/**
 * CREAM surface family — the customer app's premium light language.
 *
 * Cream is NOT a fixed off-white: it is the brand hue at very high lightness
 * and low chroma. A gold theme gets warm ivory, an indigo theme gets cool
 * pearl, and both read as paper rather than as a tinted screen. The chip
 * families at the bottom are states, so they come from `SEMANTIC` and do not
 * move with the brand.
 */
export const SURFACE_CREAM = {
  background: DERIVED_CREAM.background,
  heroTop: DERIVED_CREAM.heroTop,
  heroBottom: DERIVED_CREAM.heroBottom,
  canvasLowest: DERIVED_CREAM.canvasLowest,
  surface1: DERIVED_CREAM.surface1,
  surface2: DERIVED_CREAM.surface2,
  surface3: DERIVED_CREAM.surface3,
  cream: DERIVED_CREAM.cream,
  creamDeep: DERIVED_CREAM.creamDeep,
  creamBorder: DERIVED_CREAM.creamBorder,
  border: DERIVED_CREAM.border,
  borderStrong: DERIVED_CREAM.borderStrong,
  textPrimary: DERIVED_CREAM.textPrimary,
  textSecondary: DERIVED_CREAM.textSecondary,
  textMuted: DERIVED_CREAM.textMuted,
  faint: DERIVED_CREAM.faint,
  onPrimary: DERIVED_BRAND.onBrand,
  onSuccess: DERIVED_SEMANTICS.success.onBase,
  selectedBorder: DERIVED_CREAM.selectedBorder,
  selectBorder: DERIVED_CREAM.selectBorder,
  selectText: DERIVED_CREAM.selectText,
  stockGreyText: DERIVED_CREAM.stockGreyText,
  overlayScrim: DERIVED_CREAM.overlayScrim,
  frostedGlass: DERIVED_CREAM.frostedGlass,
  // ── states, not brand ──
  greenChipBg: DERIVED_SEMANTICS.success.surface,
  greenChipText: DERIVED_SEMANTICS.success.textOnSurface,
  offChipBg: DERIVED_SEMANTICS.success.surface,
  offChipText: DERIVED_SEMANTICS.success.textOnSurface,
  amberChipBg: DERIVED_SEMANTICS.warning.surface,
  amberChipText: DERIVED_SEMANTICS.warning.textOnSurface,
  dangerText: DERIVED_SEMANTICS.danger.textOnLight,
} as const;

/**
 * Status colours — read from `SEMANTIC`, never from the brand.
 *
 * A delivered order must look delivered in a teal theme too. The ramp
 * (base / bright / background / text) is generated per semantic colour with
 * contrast enforced for light, tinted and dark backgrounds alike.
 */
export const STATUS_COLORS = deriveStatusColors();

/**
 * The veg / non-veg marks, in the two colours that mean them.
 *
 * These are NOT brand colours and must not follow the theme. The green square and
 * the brown triangle are a convention the Legal Metrology (Packaged Commodities)
 * Rules put on Indian food packaging; a customer reads them the way they read a
 * stop sign. A theme-tinted "green" that a dal-toned palette turns olive is a
 * different mark, so these two live outside `SEMANTIC` and outside `BRAND_COLORS`.
 *
 * Egg draws brown, which is why the third state in the database (`dietary = 'egg'`)
 * still uses `nonVeg` here.
 */
export const DIET_MARK_COLORS = {
  veg: '#1B7A3D',
  nonVeg: '#8C3A1E',
} as const;

export const ORDER_STATUS_TOKENS = {
  pending: {
    color: STATUS_COLORS.warningBright,
    bgDark: STATUS_COLORS.warningBgDark,
    bgLight: STATUS_COLORS.warningBgLight,
  },
  // A paid order awaiting nothing from the shop to act on. Maps from the DB
  // `placed` status so it surfaces in the active feed with an Accept CTA.
  placed: {
    color: STATUS_COLORS.warningBright,
    bgDark: STATUS_COLORS.warningBgDark,
    bgLight: STATUS_COLORS.warningBgLight,
  },
  // Payment not yet captured. The shop must NOT accept these — doing so 403s on
  // `merchant_set_order_status` — so the screen shows an "awaiting payment" state
  // with no CTA instead of a button that fails.
  payment_pending: {
    color: STATUS_COLORS.info,
    bgDark: STATUS_COLORS.infoBgDark,
    bgLight: STATUS_COLORS.infoBgLight,
  },
  accepted: {
    color: STATUS_COLORS.info,
    bgDark: STATUS_COLORS.infoBgDark,
    bgLight: STATUS_COLORS.infoBgLight,
  },
  // "Packing" is a STATE, so it takes the warning ramp — not the brand colour.
  packing: {
    color: STATUS_COLORS.warning,
    bgDark: STATUS_COLORS.warningBgDark,
    bgLight: STATUS_COLORS.warningBgLight,
  },
  dispatched: {
    color: BRAND_COLORS.electricGreen,
    bgDark: STATUS_COLORS.successBgDark,
    bgLight: STATUS_COLORS.successBgLight,
  },
  delivered: {
    color: BRAND_COLORS.electricGreen,
    bgDark: STATUS_COLORS.successBgDark,
    bgLight: STATUS_COLORS.successBgLight,
  },
  cancelled: {
    color: STATUS_COLORS.errorBright,
    bgDark: STATUS_COLORS.errorBgDark,
    bgLight: STATUS_COLORS.errorBgLight,
  },
} as const;

export const FONT_FAMILIES = {
  display: 'PlusJakartaSans',
  body: 'Inter',
  mono: 'JetBrainsMono',
} as const;

/**
 * ── DEVANAGARI IS NOT "HINDI IN AN ENGLISH FONT" ───────────────────────────
 *
 * Our app is Hinglish: "Tata Salt 1 kg" and "आटा, दूध, सब्ज़ी" share a screen.
 * A Latin face renders Devanagari by falling back to the system font mid-line,
 * which is why so many Indian apps look like two apps stitched together.
 *
 * The fix is one companion family with matched Latin glyphs. The research is
 * consistent about which ones: **Mukta** (Ek Type, humanist Devanagari + Latin,
 * designed as a pair), Noto Sans Devanagari (universal coverage), Hind (clean
 * UI), Baloo 2 (friendly display — festivals, mascot, onboarding).
 *
 * Matras need vertical room, so the Devanagari floor is higher than the Latin
 * one: 17px for body (comfortable) and 12px for a caption — never the 11px
 * Latin floor, where conjuncts like क्ष and त्र live or die. Load only the
 * weights actually used: Devanagari files are several times larger than Latin
 * and this app ships on 4G.
 *
 * Blocked on files: the `.ttf`/`.woff2` are not in the repo yet (licence +
 * bundling). The tokens below are what the app should ask for the day they are.
 */
export const DEVANAGARI_TYPE = {
  /** Companion family for anything with Devanagari script. */
  family: 'Mukta',
  /** Latin companions that pair with it, display first. */
  latinCompanions: ['PlusJakartaSans', 'Inter'],
  /** Display face for festive/onboarding moments. */
  displayFamily: 'Baloo2',
  /** Universal fallback if Mukta is not bundled. */
  universalFallback: 'NotoSansDevanagari',
  /** Minimum comfortable body size for Devanagari (Latin floor is 11). */
  minBodyPx: 17,
  /** Minimum caption size; below this the matras close up. */
  minCaptionPx: 12,
  /** Devanagari needs more leading than Latin at the same size. */
  lineHeightRatio: 1.55,
} as const;

/**
 * Typography scale with strict 11px minimum floor for accessibility.
 */
export const TYPOGRAPHY = {
  displayLg: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
  },
  headlineLg: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
  },
  headlineMd: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700' as const,
    letterSpacing: -0.2,
  },
  titleMd: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600' as const,
    letterSpacing: 0,
  },
  bodyLg: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400' as const,
    letterSpacing: 0,
  },
  bodyMd: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400' as const,
    letterSpacing: 0,
  },
  bodySm: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400' as const,
    letterSpacing: 0.1,
  },
  labelLg: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700' as const,
    letterSpacing: 0.2,
  },
  labelMd: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700' as const,
    letterSpacing: 0.3,
  },
  captionMin: {
    fontFamily: FONT_FAMILIES.display,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600' as const,
    letterSpacing: 0.4,
  },
} as const;

export const SPACING = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  gutter: 12,
  screenPadding: 16,
  cardPadding: 14,
  sectionGap: 20,
} as const;

export const RADII = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

/**
 * Mandatory 44dp+ touch target constants (fixes 98/190 undersized Stitch targets).
 */
export const TOUCH_TARGETS = {
  minSize: 44,
  recommendedSize: 48,
  primaryCtaHeight: 52,
  riderActionHeight: 56,
  iconButtonSize: 44,
  chipMinHeight: 44,
  tabBarHeight: 64,
  hitSlopDefault: { top: 8, bottom: 8, left: 8, right: 8 },
} as const;

export const ELEVATION = {
  none: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  sm: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  md: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 8,
  },
} as const;

export const Z_INDEX = {
  base: 0,
  stickyHeader: 10,
  floatingCart: 20,
  tabBar: 30,
  modal: 40,
  toast: 50,
  emergencySos: 60,
} as const;

/**
 * Brand gradients.
 *
 * `gold` / `goldWarm` / `goldHalo` are historical key names; they resolve to the
 * current brand, so an indigo app gets indigo gradients from the same keys.
 * `charcoal` and `green` stay fixed because they are surfaces and success
 * states, not brand. The stops come from `deriveGradients` in `theme.ts`.
 */
export const BRAND_GRADIENTS = {
  gold: DERIVED_GRADIENTS.brand,
  goldWarm: DERIVED_GRADIENTS.brandWarm,
  charcoal: DERIVED_GRADIENTS.charcoal,
  goldHalo: DERIVED_GRADIENTS.brandHalo,
  green: DERIVED_GRADIENTS.green,
} as const;

/** Shadows tinted with the brand colour, derived like everything else. */
export const GLOW = {
  gold: DERIVED_GLOW.brand,
  goldSoft: DERIVED_GLOW.brandSoft,
  green: DERIVED_GLOW.green,
  dark: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 12,
  },
} as const;

export const MOTION = {
  fast: 120,
  base: 180,
  smooth: 260,
  slow: 420,
  // W29 (PR #85): UI-thread springs for subtle micro-interactions
  spring: { damping: 18, stiffness: 220, mass: 0.9 },
  springSnappy: { damping: 24, stiffness: 380, mass: 0.8 },
} as const;

/** Emoji-based product art map for lightweight premium product tiles. */
export const PRODUCT_ART: Record<string, string> = {
  tomato: '🍅',
  banana: '🍌',
  rice: '🌾',
  milk: '🥛',
  onion: '🧅',
  potato: '🥔',
  apple: '🍎',
  bread: '🍞',
  egg: '🥚',
  oil: '🛢️',
  atta: '🌾',
  tea: '🍵',
  sugar: '🍬',
  snack: '🍿',
  cold_drink: '🥤',
  vegetable: '🥬',
  fruit: '🍎',
  dairy: '🧈',
  grocery: '🛒',
  home_care: '🧴',
} as const;

/**
 * Produce glyphs, checked before the generic table above.
 *
 * Why this exists: `PRODUCT_ART` was written for a packaged kirana — tomato,
 * onion, potato, rice, milk. Migration 099 stocked the godown with 33 produce
 * lines (bhindi, lauki, karela, palak, methi, chikoo, nariyal …) and not one of
 * them is a key in that table, so every card whose photograph has not landed yet
 * rendered the shopping-cart glyph. A cart is not a vegetable.
 *
 * Ordered: the first needle that appears in the name wins, so put the specific
 * item before the family word it contains.
 */
const PRODUCE_ART: readonly [readonly string[], string][] = [
  [['bhindi', 'okra'], '🥒'],
  [['baingan', 'brinjal', 'eggplant'], '🍆'],
  [['karela', 'bitter gourd'], '🥒'],
  [['lauki', 'bottle gourd', 'tinda', 'cucumber', 'kheera'], '🥒'],
  [['kaddu', 'pumpkin'], '🎃'],
  [['gajar', 'carrot'], '🥕'],
  [['chukandar', 'beetroot'], '🍠'],
  [['shakarkandi', 'sweet potato', 'arbi', 'taro'], '🍠'],
  [['mooli', 'radish', 'cabbage', 'patta gobhi', 'gobhi', 'cauliflower'], '🥬'],
  [['palak', 'spinach', 'methi', 'fenugreek', 'dhaniya', 'coriander', 'sangri'], '🌿'],
  [['matar', 'peas', 'guar', 'kachri'], '🫛'],
  [['capsicum', 'shimla mirch'], '🫑'],
  [['mirch', 'chilli', 'chili'], '🌶️'],
  [['adrak', 'ginger', 'lehsun', 'garlic'], '🧄'],
  [['nariyal', 'coconut'], '🥥'],
  [['chikoo', 'sitaphal', 'custard apple', 'sharifa'], '🍈'],
  [['nashpati', 'pear'], '🍐'],
  [['amla', 'gooseberry'], '🍏'],
  [['mosambi', 'sweet lime', 'santra', 'orange'], '🍋'],
];

/**
 * Words that mean "this is a shelf good, not a whole produce item". Checked
 * before the produce table for the same reason `NOT_WHOLE_PRODUCE` exists in
 * `freshArtIndex`: coconut oil must keep the oil drum, and ginger tea must not
 * become a knob of ginger.
 */
const NOT_WHOLE_PRODUCE_ART = [
  'oil',
  'tel',
  'powder',
  'paste',
  'water',
  'juice',
  'tea',
  'chai',
  'chips',
  'pickle',
  'achar',
  'masala',
  'sauce',
  'candy',
  'namkeen',
  'seed',
];

export function pickProductArt(name: string): string {
  const lower = name.toLowerCase();
  /* Checked before the table: "Cadbury Dairy Milk Chocolate" must be a bar, not a
   * glass of milk — the brand name contains a generic shelf word. */
  if (lower.includes('chocolate') || lower.includes('cocoa')) return '🍫';
  if (!NOT_WHOLE_PRODUCE_ART.some((word) => lower.includes(word))) {
    for (const [needles, glyph] of PRODUCE_ART) {
      if (needles.some((needle) => lower.includes(needle))) return glyph;
    }
  }
  for (const key of Object.keys(PRODUCT_ART)) {
    if (lower.includes(key)) return PRODUCT_ART[key];
  }
  if (lower.includes('paneer') || lower.includes('cheese')) return '🧀';
  /*
   * The staples that used to fall through to the shopping cart.
   *
   * A card for "Amul Butter" showed 🛒 — the same glyph as "Grocery" — so a shelf
   * with no photograph yet said nothing about what was on it. These are the words
   * the Makrana catalogue actually uses.
   */
  if (lower.includes('butter') || lower.includes('makhan')) return '🧈';
  if (lower.includes('honey') || lower.includes('shahad')) return '🍯';
  if (lower.includes('toothpaste') || lower.includes('tooth') || lower.includes('brush'))
    return '🪥';
  if (lower.includes('besan') || lower.includes('maida') || lower.includes('sooji')) return '🌾';
  if (lower.includes('dal') || lower.includes('daal') || lower.includes('lentil')) return '🫘';
  if (lower.includes('curd') || lower.includes('dahi')) return '🥛';
  if (lower.includes('chilli') || lower.includes('mirch')) return '🌶️';
  if (lower.includes('salt')) return '🧂';
  if (lower.includes('biscuit') || lower.includes('parle')) return '🍪';
  if (lower.includes('maggi') || lower.includes('noodle')) return '🍜';
  if (lower.includes('soap') || lower.includes('surf') || lower.includes('detergent')) return '🧼';
  if (lower.includes('shampoo')) return '🧴';
  if (lower.includes('ghee')) return '🧈';
  return '🛒';
}

/**
 * ── THE PREMIUM LAYER ──────────────────────────────────────────────────────
 *
 * Re-exported from `premium.ts` so a screen imports one module, not two. It
 * carries the rules that make the difference between "works" and "looks paid
 * for": accent budget, radius by role, two-layer card shadows, tabular prices,
 * skeleton timings, press/stagger choreography. Enforced by
 * `apps/mobile/__tests__/design-scale-ratchet.test.ts`.
 */
export {
  ACCENT_BUDGET,
  brandAlpha,
  CARD,
  CHOREO,
  GRID,
  HAIRLINE,
  IMAGE,
  INK,
  NUMERIC,
  PREMIUM_RULES,
  RADIUS_ROLE,
  RADIUS_SCALE,
  RHYTHM,
  SKELETON,
  SURFACE_BUDGET,
  TYPE_FLOOR,
  TYPE_STEPS_PER_SCREEN,
  type CardRecipe,
  type ShadowLayer,
} from './premium.ts';

/**
 * ── THE MOTION CONTRACT ────────────────────────────────────────────────────
 *
 * Which movement belongs to which interaction, on a 60 fps budget: durations,
 * cubic-bezier curves, interruptible springs, the fourteen recipes that cover
 * the app, and what each one degrades to under "reduce motion".
 */
export {
  DURATION,
  EASING,
  FRAME,
  MOTION_RULES,
  PRESS,
  RECIPES,
  SPRING,
  underReducedMotion,
  type Gesture,
  type MotionRecipe,
  type Pattern,
  type ReducedMotion,
} from './motion.ts';

/**
 * The whole design system in one object.
 *
 * `brand` / `dark` / `light` are the historical names and still work. New code
 * should reach for `semantics` (states) and `cream` (the customer surface)
 * instead of a hex, and for `brand.brand` instead of `goldenYellow`.
 */
export const THEME = {
  brand: BRAND_COLORS,
  dark: SURFACE_DARK,
  light: SURFACE_LIGHT,
  cream: SURFACE_CREAM,
  /** State colours as complete ramps: base, surface, border, ink per context. */
  semantics: DERIVED_SEMANTICS,
  status: STATUS_COLORS,
  orderStatus: ORDER_STATUS_TOKENS,
  fonts: FONT_FAMILIES,
  devanagari: DEVANAGARI_TYPE,
  typography: TYPOGRAPHY,
  spacing: SPACING,
  radii: RADII,
  touchTargets: TOUCH_TARGETS,
  elevation: ELEVATION,
  zIndex: Z_INDEX,
  gradients: BRAND_GRADIENTS,
  glow: GLOW,
  motion: MOTION,
  productArt: PRODUCT_ART,
  /** The premium layer: cards, ink, skeleton, choreography, rhythm. */
  premium: {
    card: CARD,
    ink: INK,
    radiiByRole: RADIUS_ROLE,
    radiusScale: RADIUS_SCALE,
    numeric: NUMERIC,
    skeleton: SKELETON,
    choreography: CHOREO,
    image: IMAGE,
    rhythm: RHYTHM,
    grid: GRID,
    typeFloor: TYPE_FLOOR,
    accentBudget: ACCENT_BUDGET,
    surfaceBudget: SURFACE_BUDGET,
    motionRecipes: RECIPES,
    springs: SPRING,
    durations: DURATION,
    easings: EASING,
  },
} as const;

export type ZaffTheme = typeof THEME;

/**
 * ── THE PREFERRED IMPORT ────────────────────────────────────────────────────
 *
 * ```ts
 * import { APP_THEME } from '@zaff-it/shared/tokens';
 *
 * APP_THEME.brand.brand          // the brand colour
 * APP_THEME.brand.onBrand        // ink that is guaranteed readable on it
 * APP_THEME.semantics.success    // { base, surface, textOnSurface, … }
 * APP_THEME.cream.background     // customer page
 * APP_THEME.dark.surface1        // merchant/rider card
 * ```
 *
 * Same object as `THEME`, under a name that does not imply "the old tokens".
 */
export const APP_THEME = THEME;

/** The one brand colour everything is derived from — for debugging/telemetry. */
export const ACTIVE_BRAND = PALETTE.brand;

/** Re-exported so screens can talk about states without importing palette. */
export { SEMANTIC };
export type ColorSchemeMode = 'dark' | 'light';

/**
 * Elevation system v1.1 — consistent depth across all surfaces.
 * Use with the matching mode; android elevation mirrors iOS shadow feel.
 */
export const DEPTH = {
  cardDark: {
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardLight: {
    shadowColor: 'rgba(15, 23, 42, 0.14)',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  floatDark: {
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  floatLight: {
    shadowColor: 'rgba(15, 23, 42, 0.20)',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;
