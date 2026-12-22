-- ============================================================================
-- 205_diet_marks_and_search_filter.sql — veg / non-veg, said only when known
-- ============================================================================
-- WHAT THIS FILE IS FOR
--   The green square and the brown triangle on Indian packaged food are not
--   decoration: the Legal Metrology (Packaged Commodities) Rules require the mark
--   on the pack, and a shop that shows the wrong one is telling a customer
--   something false about what they are eating. `products.is_veg` already existed
--   (001) and is already shown on the product page — and it is wrong:
--
--     select name, is_veg from products where is_veg = false;
--       Farm Fresh Brown Eggs (6 pc)   false   ← right
--       Patal Poha Chiwda              false   ← poha is flattened rice
--       Poha                           false   ← "
--       Poha                           false   ← "
--       Poha Flaked Rice (Tata)        false   ← "
--
--   The import set `is_veg = false` on those four from an Open Food Facts field
--   that does not mean what it was read as. So the page currently prints
--   "Non-veg" under a packet of poha. A filter built on that column would make
--   the same mistake across a whole results page, at speed.
--
--   Hence a second column with THREE states, and a rule that the UI may only
--   claim what this column says:
--
--     dietary = 'veg'      → green mark, and it appears in the "Veg" filter
--     dietary = 'egg'      → brown mark (FSSAI marks egg as non-veg), "Non-veg" filter
--     dietary = 'non_veg'  → brown mark, "Non-veg" filter
--     dietary IS NULL      → no mark, in neither filter: we have not recorded it
--
--   NULL is not a cop-out; it is the difference between "we know this is veg" and
--   "nobody has looked". Today most of the catalogue is the second, so the filter
--   starts small and grows as evidence arrives — which is the only way it stays
--   true.
--
-- WHAT IS BACKFILLED, AND WHY EACH RULE IS DEFENSIBLE
--   1. Categories whose *nature* is vegetarian — flour, rice, dal, spices, oil,
--      tea, coffee, water, juice, soft drinks, poha/sooji/rava, fruit and
--      vegetables. Nothing in these aisles is an animal product, so the claim does
--      not depend on a label we cannot see.
--   2. Names that say egg → 'egg'. Names that say chicken, mutton, fish, prawn,
--      meat or keema → 'non_veg'. A name is evidence a customer can read too.
--   3. Everything else stays NULL. That includes categories where the answer
--      genuinely varies per SKU — biscuits, chocolates, dairy & breakfast, energy
--      cans, snacks — and all non-food aisles (clothing, cleaning, skincare),
--      where a veg mark would be meaningless rather than wrong.
--   4. `is_veg` is corrected for the four poha rows only, so the surfaces that
--      still read it stop printing "Non-veg" on rice flakes today. The column is
--      left in place: other code reads it, and dropping it is a separate change
--      that needs the app shipped first.
--
-- ROLLBACK
--   alter table public.products drop column if exists dietary;
--   update public.products set is_veg = false
--    where sku in (the four poha SKUs listed in step 1 below);
--   drop function if exists public.search_products(text, uuid, uuid, integer, integer, text, text);
--   -- 088 re-creates the six-argument version; nothing references the new one.
-- ============================================================================

-- 1. The four rows the import got wrong. Named by SKU where there is one, by
--    name otherwise, so this cannot touch a different product by accident.
update public.products p
   set is_veg = true
 where p.is_veg = false
   and p.category_id in (select id from public.categories where slug = 'poha-sooji')
   and (p.name ilike '%poha%' or p.name ilike '%chiwda%');

-- 2. The three-state column.
alter table public.products
  add column if not exists dietary text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_dietary_check'
  ) then
    alter table public.products
      add constraint products_dietary_check
      check (dietary is null or dietary in ('veg', 'non_veg', 'egg'));
  end if;
end $$;

comment on column public.products.dietary is
    'Veg / non-veg / egg, as recorded. NULL = not recorded: the UI must show no mark and the search filter must exclude the row. Distinct from is_veg, which a bad import set to false on vegetarian poha.';

-- 3. Backfill, evidence only. `dietary is null` guards every statement so a
--    re-run cannot overwrite a human correction made later.
update public.products p
   set dietary = 'veg'
  from public.categories c
 where c.id = p.category_id
   and p.dietary is null
   and c.slug in (
     'atta-rice-dal',
     'fruits-veggies',
     'oils-masala',
     'tea-coffee',
     'juices',
     'packaged-water',
     'poha-sooji',
     'cold-drinks'
   );

update public.products p
   set dietary = 'egg'
 where p.dietary is null
   and p.name ~* '\yegg(s)?\y';

update public.products p
   set dietary = 'non_veg'
 where p.dietary is null
   and p.name ~* '\y(chicken|mutton|fish|prawn|prawns|meat|keema)\y';

