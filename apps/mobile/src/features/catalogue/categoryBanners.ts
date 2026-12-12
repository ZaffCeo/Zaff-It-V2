/**
 * Category banners — the founder's own creatives, placed where a category opens.
 *
 * ## Why a registry and not a prop
 *
 * A banner belongs to a category, not to a screen. Putting the `require()` in the
 * screen means the next category's creative lands in the same file and the screen
 * grows a branch per shelf. One table, keyed by the category a tile opens, is the
 * whole rule — adding a banner is one line here and nothing else.
 *
 * ## Placement rule
 *
 * The wide creative is shown at the top of the category page; the square one is
 * shown instead when the phone is narrow, because a 16:9 strip at 320dp is a
 * postage stamp with unreadable baked-in copy. Both carry their own call to
 * action in the artwork, so the app does not overlay text on the founder's art —
 * that is the rule the welcome banners already follow.
 */
import type { ImageSourcePropType } from 'react-native';

export interface CategoryBanner {
  /** Wide creative, for a normal-width phone. */
  wide: ImageSourcePropType;
  /** Square creative, for a narrow phone. */
  square: ImageSourcePropType;
  wideAspectRatio: number;
}

/**
 * Keyed by category slug. `categoryBannerFor` normalises what it is given, so
 * "Fruits", "fruits" and "Fruit & Vegetables" all find the same banner.
 */
const BANNERS: Record<string, CategoryBanner> = {
  fruits: {
    wide: require('../../../assets/banners/zaff-fresh-hero.webp'),
    square: require('../../../assets/banners/zaff-fresh-story.webp'),
    wideAspectRatio: 1100 / 614,
  },
};

/** Slugs that open the Fruit & Vegetables shelf. */
const FRUITS_ALIASES = new Set([
  'fruits',
  'fruit',
  'fruits-vegetables',
  'fruit-vegetables',
  'fruits-and-vegetables',
  'fruit-and-vegetables',
  'fresh',
  'fresh-fruits',
  'sabzi',
  'fal',
]);

const normalise = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** The banner for this category, or `null` when the shelf has no creative yet. */
export function categoryBannerFor(category: string | null | undefined): CategoryBanner | null {
  if (!category) return null;
  const key = normalise(category);
  /* Tiles open the page with the shelf's *name* ("Fruits & Veggies"), deep links
     use a slug ("fruits"), and a future locale uses neither. Matching on the
     prefix keeps all three landing on the same creative. */
  if (FRUITS_ALIASES.has(key) || key.startsWith('fruit')) return BANNERS.fruits ?? null;
  return BANNERS[key] ?? null;
}

/**
 * Which creative to draw at this width.
 *
 * 360dp is the narrow edge of the phones this ships to; below it the wide
 * creative's baked-in headline stops being legible at a glance.
 */
export function bannerForWidth(
  banner: CategoryBanner,
  width: number,
): {
  source: ImageSourcePropType;
  aspectRatio: number;
} {
  return width < 360
    ? { source: banner.square, aspectRatio: 1 }
    : { source: banner.wide, aspectRatio: banner.wideAspectRatio };
}
