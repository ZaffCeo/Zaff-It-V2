/**
 * Catalogue filtering for the home feed.
 *
 * This module used to also plan the feed (chunk products into pairs, drop one
 * Ask Zaffy row after four of them). That planner was replaced by `feedPlan.ts`,
 * which distributes banners, sponsored stores, categories and the CTA through
 * the whole feed instead of stacking the commercial surfaces in the header and
 * placing a single CTA near the top. Keeping both planners would mean two
 * competing rules for the same list, so the old one is gone rather than left
 * dead — the tests that pinned it now pin the new schedule.
 *
 * What remains here is the filter, which is not about layout at all.
 */
import type { CatalogueProduct } from '@zaff-it/shared/types';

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
    const itemCategory = item.category_name.trim().toLowerCase();
    /*
     * `category.includes('')` is always true, so a product with no category used to
     * match *every* filter — "Dairy" would show a banana along with the milk. That
     * was invisible while the loader defaulted missing categories to 'Groceries',
     * and it became reachable the moment that default was made honest. An empty
     * category can only be matched by an empty filter.
     */
    const matchesCategory =
      category.length === 0 ||
      category === 'all' ||
      (itemCategory.length > 0 &&
        (itemCategory.includes(category) || category.includes(itemCategory)));

    const matchesSearch =
      query.length === 0 ||
      item.name.toLowerCase().includes(query) ||
      item.store_name.toLowerCase().includes(query) ||
      (itemCategory.length > 0 && itemCategory.includes(query));

    return matchesCategory && matchesSearch;
  });
}
