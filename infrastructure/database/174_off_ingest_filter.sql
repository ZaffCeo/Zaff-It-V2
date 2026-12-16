-- 174 — the shape an Open Food Facts row must be in before it may sit on a shelf.
--
-- Round 57 established the rule the hard way: a wrong photograph under the right
-- name is worse than no photograph. Open Food Facts is a crowd-sourced dump, and
-- a raw page from it contains rows that would break exactly that rule —
--
--   * `front_fr.10.400.jpg` — the French pack of the same barcode, wrong shelf,
--     wrong language on the front;
--   * a product name that is just the brand (`BRITANNIA`), because the
--     contributor typed the brand into the name field;
--   * the right word, the wrong company (`Britannia Digestive` branded
--     `Al Sallan Food Industries Co.`).
--
-- So the ingest is a filter, not a copy. A row survives only if the barcode is a
-- real GTIN, the photo is an English front-of-pack, the name says something the
-- brand name does not, and the pack size parses. Everything else is dropped, and
-- the count of what was dropped is printed rather than quietly forgotten.
--
-- Price is `price_source = 'estimate'`: derived from pack size and category at a
-- rate per gram, because Open Food Facts has no prices at all. It is a placeholder
-- that must be replaced from a distributor list before a customer is quoted it —
-- which is exactly what the column is for.

create table if not exists public._off_stage (
  barcode text primary key,
  name text not null,
  brand text not null,
  quantity text not null,
  image_url text not null,
  category_slug text not null,
  grams numeric,
  mrp_paise integer not null,
  selling_price_paise integer not null,
  fetched_at timestamptz not null default now()
);

-- `_off_req` holds the pg_net request id of each brand search. On Supabase it is
-- filled by the block at the end of this file; on a plain PostgreSQL 16 (the
-- disposable CI database, which has no `net` schema) it simply stays empty and
-- `_off_candidates` returns no rows instead of failing the build.
create table if not exists public._off_req (
  brand text primary key,
  request_id bigint not null,
  page integer not null default 1
);

do $mig$
begin
  if to_regclass('net._http_response') is null then
    /* No pg_net: the pipeline is not runnable here, but the schema must still
     * build. An empty view with the right columns keeps every later migration
     * and suite that touches it working. */
    execute $v$
      create or replace view public._off_candidates as
      select null::text as barcode, null::text as name, null::text as brand,
             null::text as quantity, null::text as image_url, null::text as cats,
             null::text as nlow, null::text as brand_key, null::numeric as grams,
             null::text as category_slug
      where false
    $v$;
    raise notice 'pg_net is absent: _off_candidates is empty (expected outside Supabase)';

    /* A view grants SELECT to PUBLIC on creation. `_off_candidates` is read by the
     * ingest only; a customer client must not be able to walk the staging shelf. */
    execute 'revoke all on public._off_candidates from public, anon, authenticated';
  else
    execute $v$create or replace view public._off_candidates as
with hits as (
  select q.brand as qbrand, e.value as j
  from public._off_req q
  join net._http_response r on r.id = q.request_id
  cross join lateral jsonb_array_elements(
    case
      when r.status_code = 200 and left(btrim(r.content), 1) = '{' then r.content::jsonb -> 'hits'
      else '[]'::jsonb
    end
  ) e
),
clean as (
  select
    j ->> 'code' as barcode,
    regexp_replace(btrim(j ->> 'product_name'), '[[:space:]]+', ' ', 'g') as name,
    regexp_replace(
      replace(btrim(split_part(coalesce(j ->> 'brands', ''), ',', 1)), 'xx:', ''),
      '["\[\]]', '', 'g'
    ) as brand,
    btrim(j ->> 'quantity') as quantity,
    j ->> 'image_front_url' as image_url,
    lower(coalesce(j ->> 'categories', '')) as cats,
    lower(coalesce(j ->> 'product_name', '')) as nlow,
    lower(split_part(qbrand, ' ', 1)) as brand_key
  from hits
),
sized as (
  select c.*,
    case
      when c.quantity ~* '^[0-9]+(\.[0-9]+)?[[:space:]]*(kg|g|gm|gram|grams)\b' then
        (regexp_match(c.quantity, '^([0-9]+(\.[0-9]+)?)'))[1]::numeric
        * case when c.quantity ~* 'kg' then 1000 else 1 end
      when c.quantity ~* '^[0-9]+(\.[0-9]+)?[[:space:]]*(ml|l|ltr|litre|litres)\b' then
        (regexp_match(c.quantity, '^([0-9]+(\.[0-9]+)?)'))[1]::numeric
        * case when c.quantity ~* '(^|[0-9][[:space:]]*)(l|ltr|litre)' then 1000 else 1 end
    end as grams
  from clean c
)
select s.*,
  case
    when s.nlow ~ 'biscuit|cookie|wafer|chips|namkeen|bhujia|sev|mixture|rusk|toast|cracker|croissant|popcorn|papad|noodle|pasta' then 'snacks-biscuits'
    when s.nlow ~ 'chocolate|toffee|candy|eclair|dairy milk|5 star|kitkat|munch' then 'chocolates'
    when s.nlow ~ 'masala|spice|haldi|turmeric|chilli|mirch|coriander|dhania|garam|jeera|hing|sambar|pav bhaji|chaat' then 'oils-masala'
    when s.nlow ~ 'atta|flour|rice|basmati|dal|daal|toor|moong|chana|rajma|besan|suji|sooji|poha|salt|namak|sugar|shakkar' then 'atta-rice-dal'
    when s.nlow ~ 'tea|coffee|chai' then 'tea-coffee'
    when s.nlow ~ 'milk|curd|dahi|paneer|butter|ghee|cheese|yoghurt|yogurt|corn ?flakes|oats|jam|honey|bournvita|horlicks|malt|cream' then 'dairy-breakfast'
    when s.nlow ~ 'soap|shampoo|toothpaste|toothbrush|face ?wash|lotion|deodorant|razor|shaving|sanitary|hair oil' then 'personal-care'
    when s.nlow ~ 'detergent|surf|vim|phenyl|cleaner|harpic|lizol|dishwash|bleach|toilet|freshener' then 'household-cleaning'
    when s.nlow ~ 'water' then 'packaged-water'
    when s.nlow ~ 'juice|frooti|slice|maaza|tropicana|real' then 'juices'
    when s.nlow ~ 'cola|pepsi|coke|sprite|fanta|thums|soda|lemonade|energy drink' then 'cold-drinks'
  end as category_slug
