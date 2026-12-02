/**
 * Home data module (W32 split — extracted from CustomerHomeScreen verbatim,
 * zero behavior change): category tiles, Zaffy prompts, fallback catalogue,
 * promo slides, ad/shape types. Pure data — no React imports needed.
 */
import type { Ionicons } from '@expo/vector-icons';

export interface CatalogueProduct {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  category_name: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
  unit_label: string;
  eta_min_minutes: number;
  eta_max_minutes: number;
  image_url?: string | null;
}

export interface CategoryTile {
  id: string;
  label: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  tintBg: string;
}

export const TOP_CATEGORIES: CategoryTile[] = [
  { id: 'Fruits & Veggies', label: 'Zaff Fresh', sub: 'Phal & Sabzi', icon: 'nutrition-outline', tint: '#16A34A', tintBg: 'rgba(22,163,74,0.16)' },
  { id: 'Groceries', label: 'Zaff Mart', sub: 'Kirana & Atta', icon: 'bag-handle-outline', tint: '#D97706', tintBg: 'rgba(217,119,6,0.16)' },
  { id: 'Dairy & Breakfast', label: 'Dairy & Bakery', sub: 'Milk, Bread, Egg', icon: 'cafe-outline', tint: '#2563EB', tintBg: 'rgba(37,99,235,0.16)' },
  { id: 'Snacks & Munchies', label: 'Snacks & Cold', sub: 'Namkeen, Chips', icon: 'fast-food-outline', tint: '#DC2626', tintBg: 'rgba(220,38,38,0.16)' },
  { id: 'Home Care', label: 'Cleaning', sub: 'Soaps, Surf', icon: 'sparkles-outline', tint: '#0284C7', tintBg: 'rgba(2,132,199,0.16)' },
];
// Subset needed from search_products RPC rows for the Parchi list matcher.
export interface ParchiRow {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
  image_url?: string | null;
}

export interface ParchiMatch {
  query: string;
  row: ParchiRow | null;
  qty: number;
}

export type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
  onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
};


export interface StoreInfo {
  id: string;
  name: string;
  address_line1: string;
  city: string;
  is_open: boolean;
  prep_time_minutes: number;
  min_order_paise: number;
}

// Real Makrana stores (mirrors public.stores). Zaff Fresh godown = own supply.
export const FALLBACK_STORES: StoreInfo[] = [
  {
    id: 'str_zaff_fresh_godown',
    name: 'Zaff Fresh — Apna Fruits Godown',
    address_line1: 'Zaff Fresh Godown, Fruit Mandi Road',
    city: 'Makrana',
    is_open: true,
    prep_time_minutes: 15,
    min_order_paise: 4900,
  },
  {
    id: 'str_makrana_kirana_01',
    name: 'Makrana Super Kirana - Station Road',
    address_line1: 'Near Railway Station Circle, Main Bazaar',
    city: 'Makrana',
    is_open: true,
    prep_time_minutes: 8,
    min_order_paise: 4900,
  },
  {
    id: 'str_marwar_fresh_02',
    name: 'Marwar Fresh Mart - Borawar Road',
    address_line1: 'Plot 14, Borawar Road, Near Marble Mandi Gate',
    city: 'Makrana',
    is_open: true,
    prep_time_minutes: 10,
    min_order_paise: 4900,
  },
];

export const ZAFFY_QUICK_PROMPTS = [
  {
    id: 'recipe',
    label: 'Recipe Shopping',
    icon: 'restaurant-outline' as const,
    prompt: 'Recipe Shopping: suggest ingredients for dinner from nearby Makrana stores',
  },
  {
    id: 'budget',
    label: '₹500 Budget',
    icon: 'basket-outline' as const,
    prompt: '₹500 Budget: build a daily essentials basket under ₹500',
  },
  {
    id: 'family',
    label: 'For 4 people',
    icon: 'people-outline' as const,
    prompt: 'For 4 people: groceries and breakfast staples for a family of four',
  },
];

