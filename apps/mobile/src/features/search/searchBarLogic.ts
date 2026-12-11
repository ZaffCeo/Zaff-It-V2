/**
 * Search bar logic, with no React in it.
 *
 * Everything the search bar *decides* — what a query matches, how the four smart
 * filters are defined, how many records each filter would show, how a count is
 * abbreviated, what the popular searches are — lives here as pure functions. The
 * components that draw the bar (`AuroraSearchField`, `SmartFilterPills`,
 * `SearchSuggestionsPanel`) and the hook that owns the state (`SearchBar`) only
 * pass values through.
 *
 * ## Why this split, and what it fixes
 *
 * The old bar was one 659-line file in which the synonym table, the scorer, the
 * AsyncStorage history, the filter definitions and 400 lines of style were
 * interleaved. Three consequences, all of which this file exists to prevent:
 *
 *   - The **filter counts** could not exist at all: the chips showed labels and
 *     nothing else, because there was nowhere to compute "how many shops" without
 *     re-walking the catalogue inside a render.
 *   - The scorer could only be tested by mounting a component and typing into it.
 *   - Any visual change — and the brief asks for a whole new visual — had to edit,
 *     and risk, the synonym table sitting 300 lines above it.
 *
 * Now a visual change touches a component, a matching change touches a function,
 * and the counts are a number the bar can print.
 */

export type SearchItem = {
  id: string;
  title: string;
  subtitle?: string;
  type: 'product' | 'shop' | 'category' | 'service';
  keywords?: string[];
  isAvailable?: boolean;
  distanceKm?: number;
};

/** The four smart filters, in the order the brief puts them on screen. */
export type SearchFilterId = 'all' | 'product' | 'shop' | 'service';

/** Dictionary keys the pills read. Kept narrow so the bar cannot grow copy by accident. */
export type SearchFilterLabelKey =
  'filterAll' | 'filterProducts' | 'filterShops' | 'filterServices';

export interface SearchFilterDef {
  id: SearchFilterId;
  labelKey: SearchFilterLabelKey;
  /**
   * The pill's leading glyph. `zaffy` is the assistant's mark, which takes the
   * design's sparkle slot so the brand — not a generic AI star — is the thing that
   * says "everything".
   */
  icon: 'zaffy' | 'bag' | 'store' | 'service';
  /** Which `SearchItem.type` values this filter keeps. `null` keeps everything. */
  keeps: ReadonlyArray<SearchItem['type']> | null;
}

/**
 * The filter row.
 *
 * `all` is deliberately first and is the only pill with the filled treatment: it is
 * the default, and a row of four equally-dark pills makes the customer read four
 * labels to work out which one is on.
 *
 * `product` keeps `category` rows too, because a category is how this catalogue
 * groups products — a customer filtering to Products expects "Dairy & Milk" to
 * survive.
 */
export const SEARCH_FILTERS: readonly SearchFilterDef[] = [
  { id: 'all', labelKey: 'filterAll', icon: 'zaffy', keeps: null },
  { id: 'product', labelKey: 'filterProducts', icon: 'bag', keeps: ['product', 'category'] },
  { id: 'shop', labelKey: 'filterShops', icon: 'store', keeps: ['shop'] },
  { id: 'service', labelKey: 'filterServices', icon: 'service', keeps: ['service'] },
];

/**
 * Popular searches, shown while the field is focused and empty.
 *
 * Real Makrana basket staples in Romanised Hindi, matching how customers type.
 * They are suggestions to *tap*, not invented statistics — nothing here claims to
 * be "most searched", it is simply a starting point for somebody with no history.
 */
export const POPULAR_SEARCHES: readonly string[] = [
  'Aloo',
  'Pyaaz',
  'Tamatar',
  'Doodh',
  'Atta',
  'Chawal',
];

/**
 * Spelling variants the catalogue and the customer disagree about.
 *
 * Three scripts, one product: somebody typing "आलू", "aloo" or "potato" is asking
 * the same question. Deliberately a hand-written table and not a stemmer — this
 * catalogue has twenty-odd staples where the mismatch actually happens, and a
 * stemmer would also merge things that must stay apart ("atta" / "atta chakki").
 */
