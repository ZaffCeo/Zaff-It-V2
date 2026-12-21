-- 206 — the food dish master catalogue: what a restaurant menu is made of.
--
-- THE PROBLEM THIS SOLVES
--
-- Food was planned (docs/product/food-vertical.md) but had nowhere to live.
-- A restaurant menu is not the grocery catalogue: a dish has no SKU, no MRP and
-- no stock of its own — the kitchen prices it and the store holds the stock —
-- and the picture carries a licence, because a dish photo pulled off the
-- internet is somebody's copyright until provenance says otherwise.
--
-- So this migration adds three tables and two functions:
--
--   food_dishes         one row per dish Zaff knows: name, veg/non-veg/egg,
--                       meal window, serving unit, and the picture WITH its
--                       licence, attribution and source page (Ask 5 §9 — every
--                       photo here was fetched from Wikimedia Commons on
--                       2026-11-26, all free-licensed, none AI-generated).
--   food_combos         curated bundles ("Chai Nashta" = chai + samosa). A combo
--                       is a promise only when one store stocks every dish in
--                       it, which the client resolves at read time against real
--                       listings — the price shown is summed, never invented.
--   food_combo_items    which dishes, in which order.
--
--   get_food_menu()             the read: active dishes with their live listings
--                               (product, store, price, stock) plus combo
--                               definitions. SECURITY INVOKER — RLS on
--                               products/store_products/inventory does the
--                               filtering, so anon sees only what anon may see.
--   merchant_add_food_dish()    the write: a seller picks a dish from the
--                               catalogue and this puts it on their shelf with
--                               their price and stock. The shared product row is
--                               keyed on the dish, so two shops selling "Samosa"
--                               share one product — search, ratings and price
--                               comparison stay honest (same contract as 132).
--
-- Why the product row is keyed on food_dish_id and not on the name: names are
-- typed by humans ("Samosa", "samosa ", "Samosa (2 pc)") and a menu must not
-- fork into three products because three sellers spelled it differently.