export const FALLBACK_PRODUCTS: CatalogueProduct[] = [
  {
    product_id: 'prod_zf_banana',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'Zaff Fresh — Apna Fruits Godown',
    name: 'Zaff Fresh Robusta Banana',
    category_name: 'Fruits & Veggies',
    mrp_paise: 5500,
    selling_price_paise: 4500,
    available_to_sell: 120,
    unit_label: '12 pcs',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_zf_apple',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'Zaff Fresh — Apna Fruits Godown',
    name: 'Zaff Fresh Shimla Apple',
    category_name: 'Fruits & Veggies',
    mrp_paise: 18000,
    selling_price_paise: 14900,
    available_to_sell: 80,
    unit_label: '1 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_zf_orange',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'Zaff Fresh — Apna Fruits Godown',
    name: 'Zaff Fresh Nagpur Orange',
    category_name: 'Fruits & Veggies',
    mrp_paise: 8000,
    selling_price_paise: 6500,
    available_to_sell: 90,
    unit_label: '1 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_tomato_500g',
    store_id: 'str_makrana_kirana_01',
    store_name: 'Marwar Kirana & General Store',
    name: 'Fresh Hybrid Tomatoes',
    category_name: 'Fruits & Veggies',
    mrp_paise: 4500,
    selling_price_paise: 2500,
    available_to_sell: 30,
    unit_label: '500 g',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_rice_5kg',
    store_id: 'str_makrana_kirana_01',
    store_name: 'Marwar Kirana & General Store',
    name: 'India Gate Basmati Rice',
    category_name: 'Groceries',
    mrp_paise: 49900,
    selling_price_paise: 45900,
    available_to_sell: 15,
    unit_label: '5 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_banana_6pc',
    store_id: 'str_makrana_kirana_01',
    store_name: 'Marwar Kirana & General Store',
    name: 'Fresh Robusta Bananas',
    category_name: 'Fruits & Veggies',
    mrp_paise: 5500,
    selling_price_paise: 4000,
    available_to_sell: 22,
    unit_label: '6 pcs',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_milk_500ml',
    store_id: 'str_makrana_kirana_01',
    store_name: 'Marwar Kirana & General Store',
    name: 'Amul Taaza Toned Milk',
    category_name: 'Dairy & Breakfast',
    mrp_paise: 2800,
    selling_price_paise: 2700,
    available_to_sell: 24,
    unit_label: '500 ml',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_lays_50g',
    store_id: 'str_makrana_kirana_01',
    store_name: 'Marwar Kirana & General Store',
    name: 'Lay’s Classic Salted Chips',
    category_name: 'Snacks & Munchies',
    mrp_paise: 2500,
    selling_price_paise: 2000,
    available_to_sell: 36,
    unit_label: '50 g',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
  {
    product_id: 'prod_detergent_1l',
    store_id: 'str_makrana_kirana_01',
    store_name: 'Marwar Kirana & General Store',
    name: 'Surf Excel Liquid Wash',
    category_name: 'Home Care',
    mrp_paise: 24000,
    selling_price_paise: 21000,
    available_to_sell: 12,
    unit_label: '1 L',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
  },
];
export type SponsoredStoreAd = {
  campaign_id: string;
  headline: string;
  store_id: string;
  store_name: string;
  prep_time_minutes: number | null;
};


export type AdBanner = {
  campaign_id: string;
  headline: string;
  banner_slot: number;
  store_id: string;
  store_name: string;
  store_city: string;
};

export type PromoSlide = import('@/components/ui/PremiumKit').BannerSlide & {
  image?: number;
  category: string;
  /** W20: explicit destination for the CTA — 'request' opens Request-It
   * (scheduling), 'stores' guides to the nearby-stores row. */
  action?: 'request' | 'stores';
  openZaffy?: boolean;
};

/** Auto-rotating premium promo carousel (2026 kinetic banner stack).
 * W20: art assets from founder's Drive upload (mascot banners, 2026-11-30). */
export const PROMO_SLIDES: PromoSlide[] = [
  {
    headline: 'Festival Store is Live!',
    sub: 'Utsav essentials — gifts, diya, dry fruits & sweets',
    cta: 'Explore',
    image: require('../../../../assets/banner-festival.jpg'),
    category: 'All',
    badge: 'UPCOMING FESTIVAL',
    openZaffy: true,
  },
  {
    headline: 'Superfast Delivery at Your Doorstep!',
    sub: 'Groceries and essentials at your door in 25–30 minutes',
    cta: 'Order Now',
    image: require('../../../../assets/banner-art-kwick.jpg'),
    category: 'All',
    badge: 'ZAFF KWICK • 25-30 MINS',
  },
  {
    headline: 'Farm-Fresh Fruits & Veggies!',
    sub: 'Straight from the mandi — fresh daily at mandi rates',
    cta: 'Order Fresh Now',
    image: require('../../../../assets/banner-art-mandi.jpg'),
    category: 'Fruits & Veggies',
    badge: 'ZAFF FRESH • DIRECT FROM MANDI',
  },
  {
    headline: 'Need It? Zaff-It!',
    sub: 'Zaffy AI — instant shopping help & smart answers',
    cta: 'Ask Zaffy Now',
    image: require('../../../../assets/banner-art-zaffy.jpg'),
    category: 'All',
    openZaffy: true,
    badge: 'AI POWERED ASSISTANT',
  },
  {
    headline: 'Delivered Today, Right on Time!',
    sub: 'Scheduled & reliable same-day doorstep delivery',
    cta: 'Schedule Order',
    image: require('../../../../assets/banner-art-sameday.jpg'),
    category: 'All',
    action: 'request',
    badge: 'ZAFF SAME DAY',
  },
  {
    headline: 'Locate & Pick Up In-Store!',
    sub: 'Find items nearby, reserve instantly, pick up on the way',
    cta: 'Find Nearby Stores',
    image: require('../../../../assets/banner-art-pickup.jpg'),
    category: 'All',
    action: 'stores',
    badge: 'ZAFF PICKUP • SKIP THE WAIT',
  },
];
