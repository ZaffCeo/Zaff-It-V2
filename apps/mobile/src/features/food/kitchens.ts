/**
 * The kitchens behind the menu.
 *
 * `get_food_menu` returns dishes, and a dish knows which shops hold it — so the
 * shop is already in the data, it is just never the thing you see. "Sharma
 * Bhojanalaya ke paas 4 dish hain" is a stronger reason to open the app than a
 * fourteenth dish photo, and it is the only honest identity the catalogue has:
 * there is no rating, no prep time and no FSSAI column yet, so this card shows
 * exactly what the rows prove — how many dishes, and the cheapest of them.
 *
 * Pure and alias-free so `node --test` imports it directly.
 */
import type { FoodDish, FoodListing } from './types.ts';

export interface KitchenSummary {
  store_id: string;
  store_name: string;
  dish_count: number;
  /** Cheapest in-stock dish at this kitchen, integer paise. */
  from_paise: number;
  /** A dish photo from this kitchen, for the card. */
  image_url: string | null;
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
        });
        continue;
      }
      current.dish_count += 1;
      current.from_paise = Math.min(current.from_paise, listing.selling_price_paise);
      current.image_url ??= listing.image_url ?? dish.image_url ?? null;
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
