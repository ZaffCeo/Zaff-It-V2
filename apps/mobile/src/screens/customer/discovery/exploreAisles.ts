/**
 * Explore, arranged as *aisles* instead of a grid.
 *
 * ## The problem with the old layout
 *
 * Explore was a copy of the way quick-commerce apps have laid out browsing since
 * 2019: a narrow vertical category rail pinned on the left, a two-column product
 * grid on the right, sort chips on top. It works, and it is exactly what every
 * competitor looks like — which is the problem. A customer who has used any of
 * them once already knows how to read this screen; nothing about it says Zaff-It, and
 * the left rail squeezes the grid to 92dp on a 360dp phone (measured in
 * `docs/PIXEL_AUDIT_2026-11-26.md`), so it is *worse* than the thing it copies.
 *
 * ## What an aisle is
 *
 * Makrana's market is a line of shopfronts: each shop has a painted signboard
 * over it and its goods spilling out front. Explore now reads like that street —
 * one column, and each category is a **band** with its own signboard and a
 * horizontal filmstrip of what it sells. You scroll *past* categories, not
 * *through* a rail, and every band is full width, so a product card gets 150dp
 * instead of 92dp.
 *
 * This module is the arrangement logic only: which aisles exist, in what order,
 * and which products lead each one. It is pure and has no React, so the rules
 * are testable (`__tests__/explore-aisles.test.ts`) instead of being buried in
 * a 600-line screen.
 */

/** The minimum a row needs for the arrangement — the screen's own row type. */
export interface AisleRow {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  brand: string | null;
  category_name: string;
  image_url: string | null;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
  dietary?: 'veg' | 'non_veg' | 'egg' | null;
  eta_min_minutes?: number;
  eta_max_minutes?: number;
  shop_count?: number;
}

/** One band of the Explore street. */
export interface Aisle<T extends AisleRow = AisleRow> {
  /** Stable key: the lowercased category name, so React keeps positions. */
  id: string;
  /** Display name as the merchant typed it. */
  title: string;
  /** Items in display order — buyable first. */
  items: T[];
  /** How many of those are actually in stock (the honest "N items" count). */
  inStock: number;
  /** True when every item is sold out — the band renders as a closed shutter. */
  soldOut: boolean;
}

/** What the customer asked for, in the two ways the screen allows. */
export interface AisleQuery {
  /** The Aisle Index chip that is active; `all` means no category filter. */
  category: string;
  /** The search field. */
  search: string;
}

const ALL = 'all';

/**
 * Discount as a fraction of MRP, 0 when there is none.
 *
 * Used for ordering, never for display — the card computes its own badge, and a
 * card and its sort order must not be able to disagree about what "biggest
 * discount" means.
 */
function discountRatio(row: AisleRow): number {
  if (row.mrp_paise <= 0 || row.mrp_paise <= row.selling_price_paise) return 0;
  return (row.mrp_paise - row.selling_price_paise) / row.mrp_paise;
}

/**
 * Which rows belong in the street.
 *
 * Category matching is loose in both directions, the same rule the home filter
 * uses: a chip reading "Zaff Fresh" must match rows in "Fresh Produce" and
 * "Zaff Fresh — Fruit", because merchants name their own categories and the two
 * taxonomies have never been fully aligned.
 */
