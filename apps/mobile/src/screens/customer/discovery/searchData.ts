/**
 * Search screen data — the row shapes the RPCs return and the display-only
 * hints shown under the search bar.
 *
 * Lifted out of `UniversalSearchScreen` by the line-budget rule (the screen was
 * at 914 lines, cap 907): none of this is JSX or state, and it changes for
 * reasons the screen does not — a new RPC column, a new suggested prompt.
 */

import { dietParam, parseDiet, type SearchDiet } from '@/features/catalogue/diet';

export type SearchRow = {
  product_id: string;
  store_id: string;
  store_name: string;
  name: string;
  brand: string | null;
  image_url: string | null;
  category_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
  /**
   * Veg / non-veg / egg, from `products.dietary`. `null` means nobody has
   * recorded it — and that is a third state, not a missing value: an unrecorded
   * item gets no mark and appears in neither filter. The product page used to
   * read `is_veg` instead, which a bad import had set to false on poha.
   */
  dietary: SearchDiet | null;
};

export type { SearchDiet } from '@/features/catalogue/diet';

/**
 * The filter the customer picks. `'all'` is the default and sends `null`, so the
 * RPC's own default applies rather than the word "all".
 */
export type { SearchDietFilter } from '@/features/catalogue/diet';

export { dietParam };

/**
 * A2 — the server row's shape, mapped once.
 *
 * This mapping used to live inline in `runSearch`. It now runs for the first page
 * AND for every "load more" page, and a duplicated mapper is how a field quietly
 * goes missing on page two (the `category_name` of every third card, typically).
 */
export function mapSearchRow(row: Record<string, unknown>): SearchRow {
  return {
    product_id: String(row.product_id),
    store_id: String(row.store_id),
    store_name: String(row.store_name ?? ''),
    name: String(row.name),
    brand: typeof row.brand === 'string' ? row.brand : null,
    image_url: typeof row.image_url === 'string' && row.image_url.length > 0 ? row.image_url : null,
    category_name: String(row.category_name ?? ''),
    unit_label: String(row.unit_label ?? '1 unit'),
    mrp_paise: Math.trunc(Number(row.mrp_paise ?? 0)),
    selling_price_paise: Math.trunc(Number(row.selling_price_paise ?? 0)),
    available_to_sell: Math.trunc(Number(row.available_to_sell ?? 0)),
    dietary: parseDiet(row.dietary),
  };
}

/**
 * A2 — one page is 40 rows, which is also the RPC's per-call ceiling.
 * A larger `p_limit` is clamped to 100 server-side, so asking for more here
 * would produce a page that is not the size it claims to be.
 */
export const SEARCH_PAGE_SIZE = 40;

/** A2 — the four sort chips. Value is passed straight to `search_products(p_sort)`. */
export type SearchSortMode = 'relevance' | 'price_up' | 'price_down' | 'discount';

export type SponsoredRow = {
  campaign_id: string;
  headline: string;
  store_id: string;
  store_name: string;
  product_id: string;
  product_name: string;
  unit_label: string;
  mrp_paise: number;
  selling_price_paise: number;
  available_to_sell: number;
};

/**
 * Display-only intent hints (subset). The authoritative synonym dictionary
 * lives server-side (public.search_synonyms) and powers actual matching;
 * this map just explains to the user what their Hindi/Hinglish query matched.
 */
export const INTENT_HINTS: Record<string, string> = {
  doodh: 'Milk',
  dudh: 'Milk',
  दूध: 'Milk',
  makkhan: 'Butter',
  मक्खन: 'Butter',
  aata: 'Atta',
  आटा: 'Atta',
  chawal: 'Rice',
  चावल: 'Rice',
  chaawal: 'Rice',
  namak: 'Salt',
  नमक: 'Salt',
  tel: 'Oil',
  तेल: 'Oil',
  biskut: 'Biscuit',
  बिस्कुट: 'Biscuit',
  aalu: 'Potato',
  aloo: 'Potato',
  आलू: 'Potato',
  pyaaz: 'Onion',
  pyaz: 'Onion',
  प्याज़: 'Onion',
  tamatar: 'Tomato',
  टमाटर: 'Tomato',
};

export const SUGGESTED_PROMPTS = [
  { id: 'milk', label: '🥛 Doodh / Milk', query: 'milk' },
  { id: 'atta', label: '🌾 Atta', query: 'atta' },
  { id: 'butter', label: '🧈 Butter', query: 'butter' },
  { id: 'rice', label: '🍚 Chawal / Rice', query: 'rice' },
  { id: 'salt', label: '🧂 Namak / Salt', query: 'salt' },
  { id: 'oil', label: '🛢️ Tel / Oil', query: 'oil' },
];
