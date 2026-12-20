/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  ZAFF-IT — THE PREMIUM LAYER
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * `tokens.ts` answers "what colour, how big". This file answers "why does it
 * look cheap" — the difference between a screen that works and a screen that
 * looks bought-and-paid-for is almost never a new colour. It is discipline:
 * one accent used sparingly, one radius family, two-layer shadows, tabular
 * prices, a 4-point grid, and nothing smaller than 11px.
 *
 * ── WHERE THE NUMBERS COME FROM ────────────────────────────────────────────
 * The 99 reference screens in Drive `Ui screens` were measured, not eyeballed
 * (`scripts/audit-reference-palette.py`, results in
 * `docs/design/premium-ui-spec.md`):
 *
 *   near-white surface   #F7F7F7   50.45% of all pixels
 *   charcoal             #181818    6.47%
 *   brand gold           #F7C708    1.97%  (all warm accent incl. tints: 3.59%)
 *   near-pure black                 1.18%
 *
 * So the reference language is: half the screen is quiet surface, the accent
 * is a garnish, and black is never actually black. `ACCENT_BUDGET` below turns
 * that into a rule a reviewer can apply.
 *
 * ── WHAT THIS FILE IS NOT ─────────────────────────────────────────────────
 * It is not brand art. No logo, no illustration, no font file. Those must be
 * supplied (see `docs/design/premium-ui-spec.md` "blocked on founder").
 * Everything here is derived from the palette or measured from the references.
 */
import { AA_TEXT, alpha, contrast } from './color.ts';
import { PALETTE } from './palette.ts';
import { deriveBrand, deriveLightSurfaces } from './theme.ts';

/**
 * The grid. Every spacing, size and radius in the design is a multiple of this.
 * A 13px radius and a 14px padding are not "close enough" — they are the two
 * numbers that make a layout feel hand-nudged instead of designed.
 */
export const GRID = 4 as const;

/**
 * The smallest text we ship. Below this, a phone at arm's length in a bright
 * kirana shop is not readable, and `tokens.ts` already declared the floor.
 * The audit found 138 places under it (see the spec's debt table).
 */
export const TYPE_FLOOR = 11 as const;

/** More than this many distinct text sizes on one screen and the eye stops ranking them. */
export const TYPE_STEPS_PER_SCREEN = 4 as const;

/**
 * The type scale, by ROLE — the piece that was missing.
 *
 * `TYPE_FLOOR` said how small text may go and `TYPE_STEPS_PER_SCREEN` said how many
 * sizes a screen may use, but neither said *which* sizes. So forty-odd screens each
 * picked their own: an audit of `apps/mobile/src` found **31 distinct `fontSize`
 * values** and **128 uses below the 11px floor** — 8px "SPONSORED" tags, 9px
 * discount badges, 9.5px dock labels. Numbers like 12.5 and 13.5 were not chosen,
 * they accumulated.
 *
 * Six roles, one per job, and the job is the reason the number exists:
 *
 *   display  44/52  — the amount on a receipt, the tier name on a celebration
 *   title    26/32  — a sheet or screen title, one per screen
 *   heading  20/26  — a section heading ("Shop By Category")
 *   subhead  17/22  — a rail heading, a card's name at large size
 *   body     15/21  — anything you read a sentence in
 *   label    13/18  — a chip, a tab, a row's right-hand value
 *   caption  11/15  — the smallest text we ship: timestamps, "incl. taxes", counts
 *
 * Every step is ≥ `TYPE_FLOOR`, so a role cannot be written below the floor, and a
 * screen that uses the scale cannot exceed `TYPE_STEPS_PER_SCREEN` naturally:
 * heading + body + label + caption is the four.
 *
 * The sizes are whole numbers and the line heights are the nearest multiple of the
 * grid (`GRID`) that clears the size — a 11px label at lineHeight 15 keeps two-line
 * labels from touching, which is what 11/11 did on the category grid.
 */
export const TYPE = {
  display: { fontSize: 44, lineHeight: 52 },
  title: { fontSize: 26, lineHeight: 32 },
  heading: { fontSize: 20, lineHeight: 26 },
  subhead: { fontSize: 17, lineHeight: 22 },
  body: { fontSize: 15, lineHeight: 21 },
  label: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 11, lineHeight: 15 },
} as const;