export function filterAisleRows<T extends AisleRow>(rows: readonly T[], query: AisleQuery): T[] {
  const category = query.category.trim().toLowerCase();
  const search = query.search.trim().toLowerCase();

  return rows.filter((row) => {
    if (category.length > 0 && category !== ALL) {
      const name = row.category_name.toLowerCase();
      if (!name.includes(category) && !category.includes(name)) return false;
    }
    if (search.length > 0) {
      const haystack = `${row.name} ${row.brand ?? ''} ${row.category_name}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

/**
 * Order the products inside one aisle.
 *
 * 1. **In stock first.** A sold-out item at the head of a band is the first thing
 *    a customer taps and the only thing they cannot buy.
 * 2. **Then bigger discount.** Within what is buyable, the value story leads —
 *    this is a mandi-priced shop, and the price is the pitch.
 * 3. **Then name.** Deterministic, so the band does not reshuffle between
 *    renders and nothing appears to move under the thumb.
 *
 * Sold-out rows are kept, at the end: hiding them would make the shop look like
 * it never stocked the item, and a customer who came for it would leave instead
 * of waiting.
 */
export function orderAisleItems<T extends AisleRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const aOut = a.available_to_sell <= 0;
    const bOut = b.available_to_sell <= 0;
    if (aOut !== bOut) return aOut ? 1 : -1;
    const diff = discountRatio(b) - discountRatio(a);
    if (diff !== 0) return diff;
    // Duplicate names are normal (two 1kg packs, two units of the same item from
    // different ids) and `localeCompare` alone leaves those tied — the sort then
    // falls back to arrival order, and the same aisle reshuffles whenever the
    // backend returns rows in a different order. The id makes the order total.
    const byName = a.name.localeCompare(b.name);
    if (byName !== 0) return byName;
    return a.product_id.localeCompare(b.product_id);
  });
}

/**
 * Build the street: one aisle per category, biggest first.
 *
 * Ordering: most items first, then alphabetical. The biggest shop window takes
 * the top of the street because that is what the store actually sells most of,
 * and it means the first thing on the screen is never a band with one lonely
 * item in it. Ties break on name so the order is stable across loads.
 */
export function buildAisles<T extends AisleRow>(rows: readonly T[], query: AisleQuery): Aisle<T>[] {
  const visible = filterAisleRows(rows, query);
  const groups = new Map<string, T[]>();

  for (const row of visible) {
    // A row with no category still has to be reachable: it goes under a real
    // band rather than vanishing from Explore entirely.
    const title = row.category_name.trim().length > 0 ? row.category_name.trim() : 'Other';
    const key = title.toLowerCase();
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }

  const aisles: Aisle<T>[] = [];
  for (const [id, items] of groups) {
    const ordered = orderAisleItems(items);
    const inStock = ordered.filter((row) => row.available_to_sell > 0).length;
    aisles.push({
      id,
      title: ordered[0].category_name.trim().length > 0 ? ordered[0].category_name.trim() : 'Other',
      items: ordered,
      inStock,
      soldOut: inStock === 0,
    });
  }

  return aisles.sort((a, b) => {
    if (b.inStock !== a.inStock) return b.inStock - a.inStock;
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return a.title.localeCompare(b.title);
  });
}

/**
 * The Aisle Index — the chips across the top.
 *
 * Not a category rail and not a filter menu: a **jump index**, with a count per
 * band, so a customer can see the shape of the whole street before scrolling it
 * and reach a band in one tap. `all` is always first and always present.
 *
 * Counts are in-stock counts, not row counts: "12" that opens a band where four
 * of the twelve are sold out is a number that lied.
 */
export function buildAisleIndex<T extends AisleRow>(
  aisles: readonly Aisle<T>[],
): Array<{ id: string; label: string; count: number }> {
  const total = aisles.reduce((sum, aisle) => sum + aisle.inStock, 0);
  return [
    { id: ALL, label: 'All', count: total },
    ...aisles.map((aisle) => ({
      id: aisle.id,
      label: aisle.title,
      count: aisle.inStock,
    })),
  ];
}

/** The id `buildAisleIndex` gives the "show everything" chip. */
export const ALL_AISLES = ALL;

/**
 * Merge multi-store listings for the same product into a single card per SKU:
 * in-stock beats sold-out, lower selling price beats higher, faster ETA breaks
 * ties, and `shop_count` carries the exact count of distinct stores offering it.
 */
export function mergeStoreOffers<T extends AisleRow>(rows: readonly T[]): T[] {
  const bestById = new Map<string, T>();
  const shopsById = new Map<string, Set<string>>();

  for (const row of rows) {
    const shops = shopsById.get(row.product_id) ?? new Set<string>();
    shops.add(row.store_id);
    shopsById.set(row.product_id, shops);

    const prev = bestById.get(row.product_id);
    if (!prev) {
      bestById.set(row.product_id, row);
      continue;
    }
    const rowInStock = row.available_to_sell > 0;
    const prevInStock = prev.available_to_sell > 0;
    const rowEta = row.eta_min_minutes ?? 25;
    const prevEta = prev.eta_min_minutes ?? 25;
    const wins =
      (rowInStock && !prevInStock) ||
      (rowInStock === prevInStock &&
        (row.selling_price_paise < prev.selling_price_paise ||
          (row.selling_price_paise === prev.selling_price_paise && rowEta < prevEta)));
    if (wins) bestById.set(row.product_id, row);
  }

  return Array.from(bestById.values()).map((row) => ({
    ...row,
    shop_count: shopsById.get(row.product_id)?.size ?? 1,
  }));
}
