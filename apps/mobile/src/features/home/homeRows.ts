/**
 * How the home product grid is chunked, and where the Ask Zaffy CTA lands.
 *
 * This is deliberately a *pure* module: no React, no React Native, no imports
 * that touch either. It runs under `node --test` unchanged, which is the whole
 * point — the bug that shipped to production was invisible to a screenshot and
 * invisible to the old test, because the rule lived in a 3,742-line screen and
 * could only be checked by grepping its text.
 *
 * ## Why rows and not a flat list
 *
 * The grid is two columns. A full-width banner inside `numColumns={2}` gets
 * squeezed into half a column, so the chunking happens *before* the list: this
 * module emits `pair` rows (a product, or two) and inserts one `banner` row.
 */

import type { CatalogueProduct } from '@zaff-it/shared/types';

/**
 * Depth of the Ask Zaffy CTA, in grid rows.
 *
 * Founder spec: the card arrives "4–5 scrolls in" — the depth where a user who
 * has not found anything is ready to be offered help instead of more products.
 * A grid row is ~200dp (96dp visual box + name, price, stepper) and the list
 * header is ~2.1 screens tall, so four rows put the card around the fifth
 * screenful. Expressed in rows, not pixels, so it survives a card-height change.
 */
export const ASK_ZAFFY_AFTER_ROWS = 4;

/** Products per grid row. The list is not `numColumns={2}`; it chunks here. */
export const GRID_COLUMNS = 2;

/**
 * One item in the home list.
 *
 * `pair` holds the products for one row; `banner` is the full-width CTA break.
 */
export type HomeRow =
  | { kind: 'pair'; key: string; items: CatalogueProduct[] }
  | { kind: 'banner'; key: string };

/** The banner row's key, so it can never collide with a product-derived key. */
export const ASK_ZAFFY_ROW_KEY = 'ask-zaffy-banner';

/**
 * Chunk products into grid rows and place the Ask Zaffy CTA.
 *
 * ## The depth is a *minimum*, not an exact row
 *
 * The first version only inserted the banner when there were more than
 * `ASK_ZAFFY_AFTER_ROWS * 2` products, so a 6-item catalogue — which is what
 * production actually serves, because the home screen loads a single store —
 * showed no banner at all. The CTA was invisible in the only environment that
 * matters. The rule is now: place it at `ASK_ZAFFY_AFTER_ROWS` when the
 * catalogue reaches that deep, otherwise at the end of the grid. Either way the
 * card appears exactly once, after the products the user has already scanned.
 *
 * An empty catalogue gets no banner: there is nothing the user failed to find,
 * and the screen has its own empty state.
 *
 * @param products Already filtered by category and search, in display order.
 */
export function buildHomeRows(products: readonly CatalogueProduct[]): HomeRow[] {
  const rows: HomeRow[] = [];

  for (let i = 0; i < products.length; i += GRID_COLUMNS) {
    const slice = products.slice(i, i + GRID_COLUMNS);
    rows.push({ kind: 'pair', key: `row-${slice[0].product_id}`, items: slice });
  }

  if (rows.length === 0) return rows;

  // The requested depth, clamped to the last row: a short catalogue gets the
  // card at its end rather than not at all.
  const insertAt = Math.min(ASK_ZAFFY_AFTER_ROWS, rows.length);
  rows.splice(insertAt, 0, { kind: 'banner', key: ASK_ZAFFY_ROW_KEY });

  return rows;
}

/** True when the row is the CTA — narrows the type at the render call site. */
export function isBannerRow(row: HomeRow): row is Extract<HomeRow, { kind: 'banner' }> {
  return row.kind === 'banner';
}

/**
 * Which products match the active category chip and the search box.
 *
 * Category matching is intentionally loose in both directions: the chip says
 * "Zaff Mart" while the row says "Kirana & Atta", and vice versa. Tightening
 * this to equality broke category browsing once already.
 */
export function filterCatalogue(
  products: readonly CatalogueProduct[],
  selectedCategory: string,
  searchQuery: string,
): CatalogueProduct[] {
  const category = selectedCategory.trim().toLowerCase();
  const query = searchQuery.trim().toLowerCase();

  return products.filter((item) => {
    const itemCategory = item.category_name.toLowerCase();
    const matchesCategory =
      category.length === 0 || category === 'all'
        || itemCategory.includes(category)
        || category.includes(itemCategory);

    const matchesSearch =
      query.length === 0
      || item.name.toLowerCase().includes(query)
      || item.store_name.toLowerCase().includes(query)
      || itemCategory.includes(query);

    return matchesCategory && matchesSearch;
  });
}
