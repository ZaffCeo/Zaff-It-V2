/**
 * ZAFF-IT Design System Tokens v1.0
 * Unified across Customer, Merchant, Rider, and Admin surfaces.
 * Enforces WCAG AA contrast, 4px spacing grid, >=11px typography floor, and >=44dp touch targets.
 */

export const BRAND_COLORS = {
  charcoalBlack: '#121416',
  goldenYellow: '#FFC703',
  goldenYellowHover: '#FFD633',
  goldenYellowPressed: '#E0AE00',
  goldenYellowGlow: 'rgba(255, 199, 3, 0.16)',
  electricGreen: '#0C831F',
  electricGreenLight: '#10B981',
  electricGreenSurface: 'rgba(12, 131, 31, 0.14)',
  pureWhite: '#FFFFFF',
  softWhite: '#F8F9FA',
  // v1.1 premium polish (additive)
  goldSoft: '#FFF7DB',
  goldBorder: 'rgba(255, 199, 3, 0.50)',
  inkDeep: '#0B0C0E',
  // W29 (PR #85) founder palette — Product Details reference + master design system
  cream: '#FFF9E9',
  softBg: '#F5F5F3',
  successGreen: '#218653',
  // W31 (audit) — semantic aliases for previously hardcoded hex in customer screens
  goldPressedText: '#8A6D00', // ink-gold text on goldSoft/goldenYellow fills (AA)
  goldInkDeep: '#4A3A08', // deepest gold ink (coupon fine print)
  goldSoftStrong: '#FFE9A8', // stronger gold fill (selected chips, ETA bg)
  goldenYellowLight: '#FFD34D', // gradient partner of goldenYellow
  slateMuted: '#8A94A6', // neutral gray-blue caption text
  greenInk: '#0E2A16', // deep green fill ink
  coralRed: '#FF6B6B', // soft danger accent (payment failure states)
} as const;

export const SURFACE_DARK = {
  background: '#121416',
  canvasLowest: '#0B0C0E',
  surface1: '#181A1E',
  surface2: '#202328',
  surface3: '#292D33',
  frostedGlass: 'rgba(24, 26, 30, 0.82)',
  border: 'rgba(255, 255, 255, 0.10)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',
  textPrimary: '#F8F9FA',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8', // >= 4.5:1 on #121416
  onPrimary: '#121416', // Charcoal ink on Golden Yellow (>= 11.4:1 contrast)
  onSuccess: '#FFFFFF', // White ink on Electric Green #0C831F (>= 4.8:1 contrast)
  // v1.1 premium polish (additive)
  borderAlt: 'rgba(255, 255, 255, 0.06)',
  overlayScrim: 'rgba(8, 9, 11, 0.62)',
} as const;

export const SURFACE_LIGHT = {
  background: '#F8F9FA',
  canvasLowest: '#FFFFFF',
  surface1: '#FFFFFF',
  surface2: '#F1F3F5',
  surface3: '#E9ECEF',
  frostedGlass: 'rgba(255, 255, 255, 0.88)',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  textPrimary: '#121416',
  textSecondary: '#334155',
  textMuted: '#475569', // >= 7.0:1 on #F8F9FA
  onPrimary: '#121416',
  onSuccess: '#FFFFFF',
  // v1.1 premium polish (additive)
  borderAlt: '#EEF1F5',
  overlayScrim: 'rgba(15, 17, 19, 0.50)',
} as const;

/**
 * W29 (PR #85) CREAM surface family — the premium light-cream language of
 * the founder's Product Details reference, now the standard for all
 * customer-facing screens. Merchant/rider surfaces stay dark (SURFACE_DARK).
 */
