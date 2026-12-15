/**
 * Shop-by-category tiles — the two delivery tiers, their artwork and their copy.
 *
 * ── WHY THIS FILE EXISTS AND WHY IT LOOKS LIKE THIS ────────────────────────
 * The design came in with its own `ZAFF_COLORS` block (23 hardcoded hexes) and a
 * `require()` per tile. Dropped in as-is that would have been the second colour
 * system in a codebase whose whole palette rule is "one brand hex, everything
 * else is derived and contrast-checked" (see packages/shared/src/palette.ts).
 * A hardcoded `#FCEBF1` cannot be re-themed, cannot be checked for contrast, and
 * silently drifts from `SURFACE_CREAM.border` the first time the brand moves.
 *
 * So the *shape* of the design is kept — a pastel disc behind a photographic
 * cutout, a mint pill for the quick tier, an amber pill for the day tier — and
 * every colour comes from the token engine:
 *
 *   design value        → token
 *   #F5A623 amber       → BRAND_COLORS.goldenYellow       (the brand IS the amber)
 *   #FFD600 amberBright → BRAND_COLORS.goldenYellowLight
 *   #181A20 textPrimary → SURFACE_CREAM.textPrimary
 *   #6B7280 textSecond. → SURFACE_CREAM.textSecondary
 *   #0C831F/#E6F4EA     → SEMANTIC_RAMPS.success.*
 *   #B45309/#FFF4D6     → SEMANTIC_RAMPS.warning.*
 *   #FDF3D7/#EBF4FF/#FCEBF1 pastels → PASTEL below
 *
 * The three pastels are the one thing with no token equivalent: they are not
 * brand and not state, they are decorative category backdrops. They live here,
 * named, in one place, so the next redesign changes three lines instead of
 * hunting 16 literals through JSX.
 *
 * `backdrop` is a *category mood*, not a colour pick: 'sun' (warm/neutral),
 * 'sky' (cold/fresh), 'blush' (personal care). The screen maps the mood to the
 * hex, so a tile never carries a hex.
 */
import type { ImageSourcePropType } from 'react-native';
import {
  DELIVERY_TIER_META,
  KWICK_CATEGORY_META,
  SAME_DAY_CATEGORY_META,
  type CategoryTileMeta,
} from './categoryMeta';

/* ── decorative backdrops (not brand, not state — see header) ─────────────── */
export const PASTEL = {
  /*
   * Warm-minimalist backdrops. The three moods are unchanged (warm/neutral,
   * cold/fresh, personal care) — what changed is that "cold" no longer means a
   * blue: a sky-blue disc behind a product cutout is the one cool object on an
   * alabaster page, and it read as a different app. It is a warm stone now; the
   * freshness cue comes from the artwork itself.
   */
  sun: '#FBF1E0',
  sky: '#F1ECE6',
  blush: '#FAEDE8',
} as const;

export type CategoryBackdrop = keyof typeof PASTEL;

/** A tile as the UI consumes it: the pure metadata plus its cutout. */
export interface CategoryTile extends CategoryTileMeta {
  image: ImageSourcePropType;
}

export interface DeliveryTier {
  id: 'kwick' | 'same-day';
  title: string;
  /** Short promise, shown in the tier pill. */
  badge: string;
  categories: CategoryTile[];
}

/** id -> cutout. One map, so adding a tile is one line here and one in the meta. */
const ARTWORK: Record<string, ImageSourcePropType> = {
  'fruits-veg': require('../../../assets/categories/fruits-veg.webp'),
  'dairy-milk': require('../../../assets/categories/dairy-milk.webp'),
  'grocery-atta': require('../../../assets/categories/grocery-atta.webp'),
  'snacks-namkeen': require('../../../assets/categories/snacks-namkeen.webp'),
  'drinks-chai': require('../../../assets/categories/drinks-chai.webp'),
  'zaff-pharmacy': require('../../../assets/categories/zaff-pharmacy.webp'),
  'beauty-care': require('../../../assets/categories/beauty-care.webp'),
  'home-cleaning': require('../../../assets/categories/home-cleaning.webp'),
  'resha-modest-wear': require('../../../assets/categories/resha-modest-wear.webp'),
  'mens-fashion': require('../../../assets/categories/mens-fashion.webp'),
  'zaff-tech': require('../../../assets/categories/zaff-tech.webp'),
  'kitchen-cookware': require('../../../assets/categories/kitchen-cookware.webp'),
  'zaff-hardware': require('../../../assets/categories/zaff-hardware.webp'),
  'zaff-study': require('../../../assets/categories/zaff-study.webp'),
  'zaff-gifts': require('../../../assets/categories/zaff-gifts.webp'),
  'toys-games': require('../../../assets/categories/toys-games.webp'),
};

/**
 * Joins the pure metadata to the artwork.
 *
 * A tile whose id has no cutout throws at module load rather than rendering a
 * blank card — the test in `category-tiles.test.ts` is the first line of defence,
 * this is the one that survives a bad merge.
 */
const withArt = (meta: CategoryTileMeta): CategoryTile => {
  const image = ARTWORK[meta.id];
  if (!image) throw new Error(`category tile "${meta.id}" has no artwork in ARTWORK`);
  return { ...meta, image };
};

export const KWICK_CATEGORIES: CategoryTile[] = KWICK_CATEGORY_META.map(withArt);
export const SAME_DAY_CATEGORIES: CategoryTile[] = SAME_DAY_CATEGORY_META.map(withArt);

export const DELIVERY_TIERS: DeliveryTier[] = [
  {
    id: 'kwick',
    title: DELIVERY_TIER_META[0].title,
    badge: DELIVERY_TIER_META[0].badge,
    categories: KWICK_CATEGORIES,
  },
  {
    id: 'same-day',
    title: DELIVERY_TIER_META[1].title,
    badge: DELIVERY_TIER_META[1].badge,
    categories: SAME_DAY_CATEGORIES,
  },
];
