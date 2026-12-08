-- ============================================================================
-- 088_search_pagination_and_sort.sql
-- Universal search: page past the cap, and sort the whole result set
-- ============================================================================
--
-- ── THE PROBLEM ─────────────────────────────────────────────────────────────
-- `search_products` (015, re-issued in 016 with the synonym dictionary) ends in:
--
--     LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 40)))
--
-- and accepts no offset. The customer app asks for 40. So a query that matches
-- 300 products returns 40 and says "40 results" — there is no way to see the
-- other 260, and no signal that they exist.
--
-- Separately, the app's sort chips (Price ↑, Price ↓, Best OFF) run over the
-- rows it HAPPENED to receive:
--
--     const list = [...rows]; list.sort(price...)
--
-- With one page that is merely cosmetic. With a cap it is wrong: "cheapest" means
-- "cheapest of the first 40", which on a broad query is not the cheapest product.
-- A sort chip that silently answers a different question than its label is the
-- kind of thing this project treats as a defect rather than polish.
--
-- ── WHAT CHANGES ────────────────────────────────────────────────────────────
-- Two new DEFAULTED parameters, so every existing caller keeps working byte for
-- byte and the GRANT carries over unchanged:
--
--     p_offset INTEGER DEFAULT 0      -- skip N ranked rows
--     p_sort   TEXT    DEFAULT NULL   -- NULL = relevance (today's order)
--
-- `p_sort` accepts exactly the four chips the app renders:
--     null / 'relevance'     rank DESC, in-stock first, price, name   (unchanged)
--     'price_up'             selling price ASC
--     'price_down'           selling price DESC
--     'discount'             discount percentage DESC
--
-- Unknown values raise rather than silently falling back, so a typo in a future
-- caller is loud instead of producing a relevance list under a "price" label.
--
-- ── WHY `CREATE OR REPLACE` IS SAFE WITH ADDED DEFAULTED PARAMS ─────────────
-- Adding parameters with defaults produces a NEW function identity (the signature
-- changes), so the OLD 4-argument function would otherwise remain callable and
-- ambiguous. It is dropped explicitly first — this is the one place the "revoke
-- after the last replace" rule in check-grant-hygiene is about to bite, so the
-- revoke and grant come AFTER both statements, not before.
--
-- ── ROLLBACK ────────────────────────────────────────────────────────────────
--   DROP FUNCTION IF EXISTS public.search_products(text, uuid, uuid, integer, integer, text);
--   -- 016 re-creates the 4-argument version; nothing references the new one.
-- ============================================================================

-- The old signature must go: two callable overloads would let the client pick
-- either, and PostgREST resolves named arguments across both.
DROP FUNCTION IF EXISTS public.search_products(TEXT, UUID, UUID, INTEGER);

CREATE OR REPLACE FUNCTION public.search_products(
    p_query       TEXT DEFAULT NULL,
    p_store_id    UUID DEFAULT NULL,
    p_category_id UUID DEFAULT NULL,
    p_limit       INTEGER DEFAULT 40,
    p_offset      INTEGER DEFAULT 0,
    p_sort        TEXT DEFAULT NULL
)
RETURNS TABLE (
    product_id          UUID,
    store_id            UUID,
    store_name          TEXT,
    name                TEXT,
    brand               TEXT,
    image_url           TEXT,
    category_id         UUID,
    category_name       TEXT,
    unit_label          TEXT,
    mrp_paise           INTEGER,
    selling_price_paise INTEGER,
    available_to_sell   INTEGER,
    rank                REAL,
    total_count         INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_sort TEXT := lower(coalesce(p_sort, 'relevance'));
BEGIN
    IF v_sort NOT IN ('relevance', 'price_up', 'price_down', 'discount') THEN
        RAISE EXCEPTION 'unknown_sort: % (expected relevance|price_up|price_down|discount)', p_sort;
    END IF;

    RETURN QUERY
    WITH norm AS (
        SELECT btrim(lower(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'))) AS n
    ),
    q AS (
        SELECT
            NULLIF(norm.n, '') AS text,
            websearch_to_tsquery('simple', coalesce(p_query, '')) AS tsq,
            /* Dictionary expansion: every query word that is a known alias
             * contributes its canonical term as a PREFIX tsquery. */
            (
                SELECT to_tsquery('simple', string_agg(DISTINCT s.canonical || ':*', ' | '))
                FROM public.search_synonyms s
                WHERE s.alias = ANY (string_to_array(norm.n, ' '))
            ) AS canon_tsq,
            /* Prefix match on a reasonably long final ASCII word ('mil' -> milk:*) */
            (
                SELECT to_tsquery('simple', lastw || ':*')
                FROM (
                    SELECT (string_to_array(norm.n, ' '))[array_upper(string_to_array(norm.n, ' '), 1)] AS lastw
                ) lw
                WHERE NULLIF(norm.n, '') IS NOT NULL
                  AND lw.lastw ~ '^[a-z0-9]{3,}$'
            ) AS prefix_tsq
        FROM norm
    ),
    matched AS (
        SELECT
            p.id                AS product_id,
            sp.store_id         AS store_id,
            s.name              AS store_name,
            p.name              AS name,
            p.brand             AS brand,
            p.image_url         AS image_url,
            c.id                AS category_id,
            c.name              AS category_name,
            p.unit_label        AS unit_label,
            sp.mrp_paise        AS mrp_paise,
            sp.selling_price_paise AS selling_price_paise,
            COALESCE(inv.available_to_sell, 0) AS available_to_sell,
            CASE WHEN q.text IS NULL THEN 0::real ELSE (
                ts_rank(p.search_vector, q.tsq) * 4
                + CASE WHEN q.canon_tsq @@ p.search_vector THEN 3::real ELSE 0 END
                + CASE WHEN q.prefix_tsq @@ p.search_vector THEN 1.5::real ELSE 0 END
                + word_similarity(q.text, p.name) * 2
                + word_similarity(q.text, coalesce(p.hi_name, '')) * 2
                + similarity(lower(p.name), lower(q.text))
            )::real END AS rank
        FROM public.store_products sp
        JOIN public.products p   ON p.id = sp.product_id AND p.is_active
        JOIN public.categories c ON c.id = p.category_id AND c.is_active
        JOIN public.stores s     ON s.id = sp.store_id AND s.is_active
        LEFT JOIN public.inventory inv ON inv.store_product_id = sp.id
        CROSS JOIN q
        WHERE sp.is_available = TRUE
          AND (p_store_id IS NULL OR sp.store_id = p_store_id)
          AND (p_category_id IS NULL OR sp.category_id = p_category_id)
          AND (
                q.text IS NULL
                OR q.tsq @@ p.search_vector
                OR q.canon_tsq @@ p.search_vector
                OR q.prefix_tsq @@ p.search_vector
                OR word_similarity(q.text, p.name) > 0.45
                OR word_similarity(q.text, coalesce(p.hi_name, '')) > 0.45
                OR p.brand ILIKE '%' || q.text || '%'
                OR c.name ILIKE '%' || q.text || '%'
              )
    ),
    ordered AS (
        SELECT m.*, count(*) OVER ()::int AS total_count
        FROM matched m
        ORDER BY
            CASE WHEN v_sort = 'price_up'   THEN m.selling_price_paise END ASC  NULLS LAST,
            CASE WHEN v_sort = 'price_down' THEN m.selling_price_paise END DESC NULLS LAST,
            CASE WHEN v_sort = 'discount' THEN
                CASE WHEN m.mrp_paise > m.selling_price_paise
                     THEN (m.mrp_paise - m.selling_price_paise)::numeric / m.mrp_paise
                     ELSE 0 END
            END DESC NULLS LAST,
            /* relevance is the tie-break for every sort, and the whole order for
             * 'relevance' — one ORDER BY, no branch that changes the row set. */
            m.rank DESC,
            (m.available_to_sell > 0) DESC,
            m.selling_price_paise ASC,
            m.name ASC,
            m.product_id ASC
        LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 40)))
        OFFSET GREATEST(0, COALESCE(p_offset, 0))
    )
    SELECT
        o.product_id, o.store_id, o.store_name, o.name, o.brand, o.image_url,
        o.category_id, o.category_name, o.unit_label, o.mrp_paise,
        o.selling_price_paise, o.available_to_sell, o.rank, o.total_count
    FROM ordered o;
END;
$function$;

/*
 * Revoke AFTER the replace, never before: `CREATE OR REPLACE` resets the ACL to
 * the project's default, which grants EXECUTE to anon and authenticated. Both
 * keep working — search is a guest-browsable surface (074 documents this
 * deliberately) — but the grant is stated rather than inherited, which is what
 * check-grant-hygiene looks for.
 */
REVOKE ALL ON FUNCTION public.search_products(TEXT, UUID, UUID, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_products(TEXT, UUID, UUID, INTEGER, INTEGER, TEXT) TO anon, authenticated;

COMMENT ON FUNCTION public.search_products(TEXT, UUID, UUID, INTEGER, INTEGER, TEXT) IS
    'Ranked catalogue search with synonym expansion. p_sort: relevance (default), price_up, price_down, discount. total_count is the pre-pagination match count, so the UI can say "showing 40 of 312" instead of implying completeness.';
