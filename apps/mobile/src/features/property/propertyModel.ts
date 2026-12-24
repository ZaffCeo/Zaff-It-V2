/**
 * Zaff Property — the row, the filters, and the money lines a card may print.
 *
 * Property is a different shape of thing from ReUse: a rental is a months-long
 * relationship and a sale is a years-long contract, so what matters is sqft,
 * deposit, brokerage and "kab se khaali" — not condition grading or "buy now".
 *
 * Two rules are encoded here, not in a comment somewhere else:
 *
 *   1. **Deposit and brokerage are separate lines.** A card that folds brokerage
 *      into the rent is how portals hide ₹11,000 inside a ₹4,000 room. `moneyLines`
 *      returns them apart, and brokerage 0 comes back as a value to print rather
 *      than disappearing — "0 brokerage" is the best news on a listing.
 *   2. **Nothing here can claim the property is verified.** There is no ownership
 *      column and no such function; `reraState` only says what the owner typed, and
 *      the page prints the "we do not check it" line from i18n.
 *
 * Pure, alias-free, so `node --test` imports it directly.
 */

export type PropertyIntent = 'rent' | 'sale' | 'commercial';
export type PropertyType =
  'flat' | 'house' | 'room' | 'pg' | 'shop' | 'office' | 'godown' | 'plot' | 'workshop';
export type PropertyFurnishing = 'unfurnished' | 'semi' | 'furnished';
export type PropertyReraStatus = 'not_applicable' | 'claimed' | 'verified' | 'unregistered';
export type PropertyLeadKind = 'visit' | 'broker' | 'legal' | 'typing' | 'stamp' | 'callback';

export interface PropertyListing {
  id: string;
  owner_id: string;
  intent: PropertyIntent;
  property_type: PropertyType;
  bhk: number | null;
  area_sqft: number | null;
  floor: number | null;
  total_floors: number | null;
  facing: string | null;
  age_years: number | null;
  furnishing: PropertyFurnishing;
  available_from: string | null;
  /** Monthly rent for rent/commercial, full asking price for sale. Integer paise. */
  price_paise: number;
  deposit_paise: number | null;
  brokerage_paise: number;
  locality: string;
  address_hint: string | null;
  amenities: string[];
  rera_number: string | null;
  rera_status: PropertyReraStatus;
  title: string;
  description: string | null;
  photo_urls: string[];
  is_demo: boolean;
  created_at: string;
}

export interface PropertyFilters {
  intent: PropertyIntent | 'all';
  /** Free text over locality, title and the address hint. Case-insensitive. */
  query: string;
  /** Monthly budget for rent/commercial. Ignored for sale, where it would be a lie. */
  maxRentPaise: number | null;
  minBhk: number | null;
}

export const PROPERTY_INTENTS: readonly PropertyIntent[] = ['rent', 'sale', 'commercial'];

export const EMPTY_FILTERS: PropertyFilters = {
  intent: 'all',
  query: '',
  maxRentPaise: null,
  minBhk: null,
};

const isMonthly = (intent: PropertyIntent) => intent === 'rent' || intent === 'commercial';

export function filterProperties(
  rows: readonly PropertyListing[],
  filters: PropertyFilters,
): PropertyListing[] {
  const q = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.intent !== 'all' && row.intent !== filters.intent) return false;
    if (q.length > 0) {
      const haystack = `${row.title} ${row.locality} ${row.address_hint ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    /* A budget chip only means something on a monthly price. Applying "under
     * ₹10,000" to a ₹35 lakh house would empty the sale tab and look broken. */
    if (
      filters.maxRentPaise !== null &&
      isMonthly(row.intent) &&
      row.price_paise > filters.maxRentPaise
    ) {
      return false;
    }
    if (filters.minBhk !== null && (row.bhk === null || row.bhk < filters.minBhk)) return false;
    return true;
  });
}

/** Newest first. */
export function sortProperties(rows: readonly PropertyListing[]): PropertyListing[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function countByIntent(
  rows: readonly PropertyListing[],
): Record<PropertyIntent | 'all', number> {
  const counts: Record<PropertyIntent | 'all', number> = {
    all: rows.length,
    rent: 0,
    sale: 0,
    commercial: 0,
  };
  for (const row of rows) counts[row.intent] += 1;
  return counts;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * `2027-01-05` → `5 Jan 2027`. Parsed by hand rather than `new Date`, because a
 * date-only string is UTC midnight and a phone in IST would print the day before.
 */
export function availableLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * The money lines, each labelled, never summed.
 *
 * `formatPaise` is passed in so this file stays free of the app's INR formatter.
 */
export function moneyLines(
  listing: PropertyListing,
  formatPaise: (paise: number) => string,
  rentSuffix: string,
): { primary: string; deposit: string | null; brokerage: string } {
  const primary = isMonthly(listing.intent)
    ? `${formatPaise(listing.price_paise)}${rentSuffix}`
    : formatPaise(listing.price_paise);
  const deposit =
    isMonthly(listing.intent) && listing.deposit_paise !== null && listing.deposit_paise > 0
      ? formatPaise(listing.deposit_paise)
      : null;
  return { primary, deposit, brokerage: formatPaise(listing.brokerage_paise) };
}

/**
 * What may be said about a RERA number. `verified` is an admin state written in
 * SQL; everything else is "the owner typed this", and the caller prints the
 * disclaimer next to it either way.
 */
export function reraState(listing: PropertyListing): 'none' | 'claimed' | 'verified' {
  if (listing.rera_status === 'verified' && listing.rera_number) return 'verified';
  if (listing.rera_status === 'claimed' && listing.rera_number) return 'claimed';
  return 'none';
}

/** "2 BHK · 650 sqft · semi-furnished · 1/3 floor" — only the parts that exist. */
export function specLine(listing: PropertyListing, labels: Record<string, string>): string {
  const parts: string[] = [];
  const kind = labels[listing.property_type] ?? listing.property_type;
  /* A plot or a shop has no bedrooms, so its type is the headline word; a flat
   * reads "2 BHK · flat", where the count leads because that is the question. */
  parts.push(listing.bhk !== null ? `${listing.bhk} ${labels.bhk} · ${kind}` : kind);
  if (listing.area_sqft !== null) parts.push(`${listing.area_sqft} ${labels.sqft}`);
  if (labels[listing.furnishing]) parts.push(labels[listing.furnishing]);
  if (listing.floor !== null && listing.total_floors !== null) {
    parts.push(`${listing.floor}/${listing.total_floors} ${labels.floor}`);
  }
  return parts.filter(Boolean).join(' · ');
}
