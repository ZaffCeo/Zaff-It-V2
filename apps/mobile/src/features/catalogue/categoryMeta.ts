/**
 * The pure half of the category data: ids, copy, icons, backdrop moods and the
 * catalogue mapping — everything with no `require()` in it.
 *
 * Split out so a Node test can load it. `categoryTiles.ts` needs
 * `ImageSourcePropType` and sixteen `require()` calls, neither of which exists
 * outside the Metro bundler; the search box's category list only needs this half,
 * and a list that cannot be tested is how Home ended up suggesting categories the
 * grid had stopped rendering.
 */
import type Ionicons from '@expo/vector-icons/Ionicons';

export type CategoryTitleKey =
  | 'catBeautyCare'
  | 'catDairyMilk'
  | 'catDrinksChai'
  | 'catFruitsVeg'
  | 'catGifts'
  | 'catGroceryAtta'
  | 'catHardware'
  | 'catHomeCleaning'
  | 'catKitchen'
  | 'catMensFashion'
  | 'catModestWear'
  | 'catPharmacy'
  | 'catSnacks'
  | 'catStudy'
  | 'catTech'
  | 'catToys';

export interface CategoryTileMeta {
  /** Stable id — also the analytics key. Never rename without a migration. */
  id: string;
  /** Two-line display name; `\n` is the designed line break, not wrapping. */
  title: string;
  /**
   * Dictionary key for the translated name. The UI reads this through
   * `getTranslation(lang)[titleKey]`; `title` above stays as the English fallback
   * for tests, analytics and search, none of which should depend on the locale.
   */
  titleKey: CategoryTitleKey;
  icon: keyof typeof Ionicons.glyphMap;
  backdrop: 'sun' | 'sky' | 'blush';
  /**
   * Catalogue categories this tile stands for, matched case-insensitively
   * against `public.categories.name`. Several tiles legitimately map to one
   * catalogue row (Fresh Fruits and Grocery both surface grocery stock), and a
   * tile may map to none yet — the screen says so honestly rather than showing
   * an empty grid with no explanation.
   */
  catalogueCategories: string[];
}

export const DELIVERY_TIER_META = [
  {
    id: 'kwick',
    title: 'Kwick',
    badge: '25-30 Min',
    /*
     * The one-line promise under the tier's name. Two tiers have to justify being
     * two tiers — a customer who cannot tell them apart will assume the shorter
     * one always wins. "You ran out of it" vs "you are planning for it" is the
     * actual difference, so that is what the panel says.
     */
    blurb: 'Ran out? Everyday essentials at speed',
    icon: 'flash',
  },
  {
    id: 'same-day',
    title: 'Same Day',
    badge: 'Max 2 Hr',
    blurb: 'Planning ahead? Bigger picks, same day',
    icon: 'calendar',
  },
] as const;

export const KWICK_CATEGORY_META: CategoryTileMeta[] = [
  {
    id: 'grocery-atta',
    titleKey: 'catGroceryAtta',
    title: 'Grocery\n& Atta',
    icon: 'bag-handle',
    backdrop: 'sun',
    catalogueCategories: ['Atta, Rice & Dal', 'Edible Oils & Masala', 'Poha, Sooji & Rava'],
  },
  {
    id: 'fruits-veg',
    titleKey: 'catFruitsVeg',
    title: 'Fresh Fruits\n& Veg',
    icon: 'leaf',
    backdrop: 'sun',
    catalogueCategories: ['Fruits & Veggies'],
  },
  {
    id: 'dairy-milk',
    titleKey: 'catDairyMilk',
    title: 'Dairy &\nMilk',
    icon: 'water',
    backdrop: 'sky',
    catalogueCategories: ['Dairy & Breakfast'],
  },
  {
    id: 'drinks-chai',
    titleKey: 'catDrinksChai',
    title: 'Drinks &\nChai',
    icon: 'cafe',
    backdrop: 'sun',
    /* The drinks shelves exist now (cold-drinks, beverage-cans, juices,
     * packaged-water, tea-coffee). It used to point at Dairy & Breakfast, so the
     * tile opened the milk-and-bread grid for a customer who wanted a cold drink. */
    catalogueCategories: [
      'Cold Drinks',
      'Cans & Energy',
      'Juices',
      'Packaged Water',
      'Tea & Coffee',
    ],
  },
  {
    id: 'snacks-namkeen',
    titleKey: 'catSnacks',
    title: 'Snacks &\nNamkeen',
    icon: 'fast-food',
    backdrop: 'sun',
    catalogueCategories: ['Snacks & Biscuits', 'Chocolates'],
  },
  {
    id: 'zaff-pharmacy',
    titleKey: 'catPharmacy',
    title: 'Zaff\nPharmacy',
    icon: 'medkit',
    backdrop: 'sun',
    catalogueCategories: [],
  },
  {
    id: 'beauty-care',
    titleKey: 'catBeautyCare',
    title: 'Beauty &\nCare',
    icon: 'sparkles',
    backdrop: 'blush',
    catalogueCategories: ['Personal Care', 'Skincare & Home'],
  },
  {
    id: 'home-cleaning',
    titleKey: 'catHomeCleaning',
    title: 'Home &\nCleaning',
    icon: 'home',
    backdrop: 'sun',
    catalogueCategories: ['Household & Cleaning'],
  },
];