export const SURFACE_CREAM = {
  background: '#FBF8F1', // page body (warm off-white)
  heroTop: '#F3EADA', // hero gradient top
  heroBottom: '#FBF7EE', // hero gradient bottom
  canvasLowest: '#FFFFFF',
  surface1: '#FFFFFF', // cards
  surface2: '#F1F2F4', // subtle fills (stock-grey chips)
  surface3: '#E9ECEF', // stronger fill (pressed/segmented)
  cream: '#FFF9E9', // warm cream chips / selected cards
  creamDeep: '#FDF3D7', // icon cream circles
  creamBorder: '#F2E9CF',
  border: '#EFE9DC',
  borderStrong: '#E2DFD8',
  textPrimary: '#1F2937', // ink
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  faint: '#9CA3AF',
  onPrimary: '#121416', // charcoal ink on gold
  onSuccess: '#FFFFFF',
  selectedBorder: '#EFC94C', // gold selection ring
  selectBorder: '#F2C94C',
  selectText: '#B98900',
  greenChipBg: '#E9F7EC',
  greenChipText: '#2E7D32',
  offChipBg: '#DCFCE7',
  offChipText: '#15803D',
  amberChipBg: '#FFF4D9',
  amberChipText: '#C2410C',
  dangerText: '#B91C1C',
  stockGreyText: '#6B7280',
  overlayScrim: 'rgba(15, 17, 19, 0.50)',
  frostedGlass: 'rgba(255, 255, 255, 0.92)',
} as const;


/**
 * v1.3 — CONTRAST-SAFE TEXT LAYER
 *
 * Golden Yellow (#FFC703) is a FILL colour, not an ink: on white it measures
 * ~1.7:1, i.e. unreadable. Text that is "gold" therefore has two different
 * correct values depending on the surface behind it:
 *   - light / cream surfaces → TEXT_ON_LIGHT.gold   (#8A6D00, ≈5.2:1 on #FFFFFF)
 *   - dark surfaces          → TEXT_ON_DARK.gold    (#FFC703, ≈10.3:1 on #121416)
 * Never use BRAND_COLORS.goldenYellow as a text `color` on a cream or white
 * surface — use TEXT_ON_LIGHT.gold.
 */
export const TEXT_ON_LIGHT = {
  gold: '#8A6D00',
  goldStrong: '#6B5400',
  muted: '#6B7280',
} as const;

export const TEXT_ON_DARK = {
  gold: '#FFC703',
  muted: '#94A3B8',
} as const;

/**
 * Typography accessibility floor. Anything smaller than 11px fails the
 * system's own AA rule and is unreadable on a 360dp Android screen in
 * sunlight — the Zaff-It primary context.
 */
export const TYPE_FLOOR = 11;

/** Clamp an arbitrary size to the accessibility floor. */
export function typeFloor(size: number): number {
  return size < TYPE_FLOOR ? TYPE_FLOOR : size;
}

/**
 * Section rhythm — one source of truth for how headings and their content
 * sit on a page. Before this, every screen invented its own gap, which is
 * why the home screen's hierarchy read as flat.
 *   primary   → the 2-4 sections that carry the screen's job
 *   secondary → supporting rails (Buy again, Coming soon, etc.)
 *   meta      → eyebrow labels / grouping captions
 */
export const SECTION = {
  gap: 24,
  headerToContent: 10,
  titlePrimary: 19,
  titleSecondary: 15,
  titleMeta: 12,
} as const;

/** Focus / press affordance for keyboard + switch-control users. */
export const FOCUS = {
  ringColor: 'rgba(255, 199, 3, 0.55)',
  ringWidth: 2,
  ringOffset: 2,
} as const;

export const STATUS_COLORS = {
  success: '#0C831F',
  successBright: '#16A34A',
  successBgDark: 'rgba(12, 131, 31, 0.18)',
  successBgLight: '#DCFCE7',
  successTextLight: '#0A6919',

  warning: '#D97706',
  warningBright: '#F59E0B',
  warningBgDark: 'rgba(245, 158, 11, 0.18)',
  warningBgLight: '#FEF3C7',
  warningTextLight: '#92400E',

  error: '#DC2626',
  errorBright: '#EF4444',
  errorBgDark: 'rgba(220, 38, 38, 0.18)',
  errorBgLight: '#FEE2E2',
  errorTextLight: '#991B1B',

  info: '#2563EB',
  infoBgDark: 'rgba(37, 99, 235, 0.18)',
  infoBgLight: '#DBEAFE',
  infoTextLight: '#1E40AF',
} as const;