export const SEARCH_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  aloo: ['आलू', 'potato'],
  आलू: ['aloo', 'potato'],
  potato: ['aloo', 'आलू'],
  pyaaz: ['pyaz', 'प्याज', 'onion'],
  pyaz: ['pyaaz', 'प्याज', 'onion'],
  प्याज: ['pyaaz', 'pyaz', 'onion'],
  onion: ['pyaaz', 'pyaz', 'प्याज'],
  tamatar: ['टमाटर', 'tomato'],
  टमाटर: ['tamatar', 'tomato'],
  tomato: ['tamatar', 'टमाटर'],
  doodh: ['दूध', 'milk'],
  दूध: ['doodh', 'milk'],
  milk: ['doodh', 'दूध'],
  atta: ['आटा', 'flour'],
  आटा: ['atta', 'flour'],
  chawal: ['चावल', 'rice'],
  चावल: ['chawal', 'rice'],
  rice: ['chawal', 'चावल'],
  kela: ['केला', 'banana'],
  केला: ['kela', 'banana'],
  banana: ['kela', 'केला'],
};

/** Lower-case, punctuation-free, single-spaced. The one normalisation everything uses. */
export function normalizeQuery(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[.,!?]/g, '')
    .replace(/\s+/g, ' ');
}

/** The query plus every recorded variant of each of its words. */
export function expandQuery(query: string): string[] {
  const words = normalizeQuery(query).split(' ').filter(Boolean);
  const expanded = new Set(words);
  for (const word of words) {
    for (const synonym of SEARCH_SYNONYMS[word] ?? []) expanded.add(normalizeQuery(synonym));
  }
  return Array.from(expanded);
}

/** How many records a filter would show. `null` keeps everything. */
export function countForFilter(items: readonly SearchItem[], filter: SearchFilterDef): number {
  if (!filter.keeps) return items.length;
  return items.reduce((count, item) => (filter.keeps!.includes(item.type) ? count + 1 : count), 0);
}

/**
 * The four counts, one per pill.
 *
 * Computed from the *same* array the bar searches, so a pill can never advertise a
 * number the search would not return. This is the whole reason the counts are a
 * function here instead of a hard-coded "2.4k" on the design.
 */
export function countSearchItems(items: readonly SearchItem[]): Record<SearchFilterId, number> {
  const counts = { all: 0, product: 0, shop: 0, service: 0 } as Record<SearchFilterId, number>;
  for (const filter of SEARCH_FILTERS) {
    counts[filter.id] = countForFilter(items, filter);
  }
  return counts;
}

/**
 * Abbreviates a count the way the design does: `2.4k`, `480`, `1.1k`.
 *
 * Indian retail reads thousands in `k`, and a five-digit badge would push the pill
 * wider than the label beside it. Rounds *down* to one decimal so the pill never
 * promises more results than exist (2,499 shows as `2.4k`, not `2.5k`).
 */
export function formatCountLabel(count: number): string {
  if (!Number.isFinite(count) || count < 0) return '0';
  if (count < 1000) return String(Math.trunc(count));
  const thousands = Math.floor(count / 100) / 10;
  return `${thousands % 1 === 0 ? thousands.toFixed(0) : thousands.toFixed(1)}k`;
}

/**
 * The count badge a pill shows, given the row's density.
 *
 * Below 360dp the row is compact: the inactive pills drop their badge so that All +
 * Products + Shops all fit inside the padded edge (see `SmartFilterPills`). The
 * *active* pill keeps its number — that is the one the customer just filtered to,
 * and hiding it would take away the answer they asked for.
 *
 * A badge is the only part of a pill that is decoration; the label is the control's
 * name, so a compact row never loses a name.
 */
export function pillBadgeLabel(count: number, active: boolean, compact: boolean): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  if (compact && !active) return '';
  return formatCountLabel(count);
}

/**
 * Ranks the catalogue against a query for one filter.
 *
 * Two rules, both learnt from the old bar's behaviour:
 *   - **Availability first.** A sold-out product that matches perfectly is still
 *     not what the customer can buy right now.
 *   - **Then distance**, for shops and services. Twenty nearby dairy shops are not
 *     equal, and the nearest one is the answer nine times out of ten.
 *
 * An empty query returns nothing — the panel shows history and popular searches
 * instead, which is a different question with a different answer.
 */
export function searchItems(
  items: readonly SearchItem[],
  query: string,
  filterId: SearchFilterId,
  limit = 7,
): SearchItem[] {
  const expanded = expandQuery(query);
  if (expanded.length === 0) return [];

  const filter = SEARCH_FILTERS.find((entry) => entry.id === filterId) ?? SEARCH_FILTERS[0];

  return items
    .filter((item) => {
      if (filter.keeps && !filter.keeps.includes(item.type)) return false;
      const haystack = normalizeQuery(
        [item.title, item.subtitle ?? '', ...(item.keywords ?? [])].join(' '),
      );
      return expanded.some((word) => haystack.includes(word));
    })
    .sort((a, b) => {
      const availability = Number(b.isAvailable !== false) - Number(a.isAvailable !== false);
      if (availability !== 0) return availability;
      return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
    })
    .slice(0, limit);
}