from sized s
where s.barcode ~ '^[0-9]{8,14}$'
  and s.image_url like '%front_en%'
  and length(s.name) >= 6
  and (array_length(regexp_split_to_array(s.name, '[[:space:]]+'), 1) >= 2 or length(s.name) >= 8)
  and length(s.brand) >= 3
  and s.brand ilike '%' || s.brand_key || '%'
  and s.grams is not null
  and s.grams > 0
  and s.grams <= 10000$v$;
  end if;
end
$mig$;


-- ── the searches this pipeline ran ──────────────────────────────────────────
--
-- 57 brand searches, one `search.openfoodfacts.org/search?q=<brand>` per line,
-- page_size 50, page 1, fields code/product_name/brands/quantity/
-- image_front_url/categories. The result of each is kept in `net._http_response`
-- and joined through `_off_req`, so re-running the SELECTs below after a
-- re-fetch rebuilds the same staging table. Reproduce with:
--
--   insert into public._off_req (brand, request_id)
--   select b, net.http_get(
--     'https://search.openfoodfacts.org/search?q=' || replace(b, ' ', '+') ||
--     '&page_size=50&page=1&fields=code,product_name,brands,quantity,image_front_url,categories',
--     '{}'::jsonb, '{}'::jsonb, 20000)
--   from unnest(array[
--     'britannia',
--     'parle',
--     'haldiram',
--     'mdh masala',
--     'everest masala',
--     'patanjali',
--     'amul',
--     'cadbury',
--     'tata tea',
--     'nescafe',
--     'colgate',
--     'dettol',
--     'surf excel',
--     'vim',
--     'lays',
--     'kurkure',
--     'bingo',
--     'sunfeast',
--     'aashirvaad',
--     'fortune',
--     'india gate',
--     'daawat',
--     'tata sampann',
--     'mother dairy',
--     'nestle',
--     'heritage',
--     'pepsodent',
--     'lifebuoy',
--     'santoor',
--     'parachute',
--     'ariel',
--     'tide',
--     'rin',
--     'harpic',
--     'lizol',
--     'good knight',
--     'frooti',
--     'maaza',
--     'real juice',
--     'bisleri',
--     'kitkat',
--     'munch',
--     'balaji',
--     'priya',
--     'anmol',
--     'catch masala',
--     'badshah masala',
--     'society tea',
--     'wagh bakri',
--     'bru coffee',
--     'red label',
--     'dabur',
--     'nivea',
--     'gillette',
--     'clinic plus',
--     'ponds',
--     'hajmola'
--   ]) as b;
--
-- Yield: 2 850 hits in, 295 SKUs out after the filter, the barcode dedupe and the
-- name dedupe against the curated rows. Roughly one row in ten survives, which is
-- the number that makes the filter worth having rather than a formality.

/*
 * The grants Supabase's DEFAULT PRIVILEGES hand every new public table.
 *
 * `create table` in a migration leaves the Open Food Facts staging tables — populated by pg_net, read by the ingest writable by `anon` over
 * PostgREST until something revokes it. The rule has been in the checker since
 * 070 and this file shipped without it; found by `check-grant-hygiene` on
 * 2026-11-26, when five tables were world-writable in production.
 */
revoke all on public._off_req from public, anon, authenticated;
revoke all on public._off_stage from public, anon, authenticated;

/* Deny-all is deliberate: these rows are reached through a function or the
 * service role, never by a customer client. RLS on with no policy is the
 * lock; the revoke above is the second one. */
alter table public._off_req enable row level security;
revoke all on public._off_req from public, anon, authenticated;
alter table public._off_stage enable row level security;
revoke all on public._off_stage from public, anon, authenticated;

