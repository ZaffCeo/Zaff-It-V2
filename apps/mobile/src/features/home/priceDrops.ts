/**
 * "Price drops" — the home rail fed by `get_price_drops(limit)` (migration 181).
 *
 * The RPC returns the latest genuine drops (`new < previous`), one per
 * store_product, with product id, prices and change time. This module is the
 * pure half: it resolves those rows against today's live catalogue and keeps
 * only what the rail may honestly show.
 *
 * ## What it must never do
 *
 * - **Never invent a saving.** A row without a positive drop or with a change
 *   older than `PRICE_DROP_MAX_AGE_DAYS` is dropped, using the same
 *   `describePriceDrop` rule as the product page.
 * - **Never show another store's saving.** The RPC returns one row per
 *   store_product, but a card shows one live catalogue row. The row is kept
 *   only when its `current_paise` equals that card's `selling_price_paise`.
 * - **Never show a dead or repeated card.** The product must exist in today's
 *   catalogue and be in stock; ids already shown above the rail are excluded.
 * - **Never render an empty rail.** An empty list returns `[]`; Home hides the
 *   section when the list is empty.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';
import { describePriceDrop } from '../catalog/pdp/priceDrop.ts';

/** How many cards the rail holds. Short on purpose: it is a hint, not a shelf. */
export const PRICE_DROP_RAIL_LIMIT = 7;

/** Ask for a few more than are shown so dropped rows do not leave the rail short. */
export const PRICE_DROP_FETCH_LIMIT = 16;

export interface PriceDropCard {
  product: CatalogueProduct;
  /** Whole rupees off, always at least 1. */
  lessRupees: number;
}

const toNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Turn the RPC's rows into live catalogue cards, newest drop first.
 *
 * The shape is tolerated loosely on purpose: a malformed row must drop that
 * row, not crash the home screen.
 */
export function buildPriceDropRail(
  rows: unknown,
  products: readonly CatalogueProduct[],
  excludeIds: ReadonlySet<string>,
  limit = PRICE_DROP_RAIL_LIMIT,
  now: Date = new Date(),
): PriceDropCard[] {
  if (!Array.isArray(rows) || rows.length === 0 || limit <= 0) return [];
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const seen = new Set<string>();
  const out: PriceDropCard[] = [];

  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const r = row as Record<string, unknown>;
    const id = r.product_id;
    if (typeof id !== 'string' || id.length === 0) continue;
    if (seen.has(id) || excludeIds.has(id)) continue;
    const product = byId.get(id);
    if (!product || product.available_to_sell <= 0) continue;

    const currentPaise = toNumber(r.current_paise);
    if (currentPaise === null || currentPaise !== product.selling_price_paise) continue;

    const changedAt = typeof r.changed_at === 'string' ? r.changed_at : null;
    const drop = describePriceDrop(toNumber(r.previous_paise), currentPaise, changedAt, now);
    if (!drop || drop.dropRupees < 1) continue;

    seen.add(id);
    out.push({ product, lessRupees: drop.dropRupees });
    if (out.length >= limit) break;
  }
  return out;
}
