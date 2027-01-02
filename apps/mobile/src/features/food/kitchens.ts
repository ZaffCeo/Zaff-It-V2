/**
 * The kitchens behind the menu.
 *
 * `get_food_menu` returns dishes, and a dish knows which shops hold it — so the
 * shop is already in the data, it is just never the thing you see. "Sharma
 * Bhojanalaya ke paas 4 dish hain" is a stronger reason to open the app than a
 * fourteenth dish photo, and it is the only honest identity the catalogue has:
 * there is no rating or FSSAI column yet, so this card shows exactly what the
 * rows prove — how many dishes, the cheapest of them, its kitchen type and prep
 * time when the store records them.
 *
 * Pure and alias-free so `node --test` imports it directly.
 */
import type { FoodDish, FoodKitchenType, FoodListing } from './types.ts';

export interface KitchenSummary {
  store_id: string;
  store_name: string;
  dish_count: number;
  /** Cheapest in-stock dish at this kitchen, integer paise. */
  from_paise: number;
  /** A dish photo from this kitchen, for the card. */
  image_url: string | null;
  /** restaurant / cloud_kitchen / home_kitchen when the store records it. */
  kitchen_type: FoodKitchenType | null;
  /** Prep time in minutes when the store records it. */
  prep_time_minutes: number | null;
}

/** Only the three values the database accepts; anything else is unknown. */
export function parseKitchenType(raw: string | null | undefined): FoodKitchenType | null {
  if (raw === 'restaurant' || raw === 'cloud_kitchen' || raw === 'home_kitchen') return raw;
  return null;
}

/** i18n key for a kitchen's badge, so the screen never maps a label itself. */
export function kitchenTypeLabelKey(
  type: FoodKitchenType | null,
):
  | 'foodKitchenTypeRestaurant'
  | 'foodKitchenTypeCloud'
  | 'foodKitchenTypeHome'
  | 'foodKitchenTypeGeneric' {
  if (type === 'restaurant') return 'foodKitchenTypeRestaurant';
  if (type === 'cloud_kitchen') return 'foodKitchenTypeCloud';
  if (type === 'home_kitchen') return 'foodKitchenTypeHome';
  return 'foodKitchenTypeGeneric';
}

/** In-stock listings only: a kitchen is a promise of food you can order now. */
function stockListings(dish: FoodDish): FoodListing[] {
  return dish.listings.filter((listing) => listing.available_to_sell > 0);
}

/**
 * One card per kitchen, the kitchen with the most dishes first (ties: cheaper
 * first, then name) — a short menu is still worth showing, but it does not lead.
 */
export function kitchenSummaries(
  dishes: readonly FoodDish[],
  options: { limit?: number } = {},
): KitchenSummary[] {
  const byStore = new Map<string, KitchenSummary>();

  for (const dish of dishes) {
    for (const listing of stockListings(dish)) {
      const current = byStore.get(listing.store_id);
      if (!current) {
        byStore.set(listing.store_id, {
          store_id: listing.store_id,
          store_name: listing.store_name,
          dish_count: 1,
          from_paise: listing.selling_price_paise,
          image_url: listing.image_url ?? dish.image_url ?? null,
          kitchen_type: parseKitchenType(listing.kitchen_type),
          prep_time_minutes: listing.prep_time_minutes ?? null,
        });
        continue;
      }
      current.dish_count += 1;
      current.from_paise = Math.min(current.from_paise, listing.selling_price_paise);
      current.image_url ??= listing.image_url ?? dish.image_url ?? null;
      current.kitchen_type ??= parseKitchenType(listing.kitchen_type);
      current.prep_time_minutes ??= listing.prep_time_minutes ?? null;
    }
  }

  const sorted = [...byStore.values()].sort(
    (a, b) =>
      b.dish_count - a.dish_count ||
      a.from_paise - b.from_paise ||
      a.store_name.localeCompare(b.store_name),
  );

  return options.limit === undefined ? sorted : sorted.slice(0, options.limit);
}

/**
 * Initials for a text placeholder tile: "Sharma Bhojanalaya" → "SB",
 * single word "Poha" → "PO". Shown until real photos are added.
 */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** The dishes one kitchen can actually serve right now. */
export function dishesForKitchen(dishes: readonly FoodDish[], storeId: string | null): FoodDish[] {
  if (!storeId) return [...dishes];
  return dishes.filter((dish) =>
    stockListings(dish).some((listing) => listing.store_id === storeId),
  );
}

/**
 * The listing to add or open: the chosen kitchen's when one is chosen, else the
 * cheapest in stock. Without this, filtering to a kitchen and tapping "+" would
 * silently add another shop's dish — and the cart's single-shop rule would then
 * throw away what the customer was looking at.
 */
export function listingForStore(dish: FoodDish, storeId: string | null): FoodListing | null {
  const inStock = stockListings(dish);
  if (storeId) {
    const chosen = inStock.find((listing) => listing.store_id === storeId);
    if (chosen) return chosen;
  }
  return inStock.reduce<FoodListing | null>(
    (best, listing) =>
      best === null || listing.selling_price_paise < best.selling_price_paise ? listing : best,
    null,
  );
}
