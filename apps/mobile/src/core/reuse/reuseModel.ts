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
  /** Relative storage paths; the host comes from `assetUrl()`. */
  image_paths?: string[] | null;
  /** The seller's hidden floor. Never shown as a number; it only removes low chips. */
  min_offer_paise?: number | null;
  verified_neighbor?: boolean | null;
  doorstep_check?: boolean | null;
  /** How it changes hands: at the door for a check, in person, or with a loader. */
  delivery_mode?: 'doorstep_check' | 'self_pickup' | 'loader_addon' | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Last "still available" tap — the 48-hour freshness clock starts here. */
  confirmed_at?: string | null;
  /** Platform sample stock (192). Nobody re-confirms it, so the 48-hour rule
      exempts it — see `ReuseRail` and migration 208. */
  is_demo?: boolean | null;
  /** True once a Zaff ReUse Certified certificate has been issued for this item. */
  certified?: boolean | null;
  /** The issued certificate id, when certified. */
  certificate_id?: string | null;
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
  /** The hidden floor. Blank means "no floor" — not "zero", which would block every
   *  offer, and not "asking price", which would make every chip disappear. */
  minOfferRupees: string;
  deliveryMode: ReuseDeliveryMode;
};

/** How the thing gets to the buyer. The three the table allows, in the design's words. */
export type ReuseDeliveryMode = 'doorstep_check' | 'self_pickup' | 'loader_addon';
export const REUSE_DELIVERY_MODES: ReuseDeliveryMode[] = [
  'doorstep_check',
  'self_pickup',
  'loader_addon',
];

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
  minOfferRupees: '',
  deliveryMode: 'self_pickup',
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
    floor: string;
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

  /* A floor above the price is a seller locking their own door: no chip and no Buy Now
   * could ever be sent. A floor below ₹10 is a typo the table would reject outright. */
  if (draft.minOfferRupees.trim()) {
    const floor = rupeesToPaise(draft.minOfferRupees);
    const asking = rupeesToPaise(draft.priceRupees);
    if (floor === null || floor < 1000) errors.minOfferRupees = messages.floor;
    else if (asking !== null && floor >= asking) errors.minOfferRupees = messages.floor;
  }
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
    min_offer_paise: rupeesToPaise(draft.minOfferRupees),
    delivery_mode: draft.deliveryMode,
    zone_id: zoneId,
  };
}

/* ── listing photos: the three-photo cap ──────────────────────────────────── */

/** The most photos one listing can carry — mirrors `reuse_image_paths_len` (179). */
export const REUSE_PHOTO_MAX = 3;

/** Is there room for one more photo? */
export function canAddReusePhoto(paths: readonly string[]): boolean {
  return paths.length < REUSE_PHOTO_MAX;
}

/**
 * Add a path unless the list is full or already holds it. A repeated path would be
 * the same picture twice and would eat one of the three slots.
 */
export function addReusePhoto(paths: readonly string[], path: string): string[] {
  if (!path || paths.includes(path) || !canAddReusePhoto(paths)) return [...paths];
  return [...paths, path];
}

/** Drop one path (the remove control on a thumbnail). */
export function removeReusePhoto(paths: readonly string[], path: string): string[] {
  return paths.filter((p) => p !== path);
}

/* ── the seller's own listings: re-confirm or close ───────────────────────── */

export type MyListingStatus = 'active' | 'paused' | 'closed';

/** Can the seller still act on this listing (re-confirm it or mark it sold)? */
export function isOpenListing(status: string): boolean {
  return status !== 'closed';
}

/**
 * "Still available" — revives a paused listing and restarts the 48-hour clock. It is
 * the same `confirmed_at` signal the pause sweep (179, 208) reads.
 */
export function stillAvailablePatch(nowIso: string) {
  return { status: 'active', confirmed_at: nowIso, updated_at: nowIso };
}

/** "Mark as sold" — closes the listing so it leaves the shelf and takes no offers. */
export function markSoldPatch(nowIso: string) {
  return { status: 'closed', updated_at: nowIso };
}

/**
 * Active first, then paused, then closed; newest first inside each group. A seller
 * opens this to answer "what is live?" — a closed row should never sit above a live
 * one just because it is older.
 */
export function sortMyListings<T extends { status: string; created_at: string }>(
  rows: readonly T[],
): T[] {
  const rank: Record<string, number> = { active: 0, paused: 1, closed: 2 };
  const weight = (status: string) => rank[status] ?? 3;
  return [...rows].sort(
    (a, b) => weight(a.status) - weight(b.status) || b.created_at.localeCompare(a.created_at),
  );
}

/* ── what the design's cards need ─────────────────────────────────────────── */

export type ReuseBadge = 'verified' | 'doorstep' | 'rent' | 'new' | 'like_new' | 'good' | 'fair';

/**
 * One badge per card, in the design's order of importance.
 *
 * A card has room for one pill next to a price, so the choice between "Verified
 * Neighbor" and "Like New" is a choice about what the customer needs most: whether the
 * person is real beats how shiny the chair is. Rental tops a condition badge only when
 * there is no verified neighbour to say — a rented camera's day rate is the thing the
 * shopper came for.
 */
