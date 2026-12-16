-- 181 — price history, readable by the customer who is deciding.
--
-- `price_history` has existed since the price-band work and it is the most
-- under-used table in the schema: 192 rows over 89 SKUs in production, written by
-- `record_price_change()`, and **nothing on a screen**. A shop that quietly moves a
-- price up and never says so is the reason this table was built; the same table can
-- say a price went down, which is the part a customer cares about.
--
-- Two functions, both narrow on purpose:
--
--   get_price_drops(limit)       — the latest real drops, for a rail one day
--   get_product_price_change(id) — the last change of one SKU, for the PDP line
--
-- A "drop" is `new_selling_price_paise < previous_selling_price_paise`. Measured on
-- production the day this was written: of 192 rows, **2 are drops and 6 are rises**.
-- That is why the PDP line speaks only when there is something to say, and why no
-- home rail ships yet — two cards is not a rail, it is an apology.

begin;

create or replace function public.get_price_drops(p_limit integer default 12)
returns table (
  product_id uuid,
  name text,
  unit_label text,
  image_url text,
  store_id uuid,
  store_name text,
  previous_paise integer,
  current_paise integer,
  drop_paise integer,
  changed_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with latest as (
    -- One row per store_product: its most recent change, whatever direction.
    select distinct on (ph.store_product_id)
           ph.store_product_id, ph.previous_selling_price_paise, ph.new_selling_price_paise, ph.changed_at
      from public.price_history ph
     order by ph.store_product_id, ph.changed_at desc
  )
  select p.id,
         p.name,
         p.unit_label,
         p.image_url,
         sp.store_id,
         s.name,
         l.previous_selling_price_paise,
         l.new_selling_price_paise,
         l.previous_selling_price_paise - l.new_selling_price_paise,
         l.changed_at
    from latest l
    join public.store_products sp on sp.id = l.store_product_id
    join public.products p on p.id = sp.product_id
    join public.stores s on s.id = sp.store_id
   where l.new_selling_price_paise < l.previous_selling_price_paise
     and sp.is_available
     and s.is_active
     and p.is_active
   order by l.changed_at desc
   limit greatest(1, least(coalesce(p_limit, 12), 50));
$$;

comment on function public.get_price_drops(integer) is
  'Latest genuine price drops (new < previous), one per store_product. Empty is a valid answer: on 2026-11-26 the whole table held two.';

create or replace function public.get_product_price_change(p_product_id uuid)
returns table (
  previous_paise integer,
  current_paise integer,
  changed_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select ph.previous_selling_price_paise, ph.new_selling_price_paise, ph.changed_at
    from public.price_history ph
   where ph.product_id = p_product_id
   order by ph.changed_at desc
   limit 1;
$$;

comment on function public.get_product_price_change(uuid) is
  'The most recent price change for one product, drop or rise. The PDP prints it only when it is a drop.';

revoke all on function public.get_price_drops(integer) from public;
revoke all on function public.get_product_price_change(uuid) from public;
grant execute on function public.get_price_drops(integer) to anon, authenticated, service_role;
grant execute on function public.get_product_price_change(uuid) to anon, authenticated, service_role;

commit;