-- ── food_dishes ─────────────────────────────────────────────────────────────
create table if not exists public.food_dishes (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique,
  name              text not null check (char_length(btrim(name)) between 2 and 120),
  /* veg | non_veg | egg — the same three values products.dietary (205) accepts,
     so a dish copied onto a shelf keeps the mark the customer filter reads. */
  dietary           text not null check (dietary in ('veg', 'non_veg', 'egg')),
  /* The meal window the dish belongs to. Drives menu grouping on the food screen
     and the time-of-day ordering of the combo rail (breakfast combos at 8am). */
  meal              text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack', 'sweet', 'drink')),
  unit_label        text not null default '1 plate',
  image_url         text not null,
  image_license     text not null,
  image_attribution text not null,
  /* The Commons file page — where the licence claim can be checked. */
  image_source      text not null,
  /* True only when the picture is synthetic. Every row seeded here is false:
     these are photographs, and an AI food picture is banned from ad use by
     ASCI even when labelled (food-vertical §9). */
  ai_generated      boolean not null default false,
  image_fetched_at  timestamptz not null default now(),
  is_active         boolean not null default true,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.food_dishes is
  'One row per dish in the master menu: dietary mark, meal window, serving unit, and a licensed photograph with its provenance.';

alter table public.food_dishes enable row level security;

drop policy if exists food_dishes_read on public.food_dishes;
create policy food_dishes_read on public.food_dishes
  for select using (true);

revoke all on public.food_dishes from public, anon, authenticated;
grant select on public.food_dishes to anon, authenticated;

-- ── food_combos ─────────────────────────────────────────────────────────────
create table if not exists public.food_combos (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null check (char_length(btrim(name)) between 2 and 120),
  meal       text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack', 'sweet', 'drink')),
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

comment on table public.food_combos is
  'A curated bundle of dishes. Shown with a real total only when one store stocks every dish in it.';

alter table public.food_combos enable row level security;

drop policy if exists food_combos_read on public.food_combos;
create policy food_combos_read on public.food_combos
  for select using (true);

revoke all on public.food_combos from public, anon, authenticated;
grant select on public.food_combos to anon, authenticated;

create table if not exists public.food_combo_items (
  combo_id     uuid not null references public.food_combos(id) on delete cascade,
  food_dish_id uuid not null references public.food_dishes(id),
  sort_order   integer not null default 0,
  primary key (combo_id, food_dish_id)
);

alter table public.food_combo_items enable row level security;

drop policy if exists food_combo_items_read on public.food_combo_items;
create policy food_combo_items_read on public.food_combo_items
  for select using (true);

revoke all on public.food_combo_items from public, anon, authenticated;
grant select on public.food_combo_items to anon, authenticated;

-- ── products picks up the dish link ─────────────────────────────────────────
-- Nullable: only food products carry it. The unique partial index is the
-- one-product-per-dish invariant — without it two shops racing the
-- find-or-create below could fork "Samosa" into two products and split every
-- rating and price comparison down the middle.
alter table public.products
  add column if not exists food_dish_id uuid references public.food_dishes(id);

create unique index if not exists products_food_dish_uidx
  on public.products (food_dish_id)
  where food_dish_id is not null;

create index if not exists products_food_dish_idx
  on public.products (food_dish_id)
  where food_dish_id is not null;

-- ── get_food_menu() — the read ──────────────────────────────────────────────
-- SECURITY INVOKER on purpose: the caller's RLS decides which listings exist,
-- so anon gets the public menu and a merchant sees nothing extra. One round
-- trip feeds the home banner rails and the food screen alike.
create or replace function public.get_food_menu()
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'dishes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',          d.id,
          'slug',        d.slug,
          'name',        d.name,
          'dietary',     d.dietary,
          'meal',        d.meal,
          'unit_label',  d.unit_label,
          'image_url',   d.image_url,
          /* Provenance rides along so the food screen can print the credits
             without a second query (Ask 5 §9 — the licence must be readable
             from the app, not only from the row). */
          'image_license',     d.image_license,
          'image_attribution', d.image_attribution,
          'image_source',      d.image_source,
          'listings',    coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'product_id',          p.id,
                'store_id',            sp.store_id,
                'store_name',          st.name,
                'unit_label',          p.unit_label,
                'mrp_paise',           sp.mrp_paise,
                'selling_price_paise', sp.selling_price_paise,
                'available_to_sell',   coalesce(inv.available_to_sell, 0),
                'image_url',           p.image_url
              )
              order by sp.selling_price_paise, st.name
            )
            from public.store_products sp
            join public.stores st   on st.id = sp.store_id and st.is_active
            join public.products p  on p.id = sp.product_id
                                   and p.food_dish_id = d.id
                                   and p.is_active
            left join public.inventory inv on inv.store_product_id = sp.id
            where sp.is_available
              and coalesce(inv.available_to_sell, 0) > 0
            limit 5
          ), '[]'::jsonb)
        )
        order by d.sort_order, d.name
      )
      from public.food_dishes d
      where d.is_active
    ), '[]'::jsonb),
    'combos', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',    c.id,
          'slug',  c.slug,
          'name',  c.name,
          'meal',  c.meal,
          'items', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'dish_id',    ci.food_dish_id,
                'sort_order', ci.sort_order
              )
              order by ci.sort_order
            )
            from public.food_combo_items ci
            where ci.combo_id = c.id
          ), '[]'::jsonb)
        )
        order by c.sort_order, c.slug
      )
      from public.food_combos c
      where c.is_active
    ), '[]'::jsonb)
  );
$$;

comment on function public.get_food_menu() is
  'The food menu in one call: active dishes with live listings per dish, plus combo definitions. Invoker-rights — RLS filters what the caller may see.';

revoke all on function public.get_food_menu() from public;
grant execute on function public.get_food_menu() to anon, authenticated;

