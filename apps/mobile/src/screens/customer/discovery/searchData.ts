/**
 * Search screen data — the row shapes the RPCs return and the display-only
 * hints shown under the search bar.
 *
 * Lifted out of `UniversalSearchScreen` by the line-budget rule (the screen was
 * at 914 lines, cap 907): none of this is JSX or state, and it changes for
 * reasons the screen does not — a new RPC column, a new suggested prompt.
 */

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
};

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
  doodh: 'Milk', dudh: 'Milk', 'दूध': 'Milk',
  makkhan: 'Butter', 'मक्खन': 'Butter',
  aata: 'Atta', 'आटा': 'Atta',
  chawal: 'Rice', 'चावल': 'Rice', chaawal: 'Rice',
  namak: 'Salt', 'नमक': 'Salt',
  tel: 'Oil', 'तेल': 'Oil',
  biskut: 'Biscuit', 'बिस्कुट': 'Biscuit',
  aalu: 'Potato', aloo: 'Potato', 'आलू': 'Potato',
  pyaaz: 'Onion', pyaz: 'Onion', 'प्याज़': 'Onion',
  tamatar: 'Tomato', 'टमाटर': 'Tomato',
};

export const SUGGESTED_PROMPTS = [
  { id: 'milk', label: '🥛 Doodh / Milk', query: 'milk' },
  { id: 'atta', label: '🌾 Atta', query: 'atta' },
  { id: 'butter', label: '🧈 Butter', query: 'butter' },
  { id: 'rice', label: '🍚 Chawal / Rice', query: 'rice' },
  { id: 'salt', label: '🧂 Namak / Salt', query: 'salt' },
  { id: 'oil', label: '🛢️ Tel / Oil', query: 'oil' },
];