export const ORDER_STATUS_TOKENS = {
  pending: { color: STATUS_COLORS.warningBright, bgDark: STATUS_COLORS.warningBgDark, bgLight: STATUS_COLORS.warningBgLight },
  accepted: { color: STATUS_COLORS.info, bgDark: STATUS_COLORS.infoBgDark, bgLight: STATUS_COLORS.infoBgLight },
  packing: { color: BRAND_COLORS.goldenYellow, bgDark: BRAND_COLORS.goldenYellowGlow, bgLight: '#FEF9C3' },
  dispatched: { color: BRAND_COLORS.electricGreen, bgDark: STATUS_COLORS.successBgDark, bgLight: STATUS_COLORS.successBgLight },
  delivered: { color: BRAND_COLORS.electricGreen, bgDark: STATUS_COLORS.successBgDark, bgLight: STATUS_COLORS.successBgLight },
  cancelled: { color: STATUS_COLORS.errorBright, bgDark: STATUS_COLORS.errorBgDark, bgLight: STATUS_COLORS.errorBgLight },
} as const;

export const FONT_FAMILIES = {
  display: 'PlusJakartaSans',
  body: 'Inter',
  mono: 'JetBrainsMono',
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
 * v2 Premium Brand Extensions
 * Golden gradient palettes, glow shadows, and motion timing used across
 * the premium 2026 visual refresh (splash, tab bar, promo surfaces, CTAs).
 */
export const BRAND_GRADIENTS = {
  /** Signature golden CTA gradient (light → deep gold) */
  gold: ['#FFD633', '#FFC703', '#F2B705'] as const,
  /** Warm cream → gold for promo banners / Ask Zaffy card */
  goldWarm: ['#FFF3C4', '#FFD633'] as const,
  /** Deep charcoal → pure black for dark hero surfaces */
  charcoal: ['#1A1D21', '#0B0C0E'] as const,
  /** Golden glow halo for splash / dark headers */
  goldHalo: ['#2A2308', '#121416'] as const,
  /** Emerald gradient for success / online states */
  green: ['#16A34A', '#0C831F'] as const,
} as const;

export const GLOW = {
  gold: {
    shadowColor: '#FFC703',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.38,
    shadowRadius: 16,
    elevation: 10,
  },
  goldSoft: {
    shadowColor: '#FFC703',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 6,
  },
  green: {
    shadowColor: '#0C831F',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.30,
    shadowRadius: 12,
    elevation: 8,
  },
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
  tomato: '🍅', banana: '🍌', rice: '🌾', milk: '🥛', onion: '🧅',
  potato: '🥔', apple: '🍎', bread: '🍞', egg: '🥚', oil: '🛢️',
  atta: '🌾', tea: '🍵', sugar: '🧂', snack: '🍿', cold_drink: '🥤',
  vegetable: '🥬', fruit: '🍎', dairy: '🧈', grocery: '🛒', home_care: '🧴',
} as const;

export function pickProductArt(name: string): string {
  const lower = name.toLowerCase();
  for (const key of Object.keys(PRODUCT_ART)) {
    if (lower.includes(key)) return PRODUCT_ART[key];
  }
  if (lower.includes('paneer') || lower.includes('cheese')) return '🧈';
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

export const THEME = {
  brand: BRAND_COLORS,
  dark: SURFACE_DARK,
  light: SURFACE_LIGHT,
  status: STATUS_COLORS,
  orderStatus: ORDER_STATUS_TOKENS,
  fonts: FONT_FAMILIES,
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
  textOnLight: TEXT_ON_LIGHT,
  textOnDark: TEXT_ON_DARK,
  section: SECTION,
  typeFloor: TYPE_FLOOR,
  focus: FOCUS,
} as const;

export type ZaffTheme = typeof THEME;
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
    shadowOpacity: 0.10,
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
