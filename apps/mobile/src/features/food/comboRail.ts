/**
 * Combo resolution — the "smart" in the smart combos rail.
 *
 * A combo is only a promise when ONE store can fulfil every dish in it: two
 * shops half-stocking the pair would make "Chai Nashta" a cart with two
 * delivery fees and no bundle price. So resolution is a set intersection over
 * stores, and the winner is the cheapest common store — a real sum of real
 * listing prices, never a number anybody made up.
 *
 * Time-of-day ordering is the other half of "smart": the same five combos sort
 * differently at 8am and at 9pm, so breakfast leads in the morning without the
 * data changing. Pure and alias-free on purpose — `node --test` imports this
 * file directly, the same way `features/catalogue/diet.ts` is tested.
 */
import type { FoodComboDef, FoodDish, FoodListing, FoodMeal } from './types.ts';

/** The rail shows this many combos; the screen shows everything resolved. */
export const COMBO_RAIL_LIMIT = 8;

export interface ComboItemView {
  /** Always present when the combo's dish rows resolve (FK guarantees it). */
  dish: FoodDish;
  /** The dish's listing at the chosen store — null when unfulfillable. */
  listing: FoodListing | null;
}

export interface ComboView {
  combo: FoodComboDef;
  items: ComboItemView[];
  store_id: string | null;
  store_name: string | null;
  /** Sum of the chosen store's listing prices, integer paise. Null if none. */
  total_paise: number | null;
  fulfillable: boolean;
}

export interface BuildCombosOptions {
  /** Local hour (0-23) that decides which meal window leads. */
  hour: number;
  /** Cap for callers that render a rail. Omit for "show everything". */
  limit?: number;
  /** False keeps only fulfilable combos (the home rail's rule). */
  includeUnfulfillable?: boolean;
}

/**
 * Does this meal belong to the window the clock is in?
 *
 * The three meals have real windows; snacks, sweets and drinks earn the
 * off-hours instead — a 11:45pm chai combo leads when nothing else is timely.
 */
export function inMealWindow(meal: FoodMeal, hour: number): boolean {
  switch (meal) {
    case 'breakfast':
      return hour >= 5 && hour < 11;
    case 'lunch':
      return hour >= 11 && hour < 17;
    case 'dinner':
      return hour >= 17 && hour < 23;
    case 'snack':
    case 'sweet':
    case 'drink':
      return hour < 5 || hour >= 23;
    default:
      return false;
  }
}

/** The store id → lowest-priced listing map for one dish, in-stock only. */
function listingsByStore(dish: FoodDish): Map<string, FoodListing> {
  const best = new Map<string, FoodListing>();
  for (const listing of dish.listings) {
    if (listing.available_to_sell <= 0) continue;
    const current = best.get(listing.store_id);
    if (
      !current ||
      listing.selling_price_paise < current.selling_price_paise ||
      (listing.selling_price_paise === current.selling_price_paise &&
        listing.store_name < current.store_name)
    ) {
      best.set(listing.store_id, listing);
    }
  }
  return best;
}

/**
 * Resolve one combo. The chosen store is the cheapest one that stocks every
 * dish; ties break on store name so the same inputs always render the same
 * card (a rail that shuffles between renders reads as a bug).
 */
export function resolveCombo(combo: FoodComboDef, dishById: Map<string, FoodDish>): ComboView {
  const items: ComboItemView[] = [];
  let common: Set<string> | null = null;
  let perDish = 0;

  for (const entry of combo.items) {
    const dish = dishById.get(entry.dish_id);
    if (!dish) continue;
    perDish += 1;
    const byStore = listingsByStore(dish);
    items.push({ dish, listing: null });
    if (common === null) {
      common = new Set(byStore.keys());
    } else {
      for (const storeId of [...common]) {
        if (!byStore.has(storeId)) common.delete(storeId);
      }
    }
  }

  const empty: ComboView = {
    combo,
    items,
    store_id: null,
    store_name: null,
    total_paise: null,
    fulfillable: perDish >= 2 && common !== null && common.size > 0,
  };
  if (!empty.fulfillable || common === null) return empty;

  let winner: { storeId: string; total: number; name: string } | null = null;
  for (const storeId of common) {
    let total = 0;
    let name = '';
    for (const item of items) {
      const listing = listingsByStore(item.dish).get(storeId);
      if (!listing) {
        total = Number.POSITIVE_INFINITY;
        break;
      }
      total += listing.selling_price_paise;
      name = listing.store_name;
    }
    if (
      total !== Number.POSITIVE_INFINITY &&
      (winner === null || total < winner.total || (total === winner.total && name < winner.name))
    ) {
      winner = { storeId, total, name };
    }
  }
  if (!winner) return { ...empty, fulfillable: false };

  for (const item of items) {
    item.listing = listingsByStore(item.dish).get(winner.storeId) ?? null;
  }
  return {
    combo,
    items,
    store_id: winner.storeId,
    store_name: winner.name,
    total_paise: winner.total,
    fulfillable: true,
  };
}

/**
 * Resolve every combo, in render order: fulfilable first, then the meal window
 * the clock is in, then the curation order the seed set. Input order is the
 * final tiebreak, so the sort is total and stable across runs.
 */
export function buildComboViews(
  combos: FoodComboDef[],
  dishes: FoodDish[],
  { hour, limit, includeUnfulfillable = true }: BuildCombosOptions,
): ComboView[] {
  const dishById = new Map(dishes.map((d) => [d.id, d]));
  const ranked = combos.map((combo, index) => {
    const view = resolveCombo(combo, dishById);
    const windowRank = inMealWindow(combo.meal, hour) ? 0 : 1;
    return { view, windowRank, index };
  });

  ranked.sort((a, b) => {
    if (a.view.fulfillable !== b.view.fulfillable) return a.view.fulfillable ? -1 : 1;
    if (a.windowRank !== b.windowRank) return a.windowRank - b.windowRank;
    return a.index - b.index;
  });

  const views = ranked.map((r) => r.view).filter((v) => includeUnfulfillable || v.fulfillable);
  return typeof limit === 'number' ? views.slice(0, limit) : views;
}
