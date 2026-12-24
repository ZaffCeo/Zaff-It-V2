/**
 * Saved searches, matched in the app exactly the way the database matches them.
 *
 * The SQL trigger (`242_saved_searches_and_reports.sql`) decides who gets an alert; this
 * file decides what the customer sees before that alert arrives ("3 naye match") and what
 * a saved chip does when tapped. Two matchers would drift, so the rules are written once
 * here and mirrored in `property_saved_search_matches` / `reuse_saved_search_matches`,
 * with the same odd cases spelled out in both:
 *
 *   * `all` and a missing intent mean the same thing;
 *   * a monthly budget never hides a sale, because a ₹10,000 cap on a ₹35-lakh house is
 *     the filter misfiring, not the customer's opinion;
 *   * a bedroom floor drops plots and shops (no bedrooms) instead of counting them as 0;
 *   * a "sell" search matches a listing that offers `both`, because that seller will take
 *     either offer.
 *
 * Structural types, no `@/` imports: `node --test` loads this file directly.
 */

export type SavedSearchVertical = 'reuse' | 'property';

export interface PropertySearchFilters {
  intent?: 'rent' | 'sale' | 'commercial' | 'all';
  query?: string;
  maxRentPaise?: number | null;
  minBhk?: number | null;
}

export interface ReuseSearchFilters {
  deal?: 'sell' | 'rent';
  category?: string | null;
  query?: string;
  maxPricePaise?: number | null;
}

export type SavedSearchFilters = PropertySearchFilters | ReuseSearchFilters;

export interface SavedSearchRow {
  id: string;
  vertical: SavedSearchVertical;
  label: string;
  filters: SavedSearchFilters;
  last_notified_at: string | null;
  created_at: string;
}

/** The row fields the property matcher reads — a subset of `PropertyListing`. */
export interface PropertyMatchRow {
  intent: 'rent' | 'sale' | 'commercial';
  locality: string;
  title: string;
  address_hint?: string | null;
  price_paise: number;
  bhk: number | null;
  created_at: string;
}

/** The row fields the ReUse matcher reads — a subset of `ReuseListing`. */
export interface ReuseMatchRow {
  deal: 'sell' | 'rent' | 'both';
  category_slug: string;
  title: string;
  area?: string | null;
  price_paise: number | null;
  rent_per_day_paise: number | null;
  created_at: string;
}

const monthly = (intent: string) => intent === 'rent' || intent === 'commercial';

