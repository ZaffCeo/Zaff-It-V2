/**
 * Zaff ReUse — the arithmetic and the rules, without a screen.
 *
 * Three things live here because they are the three ways this feature can go wrong
 * quietly:
 *
 *   1. **which listings a tab shows** — "Rent" must include an item that is offered
 *      for both, and "Buy" must include it too. Getting this wrong hides a listing
 *      from the person looking for exactly it;
 *   2. **what a card says a thing costs** — a rental has three numbers (a day rate, a
 *      deposit, and nothing else). Printing the day rate alone makes a ₹500 deposit
 *      a surprise at the doorstep;
 *   3. **whether a draft may be posted** — the same rules the table enforces, said in
 *      words, so a seller gets "add a price" instead of a database error.
 *
 * The validator deliberately mirrors `178_reuse_listings.sql`. Two copies of one rule
 * is a smell, but the alternative is showing a server error to a neighbour who is
 * trying to sell a chair; the database stays the authority and this is the courtesy.
 */

export type ReuseDeal = 'sell' | 'rent' | 'both';

export type ReuseListing = {
  id: string;
  seller_id: string;
  title: string;
  description: string | null;
  category_slug: string;
  deal: ReuseDeal;
  area: string | null;
  condition: 'new' | 'like_new' | 'good' | 'fair';
  price_paise: number | null;
  rent_per_day_paise: number | null;
  deposit_paise: number | null;
  image_url: string | null;
  created_at: string;
};

export type ReuseTab = 'all' | 'buy' | 'rent';

/** What the two filters actually mean, in one place. */
export function filterListings(listings: readonly ReuseListing[], tab: ReuseTab): ReuseListing[] {
  if (tab === 'all') return [...listings];
  if (tab === 'buy') {
    return listings.filter((l) => l.deal === 'sell' || l.deal === 'both');
  }
  return listings.filter((l) => l.deal === 'rent' || l.deal === 'both');
}

export type PriceLine = {
  /** The headline: "₹1,200" or "₹50 a day". */
  primary: string;
  /** Under it: "₹500 deposit" when the owner asks for one, else null. */
  secondary: string | null;
};

/**
 * What to print on a card.
 *
 * For `both`, sale is the headline and the day rate is the second line: an item that
 * is for sale *and* for rent is, in practice, offered for sale by someone who would
 * rather not store it — and the rent figure is the alternative, not the price.
 */
export function priceLine(
  listing: Pick<ReuseListing, 'deal' | 'price_paise' | 'rent_per_day_paise' | 'deposit_paise'>,
  formatPaise: (paise: number) => string,
  perDayTemplate: string,
  depositTemplate: string,
): PriceLine | null {
  const rent = (paise: number) => perDayTemplate.replace('{price}', formatPaise(paise));
  const deposit =
    listing.deposit_paise && listing.deposit_paise > 0
      ? depositTemplate.replace('{price}', formatPaise(listing.deposit_paise))
      : null;

  if (listing.deal === 'sell' && listing.price_paise !== null) {
    return { primary: formatPaise(listing.price_paise), secondary: null };
  }
  if (listing.deal === 'rent' && listing.rent_per_day_paise !== null) {
    return { primary: rent(listing.rent_per_day_paise), secondary: deposit };
  }
  if (listing.deal === 'both') {
    if (listing.price_paise !== null) {
      const alternative =
        listing.rent_per_day_paise !== null ? rent(listing.rent_per_day_paise) : null;
      return { primary: formatPaise(listing.price_paise), secondary: alternative ?? deposit };
    }
    if (listing.rent_per_day_paise !== null) {
      return { primary: rent(listing.rent_per_day_paise), secondary: deposit };
    }
  }
  /* A listing the constraints should have made impossible. Print nothing rather than
   * a card with no price on it. */
  return null;
}

export const REUSE_CATEGORIES = [
  'furniture',
  'appliances',
  'electronics',
  'books',
  'clothing',
  'kitchen',
  'kids',
  'tools',
  'sports',
  'other',
] as const;

export type ReuseCategory = (typeof REUSE_CATEGORIES)[number];
export type ReuseCondition = ReuseListing['condition'];
export const REUSE_CONDITIONS: ReuseCondition[] = ['new', 'like_new', 'good', 'fair'];

export type ReuseDraft = {
  title: string;
  description: string;
  category: ReuseCategory;
  deal: ReuseDeal;
  condition: ReuseCondition;
  /** Rupees as typed. Converted to paise on submit — the sheet takes what a person
   *  writes, not what the database stores. */
  priceRupees: string;
  rentRupees: string;
  depositRupees: string;
  area: string;
};

export const EMPTY_DRAFT: ReuseDraft = {
  title: '',
  description: '',
  category: 'other',
  deal: 'sell',
  condition: 'good',
  priceRupees: '',
  rentRupees: '',
  depositRupees: '',
  area: '',
};

export type DraftErrors = Partial<Record<keyof ReuseDraft, string>>;

/** Rupees typed by a person → paise, or null when it is not a number. */
export function rupeesToPaise(raw: string): number | null {
  const clean = raw.replace(/[₹,\s]/g, '');
  if (!clean) return null;
  const value = Number(clean);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

/**
 * May this be posted? Returns field → message, empty when it may.
 *
 * `messages` is passed in so the module stays language-free; the caller hands the
 * four sentences it has translations for.
 */
export function validateDraft(
  draft: ReuseDraft,
  messages: {
    title: string;
    price: string;
    rent: string;
    deposit: string;
    description: string;
  },
): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  if (title.length < 3 || title.length > 80) errors.title = messages.title;

  if (draft.deal === 'sell' || draft.deal === 'both') {
    const price = rupeesToPaise(draft.priceRupees);
    if (price === null || price < 1000) errors.priceRupees = messages.price;
  }
  if (draft.deal === 'rent' || draft.deal === 'both') {
    const rent = rupeesToPaise(draft.rentRupees);
    if (rent === null || rent < 100) errors.rentRupees = messages.rent;
  }
  if (draft.depositRupees.trim()) {
    const deposit = rupeesToPaise(draft.depositRupees);
    if (deposit === null) errors.depositRupees = messages.deposit;
  }
  if (draft.description.trim().length > 600) errors.description = messages.description;
  return errors;
}

/** The row to insert. Never carries a `status`: the table's default is the only one. */
export function draftToRow(draft: ReuseDraft, sellerId: string, zoneId: string | null) {
  const price = rupeesToPaise(draft.priceRupees);
  const rent = rupeesToPaise(draft.rentRupees);
  const deposit = rupeesToPaise(draft.depositRupees);
  return {
    seller_id: sellerId,
    title: draft.title.trim(),
    description: draft.description.trim() || null,
    category_slug: draft.category,
    deal: draft.deal,
    condition: draft.condition,
    area: draft.area.trim() || null,
    price_paise: draft.deal === 'sell' || draft.deal === 'both' ? price : null,
    rent_per_day_paise: draft.deal === 'rent' || draft.deal === 'both' ? rent : null,
    deposit_paise: deposit,
    zone_id: zoneId,
  };
}