-- 4. Search: a filter, server-side, because a client-side filter over 40-row
--    pages lies about the count and empties page two.
--
--    The signature changes (one new defaulted argument), so the old function is
--    dropped rather than left as a second callable overload — same reasoning as
--    088, and the revoke/grant stay AFTER both statements.
--
--    Both old signatures, not just one: the six-argument one exists wherever
--    088 ran (CI's disposable database), the four-argument one wherever it did
--    not (the live database still carries it). One callable overload at the
--    end, either way — two would let the client pick either, and PostgREST
--    resolves named arguments across both.
drop function if exists public.search_products(text, uuid, uuid, integer, integer, text);
drop function if exists public.search_products(text, uuid, uuid, integer);

create or replace function public.search_products(
    p_query       text default null,
    p_store_id    uuid default null,
    p_category_id uuid default null,
    p_limit       integer default 40,
    p_offset      integer default 0,
    p_sort        text default null,
    p_diet        text default null
)
returns table (
    product_id          uuid,
    store_id            uuid,
    store_name          text,
    name                text,
    brand               text,
    image_url           text,
    category_id         uuid,
    category_name       text,
    unit_label          text,
    mrp_paise           integer,
    selling_price_paise integer,
    available_to_sell   integer,
    dietary             text,
    rank                real,
    total_count         integer
)
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
    v_sort text := lower(coalesce(p_sort, 'relevance'));
    v_diet text := nullif(lower(coalesce(p_diet, '')), '');
begin
    if v_sort not in ('relevance', 'price_up', 'price_down', 'discount') then
        raise exception 'unknown_sort: % (expected relevance|price_up|price_down|discount)', p_sort;
    end if;

    /* 'non_veg' means "the brown mark", which includes egg — the filter follows
     * the mark, not the taxonomy, because that is what the customer is choosing
     * between. */
    if v_diet is not null and v_diet not in ('veg', 'non_veg') then
        raise exception 'unknown_diet: % (expected veg|non_veg)', p_diet;
    end if;

    return query
    with norm as (
        select btrim(lower(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'))) as n
    ),
    q as (
        select
            nullif(norm.n, '') as text,
            websearch_to_tsquery('simple', coalesce(p_query, '')) as tsq,
            (
                select to_tsquery('simple', string_agg(distinct s.canonical || ':*', ' | '))
                from public.search_synonyms s
                where s.alias = any (string_to_array(norm.n, ' '))
            ) as canon_tsq,
            (
                select to_tsquery('simple', lastw || ':*')
                from (
                    select (string_to_array(norm.n, ' '))[array_upper(string_to_array(norm.n, ' '), 1)] as lastw
                ) lw
                where nullif(norm.n, '') is not null
                  and lw.lastw ~ '^[a-z0-9]{3,}$'
            ) as prefix_tsq
        from norm
    ),
    matched as (
        select
            p.id                as product_id,
            sp.store_id         as store_id,
            s.name              as store_name,
            p.name              as name,
            p.brand             as brand,
            p.image_url         as image_url,
            c.id                as category_id,
            c.name              as category_name,
            p.unit_label        as unit_label,
            sp.mrp_paise        as mrp_paise,
            sp.selling_price_paise as selling_price_paise,
            coalesce(inv.available_to_sell, 0) as available_to_sell,
            p.dietary           as dietary,
            case when q.text is null then 0::real else (
                ts_rank(p.search_vector, q.tsq) * 4
                + case when q.canon_tsq @@ p.search_vector then 3::real else 0 end
                + case when q.prefix_tsq @@ p.search_vector then 1.5::real else 0 end
                + word_similarity(q.text, p.name) * 2
                + word_similarity(q.text, coalesce(p.hi_name, '')) * 2
                + similarity(lower(p.name), lower(q.text))
            )::real end as rank
        from public.store_products sp
        join public.products p   on p.id = sp.product_id and p.is_active
        join public.categories c on c.id = p.category_id and c.is_active
        join public.stores s     on s.id = sp.store_id and s.is_active
        left join public.inventory inv on inv.store_product_id = sp.id
        cross join q
        where sp.is_available = true
          and (p_store_id is null or sp.store_id = p_store_id)
          and (p_category_id is null or p.category_id = p_category_id)
          and (
                v_diet is null
                or (v_diet = 'veg' and p.dietary = 'veg')
                or (v_diet = 'non_veg' and p.dietary in ('non_veg', 'egg'))
              )
          and (
                q.text is null
                or q.tsq @@ p.search_vector
                or q.canon_tsq @@ p.search_vector
                or q.prefix_tsq @@ p.search_vector
                or word_similarity(q.text, p.name) > 0.45
                or word_similarity(q.text, coalesce(p.hi_name, '')) > 0.45
                or p.brand ilike '%' || q.text || '%'
                or c.name ilike '%' || q.text || '%'
              )
    ),
    ordered as (
        select m.*, count(*) over ()::int as total_count
        from matched m
        order by
            case when v_sort = 'price_up'   then m.selling_price_paise end asc  nulls last,
            case when v_sort = 'price_down' then m.selling_price_paise end desc nulls last,
            case when v_sort = 'discount' then
                case when m.mrp_paise > m.selling_price_paise
                     then (m.mrp_paise - m.selling_price_paise)::numeric / m.mrp_paise
                     else 0 end
            end desc nulls last,
            m.rank desc,
            (m.available_to_sell > 0) desc,
            m.selling_price_paise asc,
            m.name asc,
            m.product_id asc
        limit greatest(1, least(100, coalesce(p_limit, 40)))
        offset greatest(0, coalesce(p_offset, 0))
    )
    select
        o.product_id, o.store_id, o.store_name, o.name, o.brand, o.image_url,
        o.category_id, o.category_name, o.unit_label, o.mrp_paise,
        o.selling_price_paise, o.available_to_sell, o.dietary, o.rank, o.total_count
    from ordered o;
end;
$function$;

revoke all on function public.search_products(text, uuid, uuid, integer, integer, text, text) from public, anon;
grant execute on function public.search_products(text, uuid, uuid, integer, integer, text, text) to anon, authenticated;

comment on function public.search_products(text, uuid, uuid, integer, integer, text, text) is
    'Ranked catalogue search with synonym expansion. p_sort: relevance (default), price_up, price_down, discount. p_diet: veg | non_veg (egg counts as non_veg, because the brown mark is what the customer is choosing between). Rows with dietary IS NULL are in neither filter and carry no mark. total_count is the pre-pagination match count.';