export function matchesProperty(filters: PropertySearchFilters, row: PropertyMatchRow): boolean {
  const intent = filters.intent ?? 'all';
  if (intent !== 'all' && row.intent !== intent) return false;
  const q = (filters.query ?? '').trim().toLowerCase();
  if (q.length > 0) {
    const hay = `${row.title} ${row.locality} ${row.address_hint ?? ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (
    filters.maxRentPaise !== null &&
    filters.maxRentPaise !== undefined &&
    monthly(row.intent) &&
    row.price_paise > filters.maxRentPaise
  ) {
    return false;
  }
  if (
    filters.minBhk !== null &&
    filters.minBhk !== undefined &&
    (row.bhk === null || row.bhk < filters.minBhk)
  ) {
    return false;
  }
  return true;
}

export function matchesReuse(filters: ReuseSearchFilters, row: ReuseMatchRow): boolean {
  if (filters.deal !== undefined && row.deal !== filters.deal && row.deal !== 'both') return false;
  if (filters.category && row.category_slug !== filters.category) return false;
  const q = (filters.query ?? '').trim().toLowerCase();
  if (q.length > 0) {
    const hay = `${row.title} ${row.area ?? ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (
    filters.maxPricePaise !== null &&
    filters.maxPricePaise !== undefined &&
    (row.price_paise === null || row.price_paise > filters.maxPricePaise)
  ) {
    return false;
  }
  return true;
}

/**
 * How many matches arrived since the customer last looked.
 *
 * `sinceIso` is the later of the search's creation and the last time this screen was
 * opened — the caller passes the number it has, so the badge can be recomputed offline
 * and never needs a server round trip to be honest.
 */
export function countNewMatches(
  vertical: 'property',
  rows: readonly PropertyMatchRow[],
  filters: PropertySearchFilters,
  sinceIso: string | null,
): number;
export function countNewMatches(
  vertical: 'reuse',
  rows: readonly ReuseMatchRow[],
  filters: ReuseSearchFilters,
  sinceIso: string | null,
): number;
export function countNewMatches(
  vertical: SavedSearchVertical,
  rows: readonly (PropertyMatchRow | ReuseMatchRow)[],
  filters: SavedSearchFilters,
  sinceIso: string | null,
): number {
  return rows.filter((row) => {
    if (sinceIso !== null && row.created_at <= sinceIso) return false;
    return vertical === 'property'
      ? matchesProperty(filters as PropertySearchFilters, row as PropertyMatchRow)
      : matchesReuse(filters as ReuseSearchFilters, row as ReuseMatchRow);
  }).length;
}

/**
 * A human label for a filter set, so the chip says what it does instead of "Search 2".
 * Built from the same fields the screen shows, and empty parts are skipped.
 */
export function describeFilters(
  vertical: SavedSearchVertical,
  filters: SavedSearchFilters,
  labels: {
    intentRent: string;
    intentSale: string;
    intentCommercial: string;
    dealSell: string;
    dealRent: string;
    bhk: string;
    anywhere: string;
  },
): string {
  const parts: string[] = [];
  if (vertical === 'property') {
    const f = filters as PropertySearchFilters;
    if (f.intent === 'rent') parts.push(labels.intentRent);
    if (f.intent === 'sale') parts.push(labels.intentSale);
    if (f.intent === 'commercial') parts.push(labels.intentCommercial);
    if (f.minBhk) parts.push(`${f.minBhk}+ ${labels.bhk}`);
    parts.push(f.query?.trim() ? f.query.trim() : labels.anywhere);
    return parts.join(' · ');
  }
  const f = filters as ReuseSearchFilters;
  if (f.deal === 'sell') parts.push(labels.dealSell);
  if (f.deal === 'rent') parts.push(labels.dealRent);
  if (f.category) parts.push(f.category);
  parts.push(f.query?.trim() ? f.query.trim() : labels.anywhere);
  return parts.join(' · ');
}

/** True when the filter set would match everything — saving it would be a no-op alert. */
export function isEmptyFilters(
  vertical: SavedSearchVertical,
  filters: SavedSearchFilters,
): boolean {
  if (vertical === 'property') {
    const f = filters as PropertySearchFilters;
    return (
      (f.intent === undefined || f.intent === 'all') &&
      (f.query ?? '').trim() === '' &&
      (f.maxRentPaise === null || f.maxRentPaise === undefined) &&
      (f.minBhk === null || f.minBhk === undefined)
    );
  }
  const f = filters as ReuseSearchFilters;
  return (
    f.deal === undefined &&
    !f.category &&
    (f.query ?? '').trim() === '' &&
    (f.maxPricePaise === null || f.maxPricePaise === undefined)
  );
}

/**
 * A saved filter set, shaped for the Property screen's own `PropertyFilters`.
 *
 * The screen keeps every field present (`intent: 'all'`, empty query, null caps) while a
 * saved row stores only what the customer chose; this fills the gaps in one place so the
 * chip never applies a half-filter.
 */
export function toPropertyFilters(filters: PropertySearchFilters): {
  intent: 'rent' | 'sale' | 'commercial' | 'all';
  query: string;
  maxRentPaise: number | null;
  minBhk: number | null;
} {
  return {
    intent: filters.intent ?? 'all',
    query: filters.query ?? '',
    maxRentPaise: filters.maxRentPaise ?? null,
    minBhk: filters.minBhk ?? null,
  };
}