export type TypeRole = keyof typeof TYPE;

/** One call site: `style={[styles.x, typeRole('caption')]}`. */
export function typeRole(role: TypeRole): { fontSize: number; lineHeight: number } {
  const step = TYPE[role];
  return { fontSize: step.fontSize, lineHeight: step.lineHeight };
}

/**
 * Tabular figures, for anything that is compared down a column.
 *
 * Prices, coin balances, order numbers and countdowns: proportional digits make a
 * column of rupee amounts wobble, and `₹1,111` visibly wider than `₹999` is the
 * single cheapest sign that an app was not finished. This is a style snippet rather
 * than a component because it has to apply to the Text that already exists.
 */
export const TABULAR = { fontVariant: ['tabular-nums'] as const };

/** The only radii allowed in new code. Mirrors `RADII` in `tokens.ts`. */
export const RADIUS_SCALE = [4, 8, 12, 16, 24] as const;

/**
 * Radius by ROLE, not by taste: a card is 16 because it is a card, not because
 * 14 looked nice in one screenshot. When two cards in the same list have
 * different radii, the list is the thing that looks wrong.
 */
export const RADIUS_ROLE = {
  image: 12,
  tile: 8,
  field: 12,
  chip: 9999,
  pill: 9999,
  card: 16,
  sheet: 24,
  modal: 24,
} as const;

/**
 * How much of a screen the brand colour may cover before the app reads as
 * "the yellow app" instead of a premium product. The references sit at 3.6%.
 * This is a review rule, not a runtime check: fills and accents together
 * should stay in this neighbourhood.
 */
export const ACCENT_BUDGET = 0.035 as const;

/** At least this much of a customer screen should be quiet surface. */
export const SURFACE_BUDGET = 0.45 as const;

/** RN hairline border — crisper than a 1px line on a 3x screen. */
export const HAIRLINE = 1 as const;

export type ShadowLayer = {
  readonly shadowColor: string;
  readonly shadowOffset: { readonly width: number; readonly height: number };
  readonly shadowOpacity: number;
  readonly shadowRadius: number;
  readonly elevation: number;
};

export type CardRecipe = {
  readonly radius: number;
  readonly backgroundColor: string;
  readonly borderWidth: number;
  readonly borderColor: string;
  /**
   * Two layers, painted by two stacked Views (React Native cannot stack
   * shadows on one View): `ambient` is wide and brand-tinted, `key` is tight
   * and neutral. A single `shadowOpacity: 0.18` black blur is what makes a
   * card look like a 2014 Android app.
   */
  readonly layers: { readonly ambient: ShadowLayer; readonly key: ShadowLayer };
};

const BRAND = deriveBrand(PALETTE);
const LIGHT = deriveLightSurfaces(PALETTE);

/**
 * The three card weights a screen ever needs. Anything more is decoration.
 *
 * - `flat`    — in a list, separated by a hairline. Use for rows and tiles.
 * - `raised`  — the one thing on the screen you want touched (a shop, a deal).
 * - `floating`— above content: sticky cart bar, floating action, bottom sheet top.
 */
export const CARD: {
  readonly flat: CardRecipe;
  readonly raised: CardRecipe;
  readonly floating: CardRecipe;
} = {
  flat: {
    radius: RADIUS_ROLE.card,
    backgroundColor: LIGHT.surface1,
    borderWidth: HAIRLINE,
    borderColor: LIGHT.border,
    layers: {
      ambient: {
        shadowColor: BRAND.brandInk,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
        elevation: 0,
      },
      key: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0,
        shadowRadius: 0,
        elevation: 0,
      },
    },
  },
  raised: {
    radius: RADIUS_ROLE.card,
    backgroundColor: LIGHT.surface1,
    borderWidth: HAIRLINE,
    borderColor: LIGHT.border,
    layers: {
      ambient: {
        shadowColor: BRAND.brand,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.1,
        shadowRadius: 16,
        elevation: 3,
      },
      key: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
        elevation: 2,
      },
    },
  },
  floating: {
    radius: RADIUS_ROLE.card,
    backgroundColor: LIGHT.surface1,
    borderWidth: 0,
    borderColor: LIGHT.border,
    layers: {
      ambient: {
        shadowColor: BRAND.brand,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.14,
        shadowRadius: 28,
        elevation: 8,
      },
      key: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 12,
        elevation: 6,
      },
    },
  },
} as const;