-- ── merchant_add_food_dish() — the write ────────────────────────────────────
-- Same contract as merchant_create_product (132), same guards, same return
-- shape, one difference: the seller does not type a name. They pick a dish, and
-- the name, dietary mark, unit and picture come from the catalogue — which is
-- the whole point of a master menu (food-vertical §5).
create or replace function public.merchant_add_food_dish(
  p_store_id      uuid,
  p_food_dish_id  uuid,
  p_mrp_paise     integer,
  p_selling_paise integer,
  p_on_hand       integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dish     public.food_dishes%rowtype;
  v_category uuid;
  v_product  uuid;
  v_reused   boolean := false;
  v_sp       uuid;
  v_inv      uuid;
begin
  if not (public.is_merchant_owner_of_store(p_store_id) or public.is_admin()) then
    raise exception 'not_your_store' using
      errcode = '42501',
      hint = 'This account does not own that store.';
  end if;

  select * into v_dish
  from public.food_dishes
  where id = p_food_dish_id and is_active;

  if not found then
    raise exception 'dish_not_found' using
      errcode = 'P0001',
      hint = 'That dish is not in the catalogue any more.';
  end if;

  /* The same money guards as 132, verbatim: a sentence the shop can act on
     instead of a CHECK constraint name. */
  if p_mrp_paise is null or p_mrp_paise <= 0 then
    raise exception 'mrp_required' using
      errcode = 'P0001', hint = 'Enter the MRP in paise (₹1 = 100).';
  end if;
  if p_selling_paise is null or p_selling_paise <= 0 then
    raise exception 'price_required' using
      errcode = 'P0001', hint = 'Enter the selling price in paise.';
  end if;
  if p_selling_paise > p_mrp_paise then
    raise exception 'price_above_mrp' using
      errcode = 'P0001', hint = 'Selling price cannot be more than MRP.';
  end if;
  if coalesce(p_on_hand, 0) < 0 then
    raise exception 'negative_stock' using
      errcode = 'P0001', hint = 'Stock cannot be negative.';
  end if;

  /* One dish, one shelf row per shop. The message reuses 132's needle so the
     client maps it to its existing duplicate state. */
  if exists (
    select 1
    from public.store_products sp
    join public.products p on p.id = sp.product_id
    where sp.store_id = p_store_id
      and p.food_dish_id = v_dish.id
  ) then
    raise exception 'name_already_on_shelf' using
      errcode = 'P0001',
      hint = 'You already sell this dish — change its price or stock instead.';
  end if;

  /* The shelf the dish lands in. Created once, shared by every shop — the same
     find-or-create discipline 132 applies to `Other`. */
  select id into v_category from public.categories where slug = 'food';
  if v_category is null then
    insert into public.categories (name, slug, sort_order, is_active)
    values ('Food', 'food', 140, true)
    on conflict (slug) do update set name = excluded.name
    returning id into v_category;
  end if;

  /* Find-or-create the shared product, keyed on the dish. Two shops listing the
     same dish share one row — search, ratings and the cross-shop price
     comparison stay honest. */
  select id into v_product
  from public.products
  where food_dish_id = v_dish.id
    and is_active
  limit 1;

  if v_product is not null then
    v_reused := true;
  else
    insert into public.products (
      category_id, sku, name, slug, unit_label, gst_bps, is_active,
      dietary, image_url, is_veg, food_dish_id
    )
    values (
      v_category,
      'FD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
      v_dish.name,
      v_dish.slug || '-' || substr(md5(v_dish.id::text), 1, 6),
      v_dish.unit_label,
      /* Tax is ops_tax_config's job (food-vertical §6.1) and that config does
         not exist yet. Zero is the honest default — an invented 5% would show
         up in a bill nobody authorised. */
      0,
      true,
      v_dish.dietary,
      v_dish.image_url,
      v_dish.dietary = 'veg',
      v_dish.id
    )
    returning id into v_product;

    /* The picture's provenance follows it onto the product (Ask 5 §9): licence,
       attribution and the Commons page land in product_images the moment the
       dish becomes sellable. */
    insert into public.product_images (product_id, url, kind, license, attribution, ai_generated, status)
    values (v_product, v_dish.image_url, 'real', v_dish.image_license, v_dish.image_attribution, false, 'approved');
  end if;

  insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)
  values (p_store_id, v_product, p_mrp_paise, p_selling_paise, true)
  returning id into v_sp;

  insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
  values (v_sp, p_store_id, coalesce(p_on_hand, 0), 0, greatest(2, ceil(coalesce(p_on_hand, 0) * 0.2)::int))
  returning id into v_inv;

  return jsonb_build_object(
    'product_id',       v_product,
    'store_product_id', v_sp,
    'inventory_id',     v_inv,
    'reused_product',   v_reused,
    'sku',              (select p.sku from public.products p where p.id = v_product)
  );
end;
$$;

comment on function public.merchant_add_food_dish(uuid, uuid, integer, integer, integer) is
  'Puts a master-catalogue dish on a store the caller owns: shared product keyed on the dish, then the shelf row and its stock.';

revoke all on function public.merchant_add_food_dish(uuid, uuid, integer, integer, integer)
  from public, anon;