export function listingBadge(listing: {
  verified_neighbor?: boolean | null;
  doorstep_check?: boolean | null;
  deal: ReuseDeal;
  condition: ReuseListing['condition'];
}): ReuseBadge {
  if (listing.verified_neighbor) return 'verified';
  if (listing.doorstep_check) return 'doorstep';
  if (listing.deal === 'rent') return 'rent';
  return listing.condition;
}

/** Two points on the earth, in kilometres. Haversine; no library for one formula. */
export function distanceKm(
  from: { lat: number; lng: number } | null,
  to: { lat: number | null; lng: number | null } | null,
): number | null {
  if (!from || !to || to.lat === null || to.lng === null) return null;
  const R = 6371;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
}

/**
 * Distance first, then newest.
 *
 * "Never paid-boost spam at top" is the design's rule, and the implementation of it is
 * simply that rank is a function of geography: a listing with no coordinates sorts last
 * (we cannot claim it is near), and nothing in this function can be bought.
 */
export function sortByDistance<
  T extends { latitude?: number | null; longitude?: number | null; created_at: string },
>(
  listings: readonly T[],
  origin: { lat: number; lng: number } | null,
): Array<T & { km: number | null }> {
  const withKm = listings.map((l) => ({
    ...l,
    km: distanceKm(origin, { lat: l.latitude ?? null, lng: l.longitude ?? null }),
  }));
  return withKm.sort((a, b) => {
    if (a.km === null && b.km === null) return b.created_at.localeCompare(a.created_at);
    if (a.km === null) return 1;
    if (b.km === null) return -1;
    if (a.km !== b.km) return a.km - b.km;
    return b.created_at.localeCompare(a.created_at);
  });
}

/** `1.2 km` / `800 m` — the design prints metres under a kilometre. */
export function distanceLabel(
  km: number | null,
  metresTemplate: string,
  kmTemplate: string,
): string | null {
  if (km === null) return null;
  if (km < 1) return metresTemplate.replace('{n}', String(Math.round(km * 1000)));
  return kmTemplate.replace('{n}', km.toFixed(1));
}

/* ── how far, in what order ──────────────────────────────────────────────── */

/**
 * How far a customer will travel, in kilometres. `null` means "anywhere".
 *
 * Why a chip and not a slider: the founder asked for a control that starts at 3 km
 * and goes as wide as makes sense, and every heavy classifieds app (OLX's keyword
 * *plus* geography is its most-used feature) treats radius as a first-class control,
 * not a setting buried in a filter sheet. A five-stop chip is one tap to change and
 * needs no drag precision on a bus.
 *
 * The stops are the ones that actually mean something in and around Makrana: 3 km is
 * the town, 25 km reaches Kuchaman and Borawar, and "anywhere" is for the buyer who
 * will drive for a good almirah.
 */
export type ReuseRadius = 3 | 5 | 10 | 25 | null;

export const REUSE_RADIUS_STOPS: ReuseRadius[] = [3, 5, 10, 25, null];

/**
 * Keep only what is inside the radius.
 *
 * A listing with no pin has no distance, so it cannot be claimed to be within 3 km and
 * is left out of a bounded view rather than silently ranked as "near". "Anywhere"
 * brings it back, which is the honest reading of the word. The screen says so: when a
 * bounded view hides everything, it offers the next stop out.
 */
export function withinRadius<T extends { km: number | null }>(
  rows: readonly T[],
  radius: ReuseRadius,
): T[] {
  if (radius === null) return [...rows];
  return rows.filter((row) => row.km !== null && row.km <= radius);
}

/**
 * The number a price sort compares, per tab.
 *
 * On Buy it is the sale price, on Rent the day rate, and there is deliberately **no
 * fallback between them**: ₹50 a day and ₹4,500 to keep are not the same kind of
 * number, and ranking one against the other produces a list that is cheap by a
 * measure nobody asked for. A listing with no number of the right kind sorts last.
 * The "Everything" tab has no single measure either, so it uses the sale price when
 * there is one and the day rate otherwise — and that tab is not shown in the hub.
 */
export function headlinePaise(
  listing: Pick<ReuseListing, 'price_paise' | 'rent_per_day_paise'>,
  tab: ReuseTab,
): number | null {
  if (tab === 'rent') return listing.rent_per_day_paise;
  if (tab === 'buy') return listing.price_paise;
  return listing.price_paise ?? listing.rent_per_day_paise;
}

export type ReuseSort = 'nearest' | 'newest' | 'price_low';
export const REUSE_SORTS: ReuseSort[] = ['nearest', 'newest', 'price_low'];

