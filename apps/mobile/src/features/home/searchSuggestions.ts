/**
 * The home search box's dataset: products, nearby shops, and category tiles.
 *
 * Pure function, no React. It lived inline as a `useMemo` inside
 * `CustomerHomeScreen`, which made it untestable and invisible — the search box
 * was silently suggesting the five old home tiles long after the grid had moved
 * to sixteen, because nothing pointed at the two lists being different.
 *
 * Now the categories come from `categoryTiles.ts`, the same source the grid
 * renders, so a tile and its suggestion cannot drift apart.
 */
import type { SearchItem } from '../../components/SearchBar.tsx';
import { ALL_CATEGORY_META } from '../catalogue/categoryMeta.ts';
import type { CatalogueProduct } from '@zaff-it/shared/types';

export type NearbyStore = {
  id: string;
  name: string;
  city: string;
  is_open: boolean;
};

export function buildSearchSuggestions(
  products: ReadonlyArray<CatalogueProduct>,
  stores: ReadonlyArray<NearbyStore>,
): SearchItem[] {
  const items: SearchItem[] = [];

  for (const p of products) {
    items.push({
      id: p.product_id,
      title: p.name,
      subtitle: p.store_name,
      type: 'product',
      keywords: [p.category_name, p.unit_label],
      isAvailable: p.available_to_sell > 0,
    });
  }

  for (const st of stores) {
    items.push({
      id: st.id,
      title: st.name,
      subtitle: st.city,
      type: 'shop',
      isAvailable: st.is_open,
    });
  }

  for (const c of ALL_CATEGORY_META) {
    const label = c.title.replace(/\n/g, ' ');
    const catalogue = c.catalogueCategories[0];
    items.push({
      id: c.id,
      title: label,
      /* A tile with no catalogue row says so, rather than pretending to a store aisle. */
      subtitle: catalogue ?? 'Coming soon',
      type: 'category',
      keywords: [label, ...c.catalogueCategories],
      isAvailable: c.catalogueCategories.length > 0,
    });
  }

  return items;
}