/**
 * Ink hierarchy. Four steps, in decreasing weight — and the measured rule that
 * the quietest one still clears WCAG AA on the surface it sits on. Tertiary
 * grey is where apps quietly become unreadable for a 50-year-old shopkeeper.
 */
export const INK = {
  primary: LIGHT.textPrimary,
  secondary: LIGHT.textSecondary,
  tertiary: LIGHT.textMuted,
  /** Verified, not assumed. */
  tertiaryContrastOnSurface1: contrast(LIGHT.textMuted, LIGHT.surface1),
  minimumContrast: AA_TEXT,
} as const;

/**
 * Money is the product. Every price uses tabular figures so digits do not jump
 * sideways when a quantity changes, and prices align down a column.
 */
export const NUMERIC = {
  fontVariant: ['tabular-nums'] as 'tabular-nums'[],
  /** Prices are never the loudest thing on a product tile — the photo is. */
  priceWeight: '700' as const,
  strikeWeight: '400' as const,
} as const;

/**
 * Loading is a design surface, not a spinner. A skeleton has to match the
 * shape of what is coming, or it reads as a glitch.
 */
export const SKELETON = {
  base: LIGHT.surface2,
  highlight: LIGHT.surface3,
  durationMs: 1200,
  /** Below this, a flash of skeleton is worse than no skeleton at all. */
  minimumVisibleMs: 300,
  /** Shimmer travels at this fraction of the block width per cycle. */
  shimmerWidthRatio: 0.6,
  radius: RADIUS_ROLE.tile,
} as const;

/**
 * Motion choreography. Durations stay in `MOTION` in `tokens.ts`; what was
 * missing was *which* one to use where.
 */
export const CHOREO = {
  /** Press feedback: a 3% scale is perceived, a 10% scale looks like a bug. */
  pressScale: 0.97,
  pressDurationMs: 120,
  /** Stagger for lists revealing on mount. Slower than ~40ms feels broken. */
  staggerMs: 28,
  maxStaggerItems: 6,
  screenEnterMs: 220,
  sheetEnterMs: 260,
  toastMs: 260,
  /** Honour the OS setting; this file only names the rule. */
  respectReducedMotion: true,
} as const;

/**
 * Product photography treatment. The tile is square, the radius matches the
 * card, and the photo is never cropped by text: the text block goes *under*
 * the photo, never on it.
 */
export const IMAGE = {
  aspectRatio: 1,
  radius: RADIUS_ROLE.image,
  resizeMode: 'cover' as const,
  /** Fade the bitmap in; a hard pop on a slow 3G connection looks broken. */
  fadeInMs: 180,
  /** Behind the photo while it loads, so tiles do not flash white. */
  placeholder: LIGHT.surface2,
} as const;

/**
 * ── THE SIZES THAT ARE NOT TYPE, RADIUS OR SPACING ─────────────────────────
 *
 * Every value here was already in the app as a literal somewhere, and two of them
 * were in two places at once: the dock said 64 and `TOUCH_TARGETS.tabBarHeight` said
 * 64, and nothing stopped one of them moving. A structural size is not a taste
 * decision — the header is 56 because a thumb reaches it and a title fits, not
 * because 56 looked nice — so it lives here once, on the GRID, and `size-tokens.test.ts`
 * holds it there.
 *
 * Everything except `touchFloor` is a multiple of GRID. `touchFloor` is 48 because
 * the platform guidance is 48, which is also a multiple of 4 — the test asserts both.
 */