/**
 * Order the list the way the customer asked for.
 *
 * Three options, because research on classifieds is blunt about it: newest, price and
 * distance cover almost all of the intent, and every extra option is a menu nobody
 * reads. Price sorts compare the number the *tab* is about — a day rate on Rent, a
 * sale price on Buy — because ranking a ₹50-a-day camera against a ₹4,500 cooler by
 * raw paise would be a comparison that means nothing. A listing with no comparable
 * number goes last, never dropped.
 *
 * `nearest` re-sorts by distance rather than trusting the input order, so a list that
 * arrived in some other order cannot quietly claim to be nearest-first.
 */
export function sortListings<
  T extends {
    latitude?: number | null;
    longitude?: number | null;
    created_at: string;
    km?: number | null;
    price_paise: number | null;
    rent_per_day_paise: number | null;
  },
>(rows: readonly T[], sort: ReuseSort, tab: ReuseTab): T[] {
  const out = [...rows];
  const kmOf = (row: T) => (row.km === undefined ? null : row.km);
  if (sort === 'price_low') {
    return out.sort((a, b) => {
      const pa = headlinePaise(a, tab);
      const pb = headlinePaise(b, tab);
      if (pa === null && pb === null) return b.created_at.localeCompare(a.created_at);
      if (pa === null) return 1;
      if (pb === null) return -1;
      if (pa !== pb) return pa - pb;
      return b.created_at.localeCompare(a.created_at);
    });
  }
  if (sort === 'newest') {
    return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  return out.sort((a, b) => {
    const ka = kmOf(a);
    const kb = kmOf(b);
    if (ka === null && kb === null) return b.created_at.localeCompare(a.created_at);
    if (ka === null) return 1;
    if (kb === null) return -1;
    if (ka !== kb) return ka - kb;
    return b.created_at.localeCompare(a.created_at);
  });
}

/**
 * "3 km — 8, 5 km — 11, …" for the distance sheet.
 *
 * Counts are computed from the list *before* the radius is applied, so the number next
 * to a stop is what the customer would see if they picked it. Showing a count computed
 * after the current radius would print "3 km — 8" beside "10 km — 0" and make the
 * wider option look empty when it is not.
 */
export function radiusCounts<T extends { km: number | null }>(
  rows: readonly T[],
  stops: readonly ReuseRadius[] = REUSE_RADIUS_STOPS,
): Array<{ radius: ReuseRadius; count: number }> {
  return stops.map((radius) => ({ radius, count: withinRadius(rows, radius).length }));
}

/**
 * How long ago something was listed, in whole days.
 *
 * The hub only shows listings confirmed within 48 hours, so "listed today" and
 * "listed yesterday" are the two phrases that will carry almost every card. Returns
 * null for a timestamp that will not parse, because "listed NaN days ago" is worse
 * than silence.
 */
export function postedDaysAgo(createdAt: string, now: number = Date.now()): number | null {
  const then = Date.parse(createdAt);
  if (!Number.isFinite(then)) return null;
  const days = Math.floor((now - then) / 86_400_000);
  return days < 0 ? 0 : days;
}

/** The filter chips in the design, applied to a list. */
export type ReuseFilter = 'verified' | 'doorstep' | 'under5000' | 'daily_rent';

export function applyFilters(
  listings: readonly ReuseListing[],
  active: readonly ReuseFilter[],
): ReuseListing[] {
  return listings.filter((listing) => {
    for (const filter of active) {
      if (filter === 'verified' && !listing.verified_neighbor) return false;
      if (filter === 'doorstep' && !listing.doorstep_check) return false;
      if (
        filter === 'under5000' &&
        (listing.price_paise === null || listing.price_paise > 500000)
      ) {
        return false;
      }
      if (filter === 'daily_rent' && listing.rent_per_day_paise === null) return false;
    }
    return true;
  });
}

/* ── Tap-to-Offer ────────────────────────────────────────────────────────── */

/**
 * The chips above the seller's floor.
 *
 * "Tap-to-Offer" is three tappable numbers instead of a keyboard, and the design's
 * one hard rule is that none of them can be a lowball: a seller who set a floor of
 * ₹6,000 must never see a ₹5,500 chip, because sending it would be the app inviting a
 * rejection. The floor is applied *here* and again in the database's INSERT policy —
 * this is the courtesy, the policy is the law.
 *
 * Asking price is never a chip: paying the asking price is "Buy Now", which is a
 * button, not a bid. With no floor, the chips are simply 90 / 80 / 70 percent — the
 * three offers a person actually makes.
 */
export function offerPresets(listing: {
  price_paise: number | null;
  rent_per_day_paise: number | null;
  min_offer_paise?: number | null;
}): number[] {
  const asking = listing.price_paise ?? listing.rent_per_day_paise;
  if (asking === null) return [];

  const floor = listing.min_offer_paise ?? null;
  const candidates = [0.9, 0.8, 0.7].map((share) => Math.round((asking * share) / 100) * 100);
  const seen = new Set<number>();
  const chips: number[] = [];
  for (const paise of candidates) {
    if (paise >= asking) continue;
    if (paise < 1000) continue;
    if (floor !== null && paise < floor) continue;
    if (seen.has(paise)) continue;
    seen.add(paise);
    chips.push(paise);
  }
  return chips;
}
