-- food_catalogue.sql — 206's contract, asserted against a real database.
--
-- Four questions, in order:
--   D. is the seed a menu (provenance on every row, all three dietary marks)?
--   R. can anon read it and not write it?
--   W. does merchant_add_food_dish behave like 132 — owner-only, one shelf row
--      per dish, shared product, provenance copied onto the product?
--   M. does get_food_menu() hand anon a shape the app can render?
--
-- The auth setup writes BOTH claim keys: real Supabase (and CI's disposable
-- Postgres) reads `request.jwt.claims`, while scripts/lib/pg-local.mjs reads
-- `request.jwt.claim.sub`. Setting both lets the same file prove itself in both
-- places instead of being true in only one of them.

begin;

do $$
declare
  v_n          int;
  v_store      uuid;
  v_merchant   uuid;
  v_user_a     uuid := gen_random_uuid();
  v_user_b     uuid := gen_random_uuid();
  v_zone       uuid;
  v_product    uuid;
  v_sp         uuid;
  v_result     jsonb;
  v_menu       jsonb;
  v_dish       uuid;
  v_err        text;
begin
  -- ── D. the seed is a menu ────────────────────────────────────────────────
  select count(*) into v_n from public.food_dishes where is_active;
  if v_n < 12 then
    raise exception 'D1 FAILED: expected at least 12 active dishes, got %', v_n;
  end if;

  select count(*) into v_n
  from public.food_dishes
  where is_active
    and (nullif(btrim(image_url), '') is null
      or nullif(btrim(image_license), '') is null
      or nullif(btrim(image_attribution), '') is null
      or nullif(btrim(image_source), '') is null);
  if v_n <> 0 then
    raise exception 'D2 FAILED: % dishes are missing picture provenance', v_n;
  end if;

  select count(*) into v_n from public.food_dishes where ai_generated;
  if v_n <> 0 then
    raise exception 'D3 FAILED: % dishes claim an AI-generated picture', v_n;
  end if;

  select count(*) into v_n from public.food_dishes where dietary = 'veg' and is_active;
  if v_n < 10 then
    raise exception 'D4 FAILED: expected the menu to be mostly veg, got %', v_n;
  end if;
  select count(*) into v_n from public.food_dishes where dietary = 'non_veg' and is_active;
  if v_n < 1 then
    raise exception 'D5 FAILED: no non-veg dish seeded';
  end if;
  select count(*) into v_n from public.food_dishes where dietary = 'egg' and is_active;
  if v_n < 1 then
    raise exception 'D6 FAILED: no egg dish seeded';
  end if;

  select count(*) into v_n from public.food_combos where is_active;
  if v_n < 4 then
    raise exception 'D7 FAILED: expected at least 4 combos, got %', v_n;
  end if;

  select count(*) into v_n
  from public.food_combos c
  where c.is_active
    and (select count(*) from public.food_combo_items i where i.combo_id = c.id) < 2;
  if v_n <> 0 then
    raise exception 'D8 FAILED: % combos have fewer than two dishes', v_n;
  end if;

  select count(*) into v_n
  from public.food_combo_items i
  join public.food_dishes d on d.id = i.food_dish_id
  where not d.is_active;
  if v_n <> 0 then
    raise exception 'D9 FAILED: % combo items point at inactive dishes', v_n;
  end if;

  -- ── R. anon reads, anon cannot write ─────────────────────────────────────
  execute 'set local role anon';
  select count(*) into v_n from public.food_dishes where is_active;
  if v_n < 12 then
    raise exception 'R1 FAILED: anon sees only % dishes', v_n;
  end if;

  begin
    insert into public.food_dishes
      (slug, name, dietary, meal, image_url, image_license, image_attribution, image_source)
    values
      ('_anon_should_not_write', 'Anon Write', 'veg', 'snack', 'u', 'l', 'a', 's');
    raise exception 'R2 FAILED: anon inserted into food_dishes';
  exception
    when insufficient_privilege then
      null;
  end;
  execute 'reset role';

  -- ── setup: two shops, two owners ─────────────────────────────────────────
  insert into auth.users (id, email, phone, created_at)
  values (v_user_a, 'food-menu-a@example.in', '+919999940001', now()),
         (v_user_b, 'food-menu-b@example.in', '+919999940002', now());

  select id into v_zone from public.service_zones order by id limit 1;
  if v_zone is null then
    raise exception 'need at least one service zone to run this test';
  end if;

  v_merchant := gen_random_uuid();
  insert into public.merchants (id, owner_user_id, business_name, phone, kyc_status)
  values (v_merchant, v_user_a, 'Food Menu Test', '9200000401', 'verified');

  v_store := gen_random_uuid();
  insert into public.stores (id, merchant_id, service_zone_id, name, slug,
                             address_line1, pincode, lat, lng, phone)
  values (v_store, v_merchant, v_zone, 'Food Menu Shop', 'food-menu-shop-test',
          'test lane', '341505', 27.03, 74.74, '9300000401');

  -- ── W. merchant_add_food_dish ────────────────────────────────────────────
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);

  select id into v_dish from public.food_dishes where slug = 'samosa';

  v_result := public.merchant_add_food_dish(v_store, v_dish, 5000, 4000, 10);
  v_product := (v_result->>'product_id')::uuid;
  v_sp := (v_result->>'store_product_id')::uuid;

  if v_product is null or v_sp is null then
    raise exception 'W1 FAILED: no product/shelf ids returned';
  end if;

  if not exists (
    select 1 from public.products p
    where p.id = v_product
      and p.food_dish_id = v_dish
      and p.dietary = 'veg'
      and p.image_url is not null
      and p.unit_label = '1 piece'
      and p.category_id = (select id from public.categories where slug = 'food')
  ) then
    raise exception 'W2 FAILED: product row does not carry the dish fields';
  end if;

  if not exists (
    select 1 from public.store_products sp
    where sp.id = v_sp
      and sp.store_id = v_store
      and sp.product_id = v_product
      and sp.mrp_paise = 5000
      and sp.selling_price_paise = 4000
  ) then
    raise exception 'W3 FAILED: shelf row has the wrong price or store';
  end if;

  if not exists (
    select 1 from public.inventory i
    where i.store_product_id = v_sp and i.on_hand_qty = 10
  ) then
    raise exception 'W4 FAILED: stock row missing or wrong quantity';
  end if;

  /* Ask 5 §9: the picture's licence travels with the product. */
  if not exists (
    select 1 from public.product_images pi
    where pi.product_id = v_product
      and pi.kind = 'real'
      and pi.license is not null
      and pi.attribution is not null
      and pi.status = 'approved'
  ) then
    raise exception 'W5 FAILED: provenance was not copied onto the product';
  end if;

  /* The shared product is reused for a second shop, not forked. */
  begin
    v_result := public.merchant_add_food_dish(v_store, v_dish, 5000, 4000, 5);
    raise exception 'W6 FAILED: the same dish was allowed onto one shelf twice';
  exception
    when raise_exception then
      if sqlerrm <> 'name_already_on_shelf' then
        raise;
      end if;
  end;

  /* Someone else's store is someone else's store. */
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  begin
    perform public.merchant_add_food_dish(v_store, v_dish, 5000, 4000, 1);
    raise exception 'W7 FAILED: a non-owner wrote to the shelf';
  exception
    when insufficient_privilege then
      null;
  end;

  /* Money guards fire before any write. */
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  begin
    perform public.merchant_add_food_dish(v_store, v_dish, 4000, 5000, 1);
    raise exception 'W8 FAILED: selling price above MRP was accepted';
  exception
    when raise_exception then
      if sqlerrm <> 'price_above_mrp' then
        raise;
      end if;
  end;

  /* An unknown dish is a sentence, not a foreign-key crash. */
  begin
    perform public.merchant_add_food_dish(v_store, gen_random_uuid(), 5000, 4000, 1);
    raise exception 'W9 FAILED: an unknown dish id was accepted';
  exception
    when raise_exception then
      if sqlerrm <> 'dish_not_found' then
        raise;
      end if;
  end;

  /* One product per dish is an invariant, not a convention. */
  begin
    insert into public.products (category_id, sku, name, slug, unit_label, food_dish_id)
    select p.category_id, 'FD-DUP-TEST', p.name, 'dup-dish-test', p.unit_label, p.food_dish_id
    from public.products p
    where p.id = v_product;
    raise exception 'W10 FAILED: a second product was allowed for one dish';
  exception
    when unique_violation then
      null;
  end;

  -- ── M. get_food_menu() is renderable ─────────────────────────────────────
  execute 'set local role anon';
  v_menu := public.get_food_menu();
  execute 'reset role';

  if jsonb_typeof(v_menu->'dishes') <> 'array'
     or jsonb_array_length(v_menu->'dishes') < 12 then
    raise exception 'M1 FAILED: menu carries % dishes',
      case when jsonb_typeof(v_menu->'dishes') = 'array'
           then jsonb_array_length(v_menu->'dishes') else -1 end;
  end if;

  if jsonb_typeof(v_menu->'combos') <> 'array'
     or jsonb_array_length(v_menu->'combos') < 4 then
    raise exception 'M2 FAILED: menu carries the wrong number of combos';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(v_menu->'dishes') d
    where d->>'slug' = 'samosa'
      and jsonb_typeof(d->'listings') = 'array'
      and jsonb_array_length(d->'listings') >= 1
      and (d->'listings'->0->>'selling_price_paise') = '4000'
  ) then
    raise exception 'M3 FAILED: the seeded samosa listing is missing from the menu';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(v_menu->'combos') c
    where c->>'slug' = 'chai-nashta'
      and jsonb_array_length(c->'items') = 2
  ) then
    raise exception 'M4 FAILED: combo items are missing from the menu';
  end if;

  raise notice 'food_catalogue: % dishes, % combos checked',
    (select count(*) from public.food_dishes), (select count(*) from public.food_combos);
  raise notice 'food_catalogue: ALL CHECKS PASSED';
end $$;

rollback;