grant execute on function public.merchant_add_food_dish(uuid, uuid, integer, integer, integer)
  to authenticated;

-- ── seed: the menu ──────────────────────────────────────────────────────────
-- Fourteen dishes, every picture fetched from Wikimedia Commons on 2026-11-26
-- through the MediaWiki API (extmetadata: licence + artist + file page). All
-- free-licensed for commercial use (13× CC BY-SA 4.0 / CC BY 2.0, 1× public
-- domain), none AI-generated. If a row is ever re-seeded, image_fetched_at
-- records when the provenance was last read off the source.
insert into public.food_dishes
  (slug, name, dietary, meal, unit_label, image_url, image_license, image_attribution, image_source, sort_order)
values
  ('poha', 'Poha', 'veg', 'breakfast', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Poha_-_Great_Indian_Breakfast.JPG/960px-Poha_-_Great_Indian_Breakfast.JPG',
   'CC BY-SA 4.0', 'Darshandkt',
   'https://commons.wikimedia.org/wiki/File:Poha_-_Great_Indian_Breakfast.JPG', 10),
  ('idli-sambar', 'Idli Sambar', 'veg', 'breakfast', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Idli_Sambar_Food_by_Ms_Ujwala_Kasambe_DSCN9744_%282%29.jpg/960px-Idli_Sambar_Food_by_Ms_Ujwala_Kasambe_DSCN9744_%282%29.jpg',
   'CC BY-SA 4.0', 'Dr. Raju Kasambe',
   'https://commons.wikimedia.org/wiki/File:Idli_Sambar_Food_by_Ms_Ujwala_Kasambe_DSCN9744_(2).jpg', 11),
  ('masala-dosa', 'Masala Dosa', 'veg', 'breakfast', '1 piece',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/4/43/Masala_dosa_01.jpg/960px-Masala_dosa_01.jpg',
   'CC BY-SA 4.0', 'Marajozkee',
   'https://commons.wikimedia.org/wiki/File:Masala_dosa_01.jpg', 12),
  ('samosa', 'Samosa', 'veg', 'snack', '1 piece',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f3/Samosa-Indian-popular-snack.jpg/960px-Samosa-Indian-popular-snack.jpg',
   'CC BY-SA 4.0', 'Vivekpat30',
   'https://commons.wikimedia.org/wiki/File:Samosa-Indian-popular-snack.jpg', 20),
  ('kachori', 'Rajasthani Kachori', 'veg', 'snack', '1 piece',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Rajasthani_Kachori.JPG/960px-Rajasthani_Kachori.JPG',
   'CC BY-SA 4.0', '1989bhaveshv',
   'https://commons.wikimedia.org/wiki/File:Rajasthani_Kachori.JPG', 21),
  ('veg-thali', 'Veg Thali', 'veg', 'lunch', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/3/31/South_Indian_Veg_Thali.jpg/960px-South_Indian_Veg_Thali.jpg',
   'CC BY-SA 4.0', 'Swathivishwakarma',
   'https://commons.wikimedia.org/wiki/File:South_Indian_Veg_Thali.jpg', 30),
  ('dal-baati-churma', 'Dal Baati Churma', 'veg', 'lunch', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f0/Dal_Baati_Churma.jpg/960px-Dal_Baati_Churma.jpg',
   'CC BY-SA 4.0', 'Harshmander Rastogi',
   'https://commons.wikimedia.org/wiki/File:Dal_Baati_Churma.jpg', 31),
  ('veg-biryani', 'Veg Biryani', 'veg', 'lunch', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/0/09/Vegetable_Biryani_IMG_001.jpg/960px-Vegetable_Biryani_IMG_001.jpg',
   'CC BY-SA 4.0', 'Phadke09',
   'https://commons.wikimedia.org/wiki/File:Vegetable_Biryani_IMG_001.jpg', 32),
  ('mutton-biryani', 'Mutton Biryani', 'non_veg', 'lunch', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/A_home_made_plate_of_mutton_biryani_served_with_chicken_kassa_cooked_in_the_bengali_style.jpg/960px-A_home_made_plate_of_mutton_biryani_served_with_chicken_kassa_cooked_in_the_bengali_style.jpg',
   'CC BY-SA 4.0', 'Subhrajyoti07',
   'https://commons.wikimedia.org/wiki/File:A_home_made_plate_of_mutton_biryani_served_with_chicken_kassa_cooked_in_the_bengali_style.jpg', 33),
  ('paneer-butter-masala', 'Paneer Butter Masala', 'veg', 'dinner', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/1/19/Paneer_butter_masala_2.jpg/960px-Paneer_butter_masala_2.jpg',
   'CC BY-SA 4.0', 'Gannu03',
   'https://commons.wikimedia.org/wiki/File:Paneer_butter_masala_2.jpg', 40),
  ('egg-curry', 'Egg Curry', 'egg', 'dinner', '1 plate',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Spicy_Anda_Curry.jpg/960px-Spicy_Anda_Curry.jpg',
   'CC BY-SA 4.0', 'onlybestrecipes.com',
   'https://commons.wikimedia.org/wiki/File:Spicy_Anda_Curry.jpg', 41),
  ('gulab-jamun', 'Gulab Jamun', 'veg', 'sweet', '1 piece',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/5/58/Two_Gulab_Jamun_in_a_plate_01.jpg/960px-Two_Gulab_Jamun_in_a_plate_01.jpg',
   'CC BY-SA 4.0', 'Suyash.dwivedi',
   'https://commons.wikimedia.org/wiki/File:Two_Gulab_Jamun_in_a_plate_01.jpg', 50),
  ('masala-chai', 'Masala Chai', 'veg', 'drink', '1 cup',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/0/04/Masala_Chai.JPG/960px-Masala_Chai.JPG',
   'Public domain', 'Miansari66',
   'https://commons.wikimedia.org/wiki/File:Masala_Chai.JPG', 60),
  ('mango-lassi', 'Mango Lassi', 'veg', 'drink', '1 glass',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/Pakora_with_sauce%2C_Mango_Lassi_for_drink%2C_Portland_Indian_Festival.jpg/960px-Pakora_with_sauce%2C_Mango_Lassi_for_drink%2C_Portland_Indian_Festival.jpg',
   'CC BY 2.0', 'Rob Nyland',
   'https://commons.wikimedia.org/wiki/File:Pakora_with_sauce,_Mango_Lassi_for_drink,_Portland_Indian_Festival.jpg', 61)
