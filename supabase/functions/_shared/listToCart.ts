/**
 * Turning a shopping list into a cart — the arithmetic, with no network in it.
 *
 * The rule that shapes everything here: **a cart belongs to one store** (that is
 * the app-wide rule `add_to_cart` already enforces by abandoning a cart when the
 * store changes). So a list that spans three shops cannot become one cart, and
 * the honest thing is to fill the shop that covers the most of it and *say* what
 * was left behind. Silently switching stores per line would empty the cart with
 * every line and leave the customer with one item.
 *
 * Three questions, answered in this order:
 *   1. Which store covers the most lines? (ties: cheapest total, then id, so the
 *      same list always produces the same cart)
 *   2. For each line, is there a good enough match at that store? A weak match is
 *      worse than a miss: "doodh" must not become "doodh soap" because the
 *      chosen shop happens to stock the soap.
 *   3. For the misses, *why* — not found, out of stock, or only at another shop.
 *      The customer fixes those three differently.
 */
import type { FaqLanguage } from './faq.ts';

export type CatalogueOffer = {
  product_id: string;
  store_id: string;
  store_name?: string | null;
  name: string;
  selling_price_paise?: number | null;
  available_to_sell?: number | null;
  rank?: number | null;
};

export type ListWant = { name: string; qty: number };

export type MissingReason = 'not_found' | 'out_of_stock' | 'other_store';

export type CartPlan = {
  storeId: string | null;
  storeName: string | null;
  filled: Array<{ name: string; productId: string; qty: number; pricePaise: number | null }>;
  missing: Array<{ name: string; reason: MissingReason }>;
};

export type PlanOptions = {
  /**
   * A candidate must rank at least this fraction of the best rank for its line.
   * At 0.6 a clearly better match is never traded for store coverage, but two
   * reasonable matches of the same thing (500ml vs 1L milk) still compete.
   */
  minRelativeRank?: number;
};

const DEFAULT_MIN_RELATIVE_RANK = 0.6;

const rankOf = (offer: CatalogueOffer): number => Number(offer.rank ?? 0);
const stockOf = (offer: CatalogueOffer): number => Number(offer.available_to_sell ?? 0);

/** In-stock offers for one line that are good enough to be the thing asked for. */
function usableOffers(offers: CatalogueOffer[], minRelativeRank: number): CatalogueOffer[] {
  const best = Math.max(0, ...offers.map(rankOf));
  if (best <= 0) return [];
  const floor = best * minRelativeRank;
  return offers.filter((offer) => stockOf(offer) > 0 && rankOf(offer) >= floor);
}

export function planCartFromList(
  wants: ListWant[],
  offersByLine: CatalogueOffer[][],
  options: PlanOptions = {},
): CartPlan {
  const minRelativeRank = options.minRelativeRank ?? DEFAULT_MIN_RELATIVE_RANK;
  const usable = wants.map((_, index) => usableOffers(offersByLine[index] ?? [], minRelativeRank));

  /* Coverage per store: how many lines this shop can actually fill. */
  const coverage = new Map<string, { lines: number; totalPaise: number; name: string | null }>();
  usable.forEach((offers) => {
    for (const storeId of new Set(offers.map((offer) => offer.store_id))) {
      const entry = coverage.get(storeId) ?? { lines: 0, totalPaise: 0, name: null };
      entry.lines += 1;
      coverage.set(storeId, entry);
    }
  });

  /* Cheapest matching offer per store, so the tie-break is the price of the
   * lines that store would actually fill — not the price of its whole shelf. */
  usable.forEach((offers) => {
    for (const [storeId, entry] of coverage) {
      const cheapest = offers
        .filter((offer) => offer.store_id === storeId)
        .sort((a, b) => Number(a.selling_price_paise ?? 0) - Number(b.selling_price_paise ?? 0))[0];
      if (!cheapest) continue;
      entry.totalPaise += Number(cheapest.selling_price_paise ?? 0);
      entry.name = entry.name ?? cheapest.store_name ?? null;
    }
  });

  const bestStore = [...coverage.entries()]
    .sort(
      ([idA, a], [idB, b]) =>
        b.lines - a.lines || a.totalPaise - b.totalPaise || (idA < idB ? -1 : idA > idB ? 1 : 0),
    )
    .map(([storeId, entry]) => ({ storeId, ...entry }))[0];

  /* Why a line did not go in. Asked separately because the three answers send
   * the customer to three different places: edit the words, wait for stock, or
   * go to the other shop. */
  const reasonFor = (index: number): MissingReason => {
    const offers = usable[index] ?? [];
    if (offers.length > 0) return 'other_store';
    return (offersByLine[index] ?? []).length > 0 ? 'out_of_stock' : 'not_found';
  };

  if (!bestStore) {
    return {
      storeId: null,
      storeName: null,
      filled: [],
      missing: wants.map((want, index) => ({ name: want.name, reason: reasonFor(index) })),
    };
  }

  const filled: CartPlan['filled'] = [];
  const missing: CartPlan['missing'] = [];
  wants.forEach((want, index) => {
    const offers = usable[index] ?? [];
    const atStore = offers
      .filter((offer) => offer.store_id === bestStore.storeId)
      .sort((a, b) => Number(b.rank ?? 0) - Number(a.rank ?? 0))[0];
    if (atStore) {
      filled.push({
        name: want.name,
        productId: atStore.product_id,
        qty: Math.max(1, Math.min(want.qty, stockOf(atStore))),
        pricePaise:
          atStore.selling_price_paise === undefined || atStore.selling_price_paise === null
            ? null
            : Number(atStore.selling_price_paise),
      });
      return;
    }
    missing.push({ name: want.name, reason: reasonFor(index) });
  });

  return { storeId: bestStore.storeId, storeName: bestStore.name, filled, missing };
}

