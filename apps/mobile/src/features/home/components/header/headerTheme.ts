/**
 * The home header's visual language — warm gold over glass, in two schemes.
 *
 * ## Where this comes from
 *
 * The founder's reference: a champagne-gold ambient wash at the top of the screen
 * that dissolves into the page, a frosted brand row, and a frosted address bar with
 * a soft-gold speed badge. The search capsule below it is a *different* system (the
 * aurora) and is deliberately untouched — the header is warm, the search is cool
 * lavender-to-rose, and they meet at a 12dp seam. That is the hybrid in the brief.
 *
 * ## Why every colour is here and not in the component
 *
 * `scripts/check-structure.mjs` caps colour literals per file, and a header with
 * five components would otherwise need five budget entries. More importantly: the
 * dark variant is a second set of the same twelve decisions, and keeping the two
 * palettes in one object is the only way to see that they stay in step. Components
 * take the palette as a prop and never name a colour.
 *
 * ## The dark scheme
 *
 * Obsidian velvet with a warm gold sheen — the same gold, on a cool near-black, not
 * on a brown. It is wired and tested but only used when the customer app itself is
 * in dark mode; painting one dark header over a cream feed would look like a bug,
 * so the scheme follows `useAppStore().colorScheme` and the rest of the app has to
 * agree before this is visible.
 */
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

export interface HeaderPalette {
  /** Ambient wash at the very top: [top, mid, transparent]. */
  ambient: readonly [string, string, string];
  /** A warm pool of light behind the brand row, right of centre. */
  glow: string;
  /** Frosted capsule fill for the coin pill, the avatar and the address bar. */
  glass: string;
  /** The hairline that keeps a frosted pill from melting into the wash. */
  hairline: string;
  /**
   * Card background for the dropdown.
   *
   * Solid, not frosted. There is no backdrop-blur engine in this app (the dock's
   * `BlurView` was removed on purpose), so a translucent menu does not sample the
   * page behind it — it *shows* it: the search capsule's rim and the pill row read
   * through the card as ghost text, which looks like a paint bug rather than glass.
   * Measured on a 390dp screenshot before changing it.
   */
  menu: string;
  /** Border of the dropdown. */
  menuEdge: string;
  /** The dropdown's elevation. */
  menuShadow: string;
  /** Primary ink. */
  ink: string;
  /** "Deliver to" and other quiet type. */
  inkMuted: string;
  /** Chevrons and secondary glyphs. */
  inkFaint: string;
  /** The location pin — gold on both schemes. */
  pin: string;
  /** Ink for a real problem (outside the delivery zone). Amber, not red: it is a
   *  limit of ours, not an error the customer made. */
  warnInk: string;
  /** Speed badge fill and its ink. */
  etaFill: string;
  etaInk: string;
  /** Selected address tick. */
  tick: string;
  /** Pressed state for a frosted pill. */
  pressed: string;
}

export const HEADER_LIGHT: HeaderPalette = {
  /* Champagne: #FDF8EB at the status bar, cooling to #FAF6EC, then gone before the
     search capsule starts. Three stops because a two-stop wash has a visible line
     where it ends. */
  /* Warm palette: the wash is the page's own bone, not champagne. A gold
     ambient over an alabaster page reads as a yellow band, not as light. */
  ambient: ['#F6F3EF', '#F1EEEA', 'rgba(241,238,234,0)'],
  glow: 'rgba(199,179,162,0.30)',
  glass: 'rgba(255,255,255,0.72)',
  hairline: 'rgba(199,179,162,0.35)',
  menu: '#FFFFFF',
  menuEdge: 'rgba(199,179,162,0.45)',
  menuShadow: 'rgba(74,53,12,0.20)',
  ink: BRAND_COLORS.charcoalBlack,
  inkMuted: 'rgba(24,22,18,0.52)',
  inkFaint: 'rgba(24,22,18,0.42)',
  pin: BRAND_COLORS.goldInkDeep,
  warnInk: '#B45309',
  etaFill: 'rgba(255,214,120,0.34)',
  etaInk: '#7A5300',
  tick: BRAND_COLORS.goldInkDeep,
  pressed: 'rgba(255,255,255,0.55)',
};

export const HEADER_DARK: HeaderPalette = {
  /* Obsidian velvet: #14120F is a near-black with the gold hue still in it, so the
     warm sheen above it reads as the same material rather than as a spotlight. */
  ambient: ['#1C1710', '#14120F', 'rgba(20,18,15,0)'],
  glow: 'rgba(255,205,120,0.16)',
  glass: 'rgba(255,255,255,0.07)',
  hairline: 'rgba(255,214,140,0.14)',
  menu: '#1E1A14',
  menuEdge: 'rgba(255,214,140,0.18)',
  menuShadow: 'rgba(0,0,0,0.55)',
  ink: '#F7F2E6',
  inkMuted: 'rgba(247,242,230,0.60)',
  inkFaint: 'rgba(247,242,230,0.44)',
  pin: BRAND_COLORS.goldenYellow,
  warnInk: '#FBBF24',
  etaFill: 'rgba(255,205,120,0.18)',
  etaInk: '#FFD98A',
  tick: BRAND_COLORS.goldenYellow,
  pressed: 'rgba(255,255,255,0.12)',
};

/**
 * The 8dp grid, plus the few sizes the reference fixes.
 *
 * Everything the eye reads as a rhythm comes from here: `ROW_GAP` between brand row
 * and address bar, `ITEM_GAP` between the coin pill and the avatar, and the two
 * radii that make the bar and the menu feel like one object.
 */
export const HEADER_METRICS = {
  /** Status-bar breathing room above the brand row. */
  topPad: 8,
  /** Brand row and address bar, 8dp grid. */
  brandRowHeight: 44,
  rowGap: 10,
  itemGap: 8,
  /** Horizontal inset — matches the feed's screen padding so nothing juts out. */
  inset: 16,
  /** The address bar. 44dp is the reference's floor and the touch minimum. */
  barHeight: 46,
  barRadius: 16,
  /** The coin pill and the avatar. */
  coinHeight: 34,
  coinRadius: 17,
  coinMark: 22,
  avatar: 40,
  /** The dropdown. */
  menuRadius: 18,
  menuRow: 46,
  /** Ambient wash height: covers both rows, gone before the search capsule. */
  ambientHeight: 148,
  /** Speed badge. */
  etaRadius: 10,
} as const;

export const HEADER_TYPE = {
  addressLabel: { fontSize: 10, fontWeight: '700' as const, letterSpacing: 0.4 },
  addressValue: { fontSize: 13.5, fontWeight: '800' as const, letterSpacing: -0.1 },
  balance: { fontSize: 14, fontWeight: '800' as const, letterSpacing: 0.1 },
  eta: { fontSize: 11, fontWeight: '800' as const, letterSpacing: 0.2 },
  menuRow: { fontSize: 13.5, fontWeight: '600' as const },
  menuSection: { fontSize: 10, fontWeight: '800' as const, letterSpacing: 0.6 },
} as const;
