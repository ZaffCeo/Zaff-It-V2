/**
 * "We don't stock it — here is what you meant."
 *
 * The search screen calls this only after our own catalogue returned nothing. It
 * asks Open Food Facts for the phrase, maps the answer to four fields
 * (`_shared/externalCatalogue.ts`), and caches it. The result is never sold: no
 * price, no stock, no shop — the app renders it as a candidate to *request*.
 *
 * ## Why a function and not a client fetch
 *
 *   - **One phone must not be able to hammer OFF.** The key is the phrase, so the
 *     second customer searching "maggi" costs nothing, and the app never holds the
 *     OFF URL pattern (which changes) or its rate limits.
 *   - **The mapping is a policy.** Dropping rows with no image, refusing http
 *     images, capping names — that is product behaviour, and behaviour does not
 *     belong in a screen that four people edit.
 *   - **Deployed as a bundle.** The upload API takes one body, so this file is
 *     bundled by `scripts/deploy-catalog-lookup.mjs` (esbuild, minified, ~2.9 KB).
 *     Editing the dashboard copy is a mistake: the repo is the source of truth.
 *   - **It must never fail loudly.** A dead OFF is not an error the customer caused;
 *     `{ ok: true, items: [] }` is the honest answer.
 */
import { createClient } from 'npm:@supabase/supabase-js@^2.49.0';

import {
  mapOpenFoodFactsResults,
  mapSearchALiciousResults,
  normaliseQuery,
  type ExternalItem,
} from '../_shared/externalCatalogue.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

/**
 * Two endpoints, in this order.
 *
 * `search.openfoodfacts.org` (search-a-licious) ranks by a relevance score and, for
 * "maggi noodles", returned the Indian 70 g packet first where the legacy endpoint
 * returned a 560 g French multipack. It is the better answer but the newer service,
 * so the legacy search stays as the fallback rather than as the plan.
 */
const OFF_SEARCH_A_LICIOUS = 'https://search.openfoodfacts.org/search';
const OFF_SEARCH_LEGACY = 'https://world.openfoodfacts.org/cgi/search.pl';
const OFF_FIELDS = 'code,product_name,brands,quantity,image_front_small_url,image_front_url';
const USER_AGENT = 'ZaffItCatalogueLookup/1.0 (contact@zaffmind.in)';
/** A hit is fresh for a month; a miss for a day (OFF gains products every day). */
const HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 24 * 60 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 4_000;

interface CacheRow {
  items: ExternalItem[];
  fetched_at: string;
  hits: number;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });

function isFresh(row: CacheRow): boolean {
  const age = Date.now() - new Date(row.fetched_at).getTime();
  return age < (row.items.length > 0 ? HIT_TTL_MS : MISS_TTL_MS);
}

async function getJson(url: string): Promise<unknown | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as unknown) : null;
  } catch {
    return null;
  }
}

async function lookUp(queryKey: string): Promise<ExternalItem[]> {
  const sal = await getJson(
    `${OFF_SEARCH_A_LICIOUS}?q=${encodeURIComponent(queryKey)}&page_size=12` +
      `&fields=${OFF_FIELDS}`,
  );
  const fromSal = mapSearchALiciousResults(sal, 6, queryKey);
  if (fromSal.length > 0) return fromSal;

  const legacy = await getJson(
    `${OFF_SEARCH_LEGACY}?search_terms=${encodeURIComponent(queryKey)}&search_simple=1` +
      `&action=process&json=1&page_size=12&fields=${OFF_FIELDS}`,
  );
  return mapOpenFoodFactsResults((legacy as { products?: unknown } | null)?.products, 6, queryKey);
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });
  if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

  let phrase = '';
  try {
    const body = (await request.json()) as { query?: unknown };
    phrase = typeof body.query === 'string' ? body.query : '';
  } catch {
    return json({ ok: true, items: [] });
  }

  const queryKey = normaliseQuery(phrase);
  if (queryKey.length < 2) return json({ ok: true, items: [] });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false } },
  );

  const { data: cached } = await admin
    .from('external_lookup_cache')
    .select('items, fetched_at, hits')
    .eq('query_key', queryKey)
    .maybeSingle<CacheRow>();

  if (cached && isFresh(cached)) {
    void admin.rpc('bump_external_lookup_hits', { p_query_key: queryKey }).then(() => undefined);
    return json({ ok: true, items: cached.items, cached: true });
  }

  const items = await lookUp(queryKey);

  /* A failed lookup is not cached as a miss — a timeout would otherwise blind that
   * phrase for a day. Only a real answer (including a real empty answer) is stored. */
  if (items.length > 0 || cached === null || cached.items.length === 0) {
    await admin.from('external_lookup_cache').upsert(
      {
        query_key: queryKey,
        source: 'openfoodfacts',
        items,
        fetched_at: new Date().toISOString(),
      },
      { onConflict: 'query_key' },
    );
  }

  return json({ ok: true, items });
});