on conflict (slug) do update
  set name              = excluded.name,
      dietary           = excluded.dietary,
      meal              = excluded.meal,
      unit_label        = excluded.unit_label,
      image_url         = excluded.image_url,
      image_license     = excluded.image_license,
      image_attribution = excluded.image_attribution,
      image_source      = excluded.image_source,
      image_fetched_at  = now(),
      updated_at        = now();

-- ── seed: the combos ────────────────────────────────────────────────────────
-- Curated, not generated: each pair is something a Makrana kitchen actually
-- serves together. Whether a combo can be *bought* is decided at read time —
-- one store must stock every dish — so an unstocked combo is simply not shown
-- rather than shown with a price nobody can pay.
insert into public.food_combos (slug, name, meal, sort_order)
values
  ('chai-nashta', 'Chai Nashta', 'snack', 10),
  ('south-breakfast', 'South Breakfast', 'breakfast', 20),
  ('thali-sweet', 'Thali + Sweet', 'lunch', 30),
  ('rajasthani-platter', 'Rajasthani Platter', 'lunch', 40),
  ('biryani-combo', 'Biryani Combo', 'dinner', 50)
on conflict (slug) do update
  set name       = excluded.name,
      meal       = excluded.meal,
      sort_order = excluded.sort_order;

insert into public.food_combo_items (combo_id, food_dish_id, sort_order)
select c.id, d.id, x.ord
from (values
        ('chai-nashta',        'masala-chai',       1),
        ('chai-nashta',        'samosa',            2),
        ('south-breakfast',    'masala-dosa',       1),
        ('south-breakfast',    'mango-lassi',       2),
        ('thali-sweet',        'veg-thali',         1),
        ('thali-sweet',        'gulab-jamun',       2),
        ('rajasthani-platter', 'dal-baati-churma',  1),
        ('rajasthani-platter', 'mango-lassi',       2),
        ('biryani-combo',      'mutton-biryani',    1),
        ('biryani-combo',      'mango-lassi',       2)
     ) as x(combo_slug, dish_slug, ord)
join public.food_combos c on c.slug = x.combo_slug
join public.food_dishes d on d.slug = x.dish_slug
on conflict (combo_id, food_dish_id) do nothing;
