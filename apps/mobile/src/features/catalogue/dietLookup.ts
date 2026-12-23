/**
 * The veg / non-veg marks for a page of the catalogue, in one extra read.
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────
 * `products.dietary` has existed since migration 205 and is already exposed to
 * the anon role, but neither catalogue RPC (`get_master_catalogue`,
 * `get_store_catalogue`) returns it. So the home grid drew no marks at all while
 * the search results and the product page drew them — the same product was veg
 * on one screen and unmarked on the next.
 *
 * The durable fix is a column in the RPC. Until that ships, one `select=id,dietary`
 * over the ids already on screen costs a single round trip and no server change,
 * which is what makes it worth doing now: a wrong or missing mark is a claim about
 * what someone is eating, and "not shown" is the honest state we are moving away
 * from, not a nice-to-have.
 *
 * ── THE RULES ──────────────────────────────────────────────────────────────
 * - Only real UUIDs are queried. The fallback shelf uses ids like `prod_zf_banana`,
 *   and PostgREST answers a non-uuid `in.(…)` on a uuid column with a 400 — one
 *   bad id would lose the marks for the whole page.
 * - A failure is silent and yields an empty map. No mark is a valid rendering;
 *   a broken shelf is not.
 * - `null` in the map means "we asked, the catalogue does not know". A product
 *   missing from the map keeps whatever it already had.
 */
import { parseDietary, type CatalogueProduct, type DietaryMark } from '@zaff-it/shared/types';

/** The slice of the Supabase client this module needs. */
export interface DietClient {
  from: (table: string) => any;
}

/** PostgREST caps a URL; sixty 36-char uuids is ~2.2 KB, comfortably inside it. */
const CHUNK = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isCatalogueUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_RE.test(value);

/** Ids worth asking about, de-duplicated, in input order. */
export function dietQueryIds(products: readonly Pick<CatalogueProduct, 'product_id'>[]): string[] {
  const seen = new Set<string>();
  for (const p of products) {
    if (isCatalogueUuid(p.product_id)) seen.add(p.product_id);
  }
  return [...seen];
}

/**
 * `product_id → mark` for the ids asked about. Products the catalogue has no
 * answer for are present with `null`, so a caller can tell "unknown" from
 * "not asked" (absent).
 */
export async function fetchDietMap(
  client: DietClient,
  ids: readonly string[],
): Promise<Map<string, DietaryMark | null>> {
  const out = new Map<string, DietaryMark | null>();
  const uuids = ids.filter(isCatalogueUuid);
  for (let i = 0; i < uuids.length; i += CHUNK) {
    const chunk = uuids.slice(i, i + CHUNK);
    try {
      const { data, error } = await client
        .from('products')
        .select('id, dietary')
        .in('id', chunk);
      if (error || !Array.isArray(data)) continue;
      for (const row of data as Array<{ id?: unknown; dietary?: unknown }>) {
        if (typeof row.id === 'string') out.set(row.id, parseDietary(row.dietary));
      }
    } catch {
      /* A shelf without marks still works; a shelf that fails to load does not. */
    }
  }
  return out;
}

/**
 * The page with marks filled in.
 *
 * A product that already carries a mark (an RPC that starts returning the column)
 * is left alone: the server's answer outranks this lookup.
 */
export function applyDietMap(
  products: readonly CatalogueProduct[],
  diet: ReadonlyMap<string, DietaryMark | null>,
): CatalogueProduct[] {
  if (diet.size === 0) return [...products];
  return products.map((p) => {
    if (p.dietary !== undefined && p.dietary !== null) return p;
    const found = diet.get(p.product_id);
    return found === undefined ? p : { ...p, dietary: found };
  });
}
