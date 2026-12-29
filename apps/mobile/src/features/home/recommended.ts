/**
 * "Aapke liye" — the home rail fed by `get_recommended_products()`.
 *
 * The backend has returned repeat-purchase suggestions (then store bestsellers)
 * since migration 011 and the app never called it. This module is the pure half:
 * which store to ask about, and how the RPC's rows become cards.
 *
 * ## What it must never do
 *
 * - **Never invent a product.** The RPC returns only `product_id`,
 *   `product_name_snapshot`, `unit_label`, `score` and `repeat_purchase` — no
 *   price, no stock, no image. Every row is resolved against today's live
 *   catalogue, exactly like Buy Again and Recently viewed; an id the catalogue no
 *   longer serves simply drops out.
 * - **Never repeat a card already on the page.** Ids shown in the rails above
 *   (breakfast, Buy Again, Zaff Fresh) and sold-out rows are dropped, and the
 *   shelf builder adds this rail's ids to `railIds` so the feed skips them too.
 * - **Never render an empty rail.** An empty list returns `[]`; the caller hides
 *   the section when the list is empty.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';

/** How many cards the rail holds. Short on purpose: it is a hint, not a shelf. */
export const RECOMMENDED_RAIL_LIMIT = 7;

/** Ask for a few more than are shown so dropped rows do not leave the rail short. */
export const RECOMMENDED_FETCH_LIMIT = 16;

/**
 * The store whose recommendations are most likely to be in the loaded catalogue:
 * the one that owns the most products on screen. Null when nothing is loaded.
 */
export function primaryStoreId(products: readonly CatalogueProduct[]): string | null {
  const counts = new Map<string, number>();
  for (const product of products) {
    const id = product.store_id;
    if (typeof id !== 'string' || id.length === 0) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [id, count] of counts) {
    if (count > bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Turn the RPC's `jsonb` array into live catalogue cards, in the order the
 * server ranked them.
 *
 * The shape is tolerated loosely on purpose: the RPC is `jsonb`, so a future
 * field rename or a malformed row must drop that row, not crash the home screen.
 */
export function buildRecommendedRail(
  rows: unknown,
  products: readonly CatalogueProduct[],
  excludeIds: ReadonlySet<string>,
  limit = RECOMMENDED_RAIL_LIMIT,
): CatalogueProduct[] {
  if (!Array.isArray(rows) || rows.length === 0 || limit <= 0) return [];
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const seen = new Set<string>();
  const out: CatalogueProduct[] = [];

  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const id = (row as { product_id?: unknown }).product_id;
    if (typeof id !== 'string' || id.length === 0) continue;
    if (seen.has(id) || excludeIds.has(id)) continue;
    const product = byId.get(id);
    if (!product || product.available_to_sell <= 0) continue;
    seen.add(id);
    out.push(product);
    if (out.length >= limit) break;
  }
  return out;
}
