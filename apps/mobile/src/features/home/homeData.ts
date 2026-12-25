/**
 * Home data module (W32 split — extracted from CustomerHomeScreen verbatim,
 * zero behavior change): category tiles, Zaffy prompts, fallback catalogue,
 * promo slides, ad/shape types. Pure data — no React imports needed.
 */

/*
 * The catalogue view type is canonical in the shared package — the home screen,
 * the pure row builder and the tests all point at one definition. Re-exported
 * here so existing `home/homeData` imports keep working.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';
export type { CatalogueProduct };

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

/*
 * The two storefronts that actually exist (mirrors public.stores after 135).
 *
 * One is the platform's own shop — the grocery/produce catalogue is ours, so it
 * is labelled as ours; the other is the only seller who has onboarded. The demo
 * shops this list used to carry ("Makrana Super Kirana", "Marwar Fresh Mart")
 * were seed data, and a fallback that invents sellers is a worse lie than an
 * empty rail: it shows a customer shops that cannot take their order.
 */
export const FALLBACK_STORES: StoreInfo[] = [
  {
    id: 'str_zaff_fresh_godown',
    name: 'ZAFF-IT Fresh',
    address_line1: 'Fruit Mandi Road, Makrana',
    city: 'Makrana',
    is_open: true,
    prep_time_minutes: 15,
    min_order_paise: 4900,
  },
  {
    id: 'str_resha_fashion',
    name: 'ReSha Fashion',
    address_line1: 'Gali No. 6, Sharifa Colony, Joosri Road',
    city: 'Makrana',
    is_open: true,
    prep_time_minutes: 20,
    min_order_paise: 0,
  },
];

export const FALLBACK_PRODUCTS: CatalogueProduct[] = [
  {
    product_id: 'prod_zf_banana',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Zaff Fresh Robusta Banana',
    category_name: 'Fruits & Veggies',
    mrp_paise: 5500,
    selling_price_paise: 4500,
    available_to_sell: 120,
    unit_label: '12 pcs',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_zf_apple',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Zaff Fresh Shimla Apple',
    category_name: 'Fruits & Veggies',
    mrp_paise: 18000,
    selling_price_paise: 14900,
    available_to_sell: 80,
    unit_label: '1 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_zf_orange',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Zaff Fresh Nagpur Orange',
    category_name: 'Fruits & Veggies',
    mrp_paise: 8000,
    selling_price_paise: 6500,
    available_to_sell: 90,
    unit_label: '1 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_tomato_500g',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Fresh Hybrid Tomatoes',
    category_name: 'Fruits & Veggies',
    mrp_paise: 4500,
    selling_price_paise: 2500,
    available_to_sell: 30,
    unit_label: '500 g',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_rice_5kg',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Aged Royal Basmati Rice',
    category_name: 'Groceries',
    mrp_paise: 49900,
    selling_price_paise: 45900,
    available_to_sell: 15,
    unit_label: '5 kg',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_banana_6pc',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Fresh Robusta Bananas',
    category_name: 'Fruits & Veggies',
    mrp_paise: 5500,
    selling_price_paise: 4000,
    available_to_sell: 22,
    unit_label: '6 pcs',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_milk_500ml',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Fresh Toned Milk',
    category_name: 'Dairy & Breakfast',
    mrp_paise: 2800,
    selling_price_paise: 2700,
    available_to_sell: 24,
    unit_label: '500 ml',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_lays_50g',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Classic Salted Kettle Chips',
    category_name: 'Snacks & Munchies',
    mrp_paise: 2500,
    selling_price_paise: 2000,
    available_to_sell: 36,
    unit_label: '50 g',
    eta_min_minutes: 25,
    eta_max_minutes: 30,
    dietary: 'veg',
  },
  {
    product_id: 'prod_detergent_1l',
    store_id: 'str_zaff_fresh_godown',
    store_name: 'ZAFF-IT Fresh',
    name: 'Zaff Fresh Liquid Wash',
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

/*
 * `PROMO_SLIDES` lived here: four slides for the rotating GradientBanner that sat above
 * More services. The founder removed that banner on 2026-12-18 — a carousel competing for
 * the glance that the ReUse block needs — so the slide data went with it rather than
 * sitting here as an export nothing imports. The artwork files are still in `assets/`
 * (`banner-art-zaffy.webp` is the mascot `ZaffyPicksRail` draws).
 */
