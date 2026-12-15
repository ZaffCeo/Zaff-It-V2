/**
 * What a search miss is allowed to be.
 *
 * When a customer searches something we do not stock, the useful answer is not a
 * blank screen: it is "we don't have it — yet, here is the thing you meant", plus a
 * one-tap way to ask for it. The picture is what makes that sentence true; without
 * it the card is a guess, and a guessed product on a shopping screen is a lie.
 *
 * ## The rules this file encodes
 *
 *   - **The web result is never a catalogue product.** It has no price, no stock,
 *     no shop, and the app must not render an Add button for it. It is a
 *     candidate for *request*, nothing else.
 *   - **Only named, photographed things.** A row without a name or without an image
 *     is dropped here rather than shown as a grey tile: the whole point is the
 *     photo.
 *   - **Deterministic and bounded.** Same query → same rows, at most `limit`,
 *     normalised case/punctuation so the cache key is stable across "Maggi ",
 *     "maggi", "MAGGI!".
 */
export interface ExternalItem {
  name: string;
  brand: string | null;
  unit: string | null;
  gtin: string | null;
  imageUrl: string;
  source: 'openfoodfacts';
}

/** Cache key: lowercase, collapsed whitespace, stripped punctuation. */
export function normaliseQuery(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize('NFKD')
      /* Fold accents to their base letter ("Nestlé" → "nestle") so the cache key does
       * not split on how a customer typed the brand. */
      .replace(/\p{M}/gu, '')
      /* Possessives fold inward ("Nestle's" → "nestles") instead of splitting the word. */
      .replace(/['\u2019]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
  );
}

/** Open Food Facts v2 search row → the four fields the card can show. */
export function mapOpenFoodFactsRow(raw: unknown): ExternalItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const row = raw as Record<string, unknown>;
  const name = typeof row.product_name === 'string' ? row.product_name.trim() : '';
  /* `image_front_url` is ~400 px; `image_front_small_url` is 200 px and goes soft
   * on a 3x card. Both are the same photo, so take the larger one when it is
   * there and fall back rather than drop the row. */
  const imageUrl =
    (typeof row.image_front_url === 'string' && row.image_front_url) ||
    (typeof row.image_front_small_url === 'string' && row.image_front_small_url) ||
    '';
  if (name.length < 2 || imageUrl.length === 0) return null;
  // Only https: an http image is blocked as mixed content in the web build and
  // silently absent in the app, which is worse than not showing the card.
  if (!imageUrl.startsWith('https://')) return null;
  const brand = typeof row.brands === 'string' ? row.brands.split(',')[0].trim() : '';
  return {
    name: name.slice(0, 120),
    brand: brand.length > 0 ? brand.slice(0, 60) : null,
    unit:
      typeof row.quantity === 'string' && row.quantity.trim().length > 0
        ? row.quantity.trim().slice(0, 40)
        : null,
    gtin: typeof row.code === 'string' && /^\d{8,14}$/.test(row.code) ? row.code : null,
    imageUrl,
    source: 'openfoodfacts',
  };
}

/**
 * Deduplicate by name (case-insensitive), keeping the first — OFF order is by
 * popularity.
 *
 * With a `query`, a row whose name is a single word taken from the query is
 * dropped: searching "maggi noodles" must not return a tile labelled "maggi",
 * because that is the search box read back to the customer. Measured against the
 * live endpoint, that is exactly what the legacy endpoint returns first.
 */
export function mapOpenFoodFactsResults(rawRows: unknown, limit = 6, query = ''): ExternalItem[] {
  const queryTokens = new Set(
    normaliseQuery(query)
      .split(' ')
      .filter((t) => t.length > 0),
  );
  if (!Array.isArray(rawRows)) return [];
  const seen = new Set<string>();
  const items: ExternalItem[] = [];
  for (const raw of rawRows) {
    const item = mapOpenFoodFactsRow(raw);
    if (!item) continue;
    if (queryTokens.size > 0) {
      const nameTokens = normaliseQuery(item.name).split(' ');
      /* A one-word name that is just a word from the query is the search box read
       * back ("maggi"), not a product. Two or more words is the customer's own
       * phrase coming back as a real product name ("Maggi Noodles") — keep it. */
      if (nameTokens.length === 1 && queryTokens.has(nameTokens[0])) continue;
    }
    const key = item.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
    if (items.length >= limit) break;
  }
  return items;
}

/**
 * search.openfoodfacts.org ("search-a-licious") returns a different shape for the
 * same data: `hits` instead of `products`, `brands` as `['xx:maggi']` instead of
 * `"Maggi"`, and its own ranking.
 *
 * It is worth the extra adapter because the legacy `cgi/search.pl` endpoint ranks
 * by raw popularity across the whole world and answered "maggi noodles" with a
 * 560 g French-market multipack, while this one — measured against both endpoints
 * from the same machine — answers with the Indian 70 g packet first.
 */
export function mapSearchALiciousResults(
  rawResponse: unknown,
  limit = 6,
  query = '',
): ExternalItem[] {
  if (typeof rawResponse !== 'object' || rawResponse === null) return [];
  const hits = (rawResponse as { hits?: unknown }).hits;
  if (!Array.isArray(hits)) return [];
  const asOffRows = hits.map((hit) => {
    if (typeof hit !== 'object' || hit === null) return hit;
    const row = hit as Record<string, unknown>;
    const brands = Array.isArray(row.brands)
      ? row.brands
          /* `xx:` is OFF's "untranslated" prefix, not part of the brand name. */
          .map((b) => String(b).replace(/^[a-z]{2}:/i, ''))
          .join(', ')
      : row.brands;
    return { ...row, brands };
  });
  return mapOpenFoodFactsResults(asOffRows, limit, query);
}
