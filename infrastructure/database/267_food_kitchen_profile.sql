-- 267 — kitchen profile fields on stores, read through get_food_menu().
--
-- The Zaff Food mini app shows Restaurants, Cloud Kitchens and Home Kitchens as
-- different kinds of kitchen, with their prep time. Nothing in the schema said
-- which kind a shop is, so this adds one nullable column:
--
--   stores.kitchen_type  'restaurant' | 'cloud_kitchen' | 'home_kitchen'
--
-- NULL means "not told yet" and the app shows a generic Kitchen badge. It is
-- never guessed from the shop name.
--
-- get_food_menu() carries the two new listing fields (kitchen_type and
-- prep_time_minutes) so the menu screen still needs one round trip.

alter table public.stores
  add column if not exists kitchen_type text;

alter table public.stores
  drop constraint if exists stores_kitchen_type_check;

alter table public.stores
  add constraint stores_kitchen_type_check
  check (
    kitchen_type is null
    or kitchen_type in ('restaurant', 'cloud_kitchen', 'home_kitchen')
  );

comment on column public.stores.kitchen_type is
  'Food kitchen kind: restaurant, cloud_kitchen or home_kitchen. NULL means unknown and the app shows a generic Kitchen badge.';

-- ── get_food_menu() — the read ──────────────────────────────────────────────
-- SECURITY INVOKER on purpose: the caller's RLS decides which listings exist,
-- so anon gets the public menu and a merchant sees nothing extra.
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
                'image_url',           p.image_url,
                'kitchen_type',        st.kitchen_type,
                'prep_time_minutes',   st.prep_time_minutes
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
  'The food menu in one call: active dishes with live listings per dish (price, stock, kitchen kind, prep time), plus combo definitions. Invoker-rights — RLS filters what the caller may see.';

revoke all on function public.get_food_menu() from public;
grant execute on function public.get_food_menu() to anon, authenticated;
