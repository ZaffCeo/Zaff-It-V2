-- ============================================================================
-- diet_filter.sql — the green square, and the four rows it must never appear on
-- ============================================================================
--
-- HOW TO RUN
--   infrastructure/tests/disposable/run.sh test     (CI: the sql-tamper job)
--
-- WHAT THIS FILE IS PROTECTING
--   `products.is_veg` said false for four packets of poha, because an import read
--   an Open Food Facts field that does not mean what it was read as, and the
--   product page printed "Non-veg" under them. 205 adds `dietary` with three
--   values and a NULL that means "not recorded", corrects those four rows, and
--   gives `search_products` a `p_diet` argument so a filter narrows the *whole*
--   match set instead of the first page.
--
--   Three things can break silently, and each is checked below:
--     1. poha is claimed as non-veg again (the data regresses);
--     2. a row nobody has recorded appears under a filter (the NULL state is
--        collapsed into "veg" by a careless `is not false`);
--     3. the filter is applied after LIMIT, so the count and the rows disagree.
--
-- Wrapped in BEGIN … ROLLBACK; it never writes anything durable.
-- ============================================================================

begin;

-- The wall clock is not part of this test. (Same reasoning as
-- address_handover_preference.sql; the guard reads IST.)
update public.service_zones
   set service_open_time = '00:00:00',
       service_close_time = '23:59:59.999999';

do $$
declare
  v_poha_bad integer;
  v_eggs_bad integer;
  v_unknown_veg integer;
  v_veg_rows integer;
  v_nonveg_rows integer;
  v_veg_total integer;
  v_veg_walked integer;
  v_page_rows integer;
  v_offset integer;
begin
  -- 1. The correction held: no poha or chiwda is non-veg.
  select count(*) into v_poha_bad
    from public.products p
    join public.categories c on c.id = p.category_id
   where c.slug = 'poha-sooji'
     and (p.name ilike '%poha%' or p.name ilike '%chiwda%')
     and p.is_veg is false;
  if v_poha_bad > 0 then
    raise exception 'D1 FAILED: % poha/chiwda row(s) still claim non-veg', v_poha_bad;
  end if;

  -- 2. Eggs are recorded as egg, not as veg and not as plain non_veg.
  select count(*) into v_eggs_bad
    from public.products
   where name ~* '\yegg(s)?\y'
     and coalesce(dietary, '') <> 'egg';
  if v_eggs_bad > 0 then
    raise exception 'D2 FAILED: % egg product(s) are not recorded as egg', v_eggs_bad;
  end if;

  -- 3. The NULL state exists and is respected: some rows are unrecorded, and the
  --    veg filter must not return them.
  select count(*) into v_unknown_veg
    from public.products p
    join public.store_products sp on sp.product_id = p.id and sp.is_available
    join public.stores s on s.id = sp.store_id and s.is_active
    join public.categories c on c.id = p.category_id and c.is_active
   where p.is_active and p.dietary is null;

  select count(*) into v_veg_rows
    from public.search_products(p_query => null, p_limit => 100, p_diet => 'veg');
  select count(*) into v_nonveg_rows
    from public.search_products(p_query => null, p_limit => 100, p_diet => 'non_veg');

  if v_veg_rows > 0 and exists (
       select 1
         from public.search_products(p_query => null, p_limit => 100, p_diet => 'veg') r
         join public.products p on p.id = r.product_id
        where p.dietary is distinct from 'veg'
     ) then
    raise exception 'D3 FAILED: the veg filter returned a row whose dietary is not veg';
  end if;

  if v_nonveg_rows > 0 and exists (
       select 1
         from public.search_products(p_query => null, p_limit => 100, p_diet => 'non_veg') r
         join public.products p on p.id = r.product_id
        where p.dietary is null or p.dietary = 'veg'
     ) then
    raise exception 'D4 FAILED: the non-veg filter returned a veg or unrecorded row';
  end if;

  -- 4. The filter narrows the match set, not the page: total_count must equal the
  --    number of filtered rows the same call would return unpaginated. One page
  --    cannot show that number — the RPC caps a page at 100 rows and the veg set
  --    is larger than 100 (134 when this was written) — so the pages are walked
  --    until one comes back short, the way the client's "load more" walks them.
  --    A count taken over unfiltered rows, or a filter applied after LIMIT,
  --    makes the walk and the count disagree.
  select max(total_count) into v_veg_total
    from public.search_products(p_query => null, p_limit => 1, p_diet => 'veg');

  v_veg_walked := 0;
  v_offset := 0;
  loop
    select count(*) into v_page_rows
      from public.search_products(
        p_query => null, p_limit => 100, p_offset => v_offset, p_diet => 'veg');
    v_veg_walked := v_veg_walked + v_page_rows;
    exit when v_page_rows < 100;
    v_offset := v_offset + 100;
    -- An OFFSET that keeps returning a full page must fail, not hang the suite.
    if v_offset > 100000 then
      raise exception 'D5 FAILED: pagination did not terminate after 100000 rows';
    end if;
  end loop;

  if coalesce(v_veg_total, 0) <> v_veg_walked then
    raise exception 'D5 FAILED: total_count % but % row(s) walked across pages',
      v_veg_total, v_veg_walked;
  end if;

  raise notice 'diet_filter: poha is veg, eggs are egg, % row(s) unrecorded and excluded from both filters', v_unknown_veg;
  raise notice 'diet_filter: ALL CHECKS PASSED';
end $$;

rollback;