type Copy = {
  head: (n: number, store: string) => string;
  notFound: (names: string) => string;
  outOfStock: (names: string) => string;
  otherStore: (names: string) => string;
  nothing: string;
};

const COPY: Record<FaqLanguage, Copy> = {
  en: {
    head: (n, store) => `Put ${n} ${n === 1 ? 'item' : 'items'} in your cart from ${store}.`,
    notFound: (names) => `Not in the catalogue: ${names}.`,
    outOfStock: (names) => `Out of stock right now: ${names}.`,
    otherStore: (names) => `Only at another shop: ${names}.`,
    nothing: 'None of these matched anything in the catalogue, so the cart is untouched.',
  },
  hi: {
    head: (n, store) => `${store} से ${n} चीज़ें कार्ट में डाल दीं।`,
    notFound: (names) => `कैटलॉग में नहीं मिलीं: ${names}।`,
    outOfStock: (names) => `अभी स्टॉक में नहीं: ${names}।`,
    otherStore: (names) => `सिर्फ़ दूसरी दुकान पर: ${names}।`,
    nothing: 'इनमें से कुछ भी कैटलॉग में नहीं मिला, कार्ट वैसा ही है।',
  },
  'hi-Latn': {
    head: (n, store) => `${store} se ${n} cheezein cart me daal di.`,
    notFound: (names) => `Catalogue me nahi mili: ${names}.`,
    outOfStock: (names) => `Abhi stock me nahi: ${names}.`,
    otherStore: (names) => `Sirf doosri dukaan par: ${names}.`,
    nothing: 'Inme se kuch bhi catalogue me nahi mila, cart waisa hi hai.',
  },
  mwr: {
    head: (n, store) => `${store} सूं ${n} चीज़ां कार्ट में घाल दी।`,
    notFound: (names) => `कैटलॉग में कोनी मिली: ${names}।`,
    outOfStock: (names) => `अबे स्टॉक में कोनी: ${names}।`,
    otherStore: (names) => `सिरफ दूजी दुकान पर: ${names}।`,
    nothing: 'इनमें सूं कुछ भी कैटलॉग में कोनी मिल्यो, कार्ट वैसो ही है।',
  },
};

/**
 * What the customer reads after the cart was filled.
 *
 * Every line of it is a fact from the plan: how many went in, from which shop,
 * and the three reasons the rest did not. No price total — the cart screen owns
 * totals, and a total computed here would disagree with it the moment delivery
 * or a coupon enters the picture.
 */
export function formatCartFromListReply(plan: CartPlan, language: FaqLanguage): string {
  const copy = COPY[language] ?? COPY.en;
  const lines: string[] = [];
  if (plan.filled.length > 0) {
    lines.push(copy.head(plan.filled.length, plan.storeName ?? ''));
  } else {
    lines.push(copy.nothing);
  }
  const byReason = (reason: MissingReason): string =>
    plan.missing
      .filter((entry) => entry.reason === reason)
      .map((entry) => entry.name)
      .join(', ');
  for (const reason of ['not_found', 'out_of_stock', 'other_store'] as MissingReason[]) {
    const names = byReason(reason);
    if (names === '') continue;
    lines.push(
      reason === 'not_found'
        ? copy.notFound(names)
        : reason === 'out_of_stock'
          ? copy.outOfStock(names)
          : copy.otherStore(names),
    );
  }
  return lines.join('\n');
}