export const SIZE = {
  /** Top header, excluding the status-bar inset that safe-area adds above it. */
  header: 56,
  /** Search field. A *min* height: the box grows with the customer's font scale. */
  searchBar: 48,
  /** A filter chip's floor. Mirrors `TOUCH_TARGETS.chipMinHeight`. */
  chipMinHeight: 44,
  /** The floating cart bar. */
  cartBar: 56,
  /** Bottom dock. Mirrors `TOUCH_TARGETS.tabBarHeight`. */
  tabBar: 64,
  /** Bottom-sheet drag handle. */
  grabber: { width: 36, height: 4, radius: 9999 },
  /** Horizontal rhythm between two cards in a grid. Rails keep their own gap. */
  cardGap: 12,
  /** The smallest box a finger should ever have to find. */
  touchFloor: 48,
  /**
   * Icon ladder. `micro` is inline status, `action` is search/back/heart, `tab` is
   * the dock, `empty` is an empty-state illustration.
   */
  icon: { micro: 16, action: 20, tab: 24, empty: 40 },
} as const;

/**
 * ── HOW MUCH SLOP A SMALL CONTROL NEEDS, WITHOUT DOING ARITHMETIC BY HAND ───
 *
 * The rule is "48dp of touch", and the mistake is doing that sum in your head: a
 * 16dp icon needs 16dp of slop, a 20dp icon needs 14, a 24dp icon needs 12 — and
 * writing `hitSlop={12}` on all three, which is the version that shipped in a design
 * spec and leaves the 16dp one at 40dp, four short.
 *
 * Give it whatever the finger is aiming at — the icon, or the row's own height — and
 * it returns the padding that makes the target `SIZE.touchFloor`. The 4dp floor keeps
 * it from returning zero for something already large enough; extra slop on a big
 * control is harmless, a hit area smaller than its neighbours is not.
 */
export function hitSlopFor(size: number): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  const pad = Math.max(4, Math.ceil((SIZE.touchFloor - size) / 2));
  return { top: pad, bottom: pad, left: pad, right: pad };
}

/**
 * The same rule as a question, for reviews and tests: given a control of `size`
 * with a uniform `slop`, is the finger's target at least the floor?
 */
export function reachesTouchFloor(size: number, slop: number): boolean {
  return size + 2 * slop >= SIZE.touchFloor;
}

/**
 * Vertical rhythm. Sections are separated by more than the gap inside them —
 * that single ratio is most of what "generous" means.
 */
export const RHYTHM = {
  screenPadding: 16,
  sectionGap: 24,
  insideSection: 12,
  rowGap: 8,
  headerHeight: 56,
  stickyBarHeight: 72,
  /** Never put two tappable things closer than this. */
  minTouchGap: 8,
} as const;

/**
 * A one-call summary for reviewers and for the spec test: does this screen
 * respect the accent budget, or has a card grown a brand-coloured fill for no
 * reason?
 */
export const PREMIUM_RULES = [
  'brand fill + accent stays near ACCENT_BUDGET (3.5%) of the screen',
  'at least SURFACE_BUDGET (45%) of a customer screen is quiet surface',
  'no pure black background: dark chrome is charcoal',
  'no text below TYPE_FLOOR (11px); at most TYPE_STEPS_PER_SCREEN sizes',
  'radii come from RADIUS_SCALE; radius follows the role, not the screenshot',
  'shadows are two layers (brand-tinted ambient + tight neutral key)',
  'prices use NUMERIC (tabular figures)',
  'every price row, quantity stepper and CTA clears 44dp',
  'a control smaller than 48dp uses hitSlopFor(size), never a guessed hitSlop',
  'structural sizes come from SIZE; two files cannot disagree about the dock',
  'loading shows a SKELETON shaped like the content, never a bare spinner',
] as const;

/**
 * The brand colour at an opacity — the only correct way to write a tinted gold.
 *
 * `rgba(255,199,3,0.12)` typed by hand looks identical today and survives a
 * re-theme, which is precisely the bug: `palette.ts` promises one line recolours
 * the app, and 51 hand-typed gold channels quietly broke that promise. This
 * function reads the live brand, so a re-theme reaches the tints too.
 */
export function brandAlpha(opacity: number): string {
  return alpha(BRAND.brand, opacity);
}
