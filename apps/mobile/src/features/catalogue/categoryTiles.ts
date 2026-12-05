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
import type { Ionicons } from '@expo/vector-icons';

/* ── decorative backdrops (not brand, not state — see header) ─────────────── */
export const PASTEL = {
  sun: '#FDF3D7',
  sky: '#EBF4FF',
  blush: '#FCEBF1',
} as const;

export type CategoryBackdrop = keyof typeof PASTEL;

export interface CategoryTile {
  /** Stable id — also the analytics key. Never rename without a migration. */
  id: string;
  /** Two-line display name; `\n` is the designed line break, not wrapping. */
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  backdrop: CategoryBackdrop;
  image: ImageSourcePropType;
  /**
   * Catalogue categories this tile stands for, matched case-insensitively
   * against `public.categories.name`. Several tiles legitimately map to one
   * catalogue row (Fresh Fruits and Grocery both surface grocery stock), and a
   * tile may map to none yet — the screen says so honestly rather than showing
   * an empty grid with no explanation.
   *
   * Kept as data so that when the online catalogue grows past five categories,
   * remapping a tile is one line here and no change in the screen.
   */
  catalogueCategories: string[];
}

export interface DeliveryTier {
  id: 'kwick' | 'same-day';
  title: string;
  /** Short promise, shown in the tier pill. */
  badge: string;
  categories: CategoryTile[];
}

const img = {
  fruitsVeg: require('../../../assets/categories/fruits-veg.png'),
  dairyMilk: require('../../../assets/categories/dairy-milk.png'),
  groceryAtta: require('../../../assets/categories/grocery-atta.png'),
  snacksNamkeen: require('../../../assets/categories/snacks-namkeen.png'),
  drinksChai: require('../../../assets/categories/drinks-chai.png'),
  zaffPharmacy: require('../../../assets/categories/zaff-pharmacy.png'),
  beautyCare: require('../../../assets/categories/beauty-care.png'),
  homeCleaning: require('../../../assets/categories/home-cleaning.png'),
  reshaModestWear: require('../../../assets/categories/resha-modest-wear.png'),
  mensFashion: require('../../../assets/categories/mens-fashion.png'),
  zaffTech: require('../../../assets/categories/zaff-tech.png'),
  kitchenCookware: require('../../../assets/categories/kitchen-cookware.png'),
  zaffHardware: require('../../../assets/categories/zaff-hardware.png'),
  zaffStudy: require('../../../assets/categories/zaff-study.png'),
  zaffGifts: require('../../../assets/categories/zaff-gifts.png'),
  toysGames: require('../../../assets/categories/toys-games.png'),
} as const;

/**
 * Tier 1 — Zaff Kwick, 25–30 min. Everything a household runs out of.
 * Order within a tier is the design's order; it is also roughly purchase
 * frequency, which is why fresh produce leads.
 */
export const KWICK_CATEGORIES: CategoryTile[] = [
  {
    id: 'fruits-veg',
    title: 'Fresh Fruits\n& Veg',
    icon: 'leaf',
    backdrop: 'sun',
    image: img.fruitsVeg,
    catalogueCategories: ['Fruits & Veggies'],
  },
  {
    id: 'dairy-milk',
    title: 'Dairy &\nMilk',
    icon: 'water',
    backdrop: 'sky',
    image: img.dairyMilk,
    catalogueCategories: ['Dairy & Breakfast'],
  },
  {
    id: 'grocery-atta',
    title: 'Grocery\n& Atta',
    icon: 'bag-handle',
    backdrop: 'sun',
    image: img.groceryAtta,
    catalogueCategories: ['Atta, Rice & Dal', 'Edible Oils & Masala'],
  },
  {
    id: 'snacks-namkeen',
    title: 'Snacks &\nNamkeen',
    icon: 'fast-food',
    backdrop: 'sun',
    image: img.snacksNamkeen,
    catalogueCategories: ['Snacks & Biscuits'],
  },
  {
    id: 'drinks-chai',
    title: 'Drinks &\nChai',
    icon: 'cafe',
    backdrop: 'sun',
    image: img.drinksChai,
    catalogueCategories: ['Dairy & Breakfast'],
  },
  {
    id: 'zaff-pharmacy',
    title: 'Zaff\nPharmacy',
    icon: 'medkit',
    backdrop: 'sun',
    image: img.zaffPharmacy,
    catalogueCategories: [],
  },
  {
    id: 'beauty-care',
    title: 'Beauty &\nCare',
    icon: 'sparkles',
    backdrop: 'blush',
    image: img.beautyCare,
    catalogueCategories: [],
  },
  {
    id: 'home-cleaning',
    title: 'Home &\nCleaning',
    icon: 'home',
    backdrop: 'sun',
    image: img.homeCleaning,
    catalogueCategories: ['Household & Cleaning'],
  },
];

/**
 * Tier 2 — Zaff Same Day, max 2 hr. Slower, so it carries things you plan for
 * rather than things you ran out of.
 */
export const SAME_DAY_CATEGORIES: CategoryTile[] = [
  {
    id: 'resha-modest-wear',
    title: 'ReSha\nModest Wear',
    icon: 'shirt',
    backdrop: 'blush',
    image: img.reshaModestWear,
    catalogueCategories: [],
  },
  {
    id: 'mens-fashion',
    title: "Men's\nFashion",
    icon: 'shirt-outline',
    backdrop: 'sun',
    image: img.mensFashion,
    catalogueCategories: [],
  },
  {
    id: 'zaff-tech',
    title: 'Zaff Tech\n& Gadgets',
    icon: 'phone-portrait',
    backdrop: 'sky',
    image: img.zaffTech,
    catalogueCategories: [],
  },
  {
    id: 'kitchen-cookware',
    title: 'Kitchen &\nCookware',
    icon: 'restaurant',
    backdrop: 'sun',
    image: img.kitchenCookware,
    catalogueCategories: [],
  },
  {
    id: 'zaff-hardware',
    title: 'Zaff\nHardware',
    icon: 'construct',
    backdrop: 'sun',
    image: img.zaffHardware,
    catalogueCategories: [],
  },
  {
    id: 'zaff-study',
    title: 'Zaff Study\n& Books',
    icon: 'pencil',
    backdrop: 'sun',
    image: img.zaffStudy,
    catalogueCategories: [],
  },
  {
    id: 'zaff-gifts',
    title: 'Zaff Gifts',
    icon: 'gift',
    backdrop: 'sun',
    image: img.zaffGifts,
    catalogueCategories: [],
  },
  {
    id: 'toys-games',
    title: 'Toys &\nGames',
    icon: 'game-controller',
    backdrop: 'sun',
    image: img.toysGames,
    catalogueCategories: [],
  },
];

export const DELIVERY_TIERS: DeliveryTier[] = [
  { id: 'kwick', title: 'Zaff Kwick', badge: '25-30 Min', categories: KWICK_CATEGORIES },
  { id: 'same-day', title: 'Zaff Same Day', badge: 'Max 2 Hr', categories: SAME_DAY_CATEGORIES },
];

/** Every tile, both tiers — for analytics and for the search hand-off. */
export const ALL_CATEGORY_TILES: CategoryTile[] = DELIVERY_TIERS.flatMap((tier) => tier.categories);
