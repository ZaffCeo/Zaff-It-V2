/**
 * The food menu's wire shapes — exactly what `get_food_menu()` returns, so the
 * loader can cast instead of mapping and the pure combo logic can be tested
 * without a server.
 *
 * Snake case on purpose: this is the RPC's own vocabulary (the same choice
 * `CatalogueProduct` makes for `get_store_catalogue`), and a field-by-field
 * rename would be a place for a typo to hide.
 */

/** The three values products.dietary (205) and food_dishes both accept. */
export type FoodDietary = 'veg' | 'non_veg' | 'egg';

/** The meal window a dish belongs to — menu grouping and combo timing. */
export type FoodMeal = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'sweet' | 'drink';

/** The kinds of kitchen a food partner can run (migration 267). */
export type FoodKitchenType = 'restaurant' | 'cloud_kitchen' | 'home_kitchen';

/** One store's live offer for one dish, cheapest first as the RPC sorts it. */
export interface FoodListing {
  product_id: string;
  store_id: string;
  store_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
  image_url: string | null;
  /** Added by migration 267; absent on an older database — treat as unknown. */
  kitchen_type?: string | null;
  /** Kitchen prep time in minutes (stores.prep_time_minutes). */
  prep_time_minutes?: number | null;
}

/** A dish as the menu carries it, with its provenance for the credits list. */
export interface FoodDish {
  id: string;
  slug: string;
  name: string;
  dietary: FoodDietary;
  meal: FoodMeal;
  unit_label: string;
  image_url: string;
  image_license: string;
  image_attribution: string;
  /** In-stock listings only; empty means no shop on the platform sells it yet. */
  listings: FoodListing[];
}

/** A curated bundle. Prices are not here — they are resolved against listings. */
export interface FoodComboDef {
  id: string;
  slug: string;
  name: string;
  meal: FoodMeal;
  items: Array<{ dish_id: string; sort_order: number }>;
}

export interface FoodMenu {
  dishes: FoodDish[];
  combos: FoodComboDef[];
}
