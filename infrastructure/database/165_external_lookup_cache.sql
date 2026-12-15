-- 165 — a search miss is cached, so the internet is asked once per phrase
--
-- When a customer searches something we do not stock, `catalog-lookup` asks Open
-- Food Facts and shows the result as a *candidate to request*, never as a product
-- for sale. That is one outbound call per distinct phrase — and "distinct" is the
-- whole design: without a cache, a busy screen turns every keystroke into an OFF
-- request, OFF rate-limits the project's IP, and the feature dies exactly when it
-- is useful (a launch, a trending item).
--
-- The cache stores the *mapped* rows the app will render (no raw OFF payload, no
-- ingredients, no allergens — we did not ask for them and must not keep them).
CREATE TABLE IF NOT EXISTS public.external_lookup_cache (
    query_key   TEXT PRIMARY KEY,
    source      TEXT NOT NULL DEFAULT 'openfoodfacts' CHECK (source IN ('openfoodfacts')),
    items       JSONB NOT NULL DEFAULT '[]'::jsonb,
    hits        INTEGER NOT NULL DEFAULT 0 CHECK (hits >= 0),
    fetched_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.external_lookup_cache IS
  'Mapped external-search results per normalised phrase; read/written only by the catalog-lookup function (service role).';

-- A miss is worth remembering too (empty `items`), but not for as long as a hit:
-- the function treats rows older than 30 days as absent, and empty rows older than
-- 24 hours as absent, so a product added to OFF later eventually shows up.
CREATE INDEX IF NOT EXISTS external_lookup_cache_fetched_idx
    ON public.external_lookup_cache (fetched_at DESC);

ALTER TABLE public.external_lookup_cache ENABLE ROW LEVEL SECURITY;

/* No customer policy: the screen goes through the function, which decides what is
 * shareable. Exposing the table would let anyone enumerate every phrase the app has
 * ever been asked and the OFF rows behind them. */
REVOKE ALL ON public.external_lookup_cache FROM PUBLIC, anon, authenticated;

/* The hit counter is written from the function's hot path, so it is a counter
 * increment in SQL rather than a read-modify-write from Deno: two customers
 * searching "maggi" at once must not lose a hit or overwrite a fresher row. */
CREATE OR REPLACE FUNCTION public.bump_external_lookup_hits(p_query_key TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    UPDATE public.external_lookup_cache
       SET hits = hits + 1
     WHERE query_key = p_query_key;
$$;

REVOKE ALL ON FUNCTION public.bump_external_lookup_hits(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_external_lookup_hits(TEXT) TO service_role;