export const SAME_DAY_CATEGORY_META: CategoryTileMeta[] = [
  {
    id: 'resha-modest-wear',
    titleKey: 'catModestWear',
    title: 'ReSha Modest\nWear',
    icon: 'shirt',
    backdrop: 'blush',
    /* ReSha's own four seed categories, not one umbrella: `Modest Wear` never
     * existed in `public.categories`, so this tile opened an empty grid while the
     * abaya, burqa, naqab and suit rows were live under these four. */
    catalogueCategories: ['Burqa', 'Abayas', 'Naqab', 'Ethnic Wear'],
  },
  {
    id: 'zaff-tech',
    titleKey: 'catTech',
    title: 'Zaff Tech\n& Gadgets',
    icon: 'phone-portrait',
    backdrop: 'sky',
    // Not in `public.categories` yet. An empty list is what gives the tile its
    // clock badge and search fallback; naming a category that does not exist
    // made the tile look live and open an empty grid.
    catalogueCategories: [],
  },
  {
    id: 'zaff-hardware',
    titleKey: 'catHardware',
    title: 'Zaff\nHardware',
    icon: 'construct',
    backdrop: 'sun',
    catalogueCategories: [],
  },
  {
    id: 'zaff-gifts',
    titleKey: 'catGifts',
    title: 'Zaff Gifts',
    icon: 'gift',
    backdrop: 'sun',
    catalogueCategories: [],
  },
  {
    id: 'mens-fashion',
    titleKey: 'catMensFashion',
    title: "Men's\nFashion",
    icon: 'shirt-outline',
    backdrop: 'sun',
    catalogueCategories: [],
  },
  {
    id: 'kitchen-cookware',
    titleKey: 'catKitchen',
    title: 'Kitchen &\nCookware',
    icon: 'restaurant',
    backdrop: 'sun',
    catalogueCategories: [],
  },
  {
    id: 'zaff-study',
    titleKey: 'catStudy',
    title: 'Zaff Study\n& Books',
    icon: 'pencil',
    backdrop: 'sun',
    catalogueCategories: [],
  },
  {
    id: 'toys-games',
    titleKey: 'catToys',
    title: 'Toys &\nGames',
    icon: 'game-controller',
    backdrop: 'sun',
    catalogueCategories: [],
  },
];

/**
 * Request-It is not a category — it is the "we don't have it, ask anyway" door,
 * and the only tile that opens a form instead of a catalogue. It lives beside the
 * tile data because the same grid renders it, but it is deliberately outside
 * `ALL_CATEGORY_META` so analytics and the not-live count never count it as stock.
 */
export const REQUEST_IT_TILE = {
  id: 'request-it',
  titleKey: 'reqItTitle',
  title: 'Request-It',
  icon: 'flash',
  chipKey: 'reqItChip',
  special: true,
} as const;

/** Every tile, both tiers — no artwork, so this is what tests and search read. */
export const ALL_CATEGORY_META: CategoryTileMeta[] = [
  ...KWICK_CATEGORY_META,
  ...SAME_DAY_CATEGORY_META,
];

/**
 * Tiles with no catalogue backing — the screen shows a clock on these and says how
 * many are coming rather than letting a customer tap into an empty grid. Derived,
 * so it can never disagree with the mapping above.
 */
export const NOT_LIVE_TILE_IDS: ReadonlySet<string> = new Set(
  ALL_CATEGORY_META.filter((t) => t.catalogueCategories.length === 0).map((t) => t.id),
);
