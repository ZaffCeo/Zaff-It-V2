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
  const imageUrl =
    (typeof row.image_front_small_url === 'string' && row.image_front_small_url) ||
    (typeof row.image_front_url === 'string' && row.image_front_url) ||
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
 * With a `query`, a row whose name says nothing the query did not say is dropped:
 * searching "maggi noodles" must not return a tile labelled "maggi", because that
 * is the search box read back to the customer, not a product. Measured against the
 * live endpoint, this is exactly what OFF does return first.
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
      if (nameTokens.every((t) => queryTokens.has(t))) continue;
    }
    const key = item.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
    if (items.length >= limit) break;
  }
  return items;
}
