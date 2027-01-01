-- 268 — demo kitchens for Zaff Food (Makrana): kitchen type, prep time, dishes and stock.
--
-- 267 added stores.kitchen_type, and get_food_menu() reads it, but no store
-- carried food listings, so the live app showed an empty kitchen list. This seed
-- puts three clearly-marked demo kitchens (is_demo = true) on the menu:
--
--   Royal Tandoor Hub   restaurant     20 min
--   Desi Flame          cloud_kitchen  22 min
--   Ammi Ki Rasoi       home_kitchen   25 min
--
-- Every row is idempotent (fixed UUIDs, on conflict do update / do nothing) and
-- prices come from the real listing rows; no invented numbers in the app. Photos
-- and licences are copied from the licensed food_dishes rows (206).

-- ── demo merchant + food category + kitchens ────────────────────────────────
insert into public.merchants (id, business_name, kyc_status, is_active, is_demo, is_house)
values ('44444444-4444-4444-8444-444444444400', 'Zaff Food Demo Kitchens', 'verified', true, true, false)
on conflict (id) do update
set business_name = excluded.business_name,
    kyc_status = 'verified',
    is_active = true,
    is_demo = true;

insert into public.categories (name, slug, sort_order, is_active)
values ('Food', 'food', 140, true)
on conflict (slug) do update
set name = excluded.name,
    is_active = true;

insert into public.stores (
  id, merchant_id, service_zone_id, name, slug, fulfillment_type,
  address_line1, city, state, pincode, lat, lng,
  is_open, opens_at, closes_at, prep_time_minutes, min_order_paise,
  is_active, is_demo, is_house, kitchen_type
) values
  ('44444444-4444-4444-8444-444444444401', '44444444-4444-4444-8444-444444444400',
   '11111111-1111-4111-8111-111111111101', 'Royal Tandoor Hub', 'royal-tandoor-hub', 'merchant',
   'Near Railway Station Circle, Main Bazaar', 'Makrana', 'Rajasthan', '341505', 27.0382, 74.7248,
   true, '07:00:00', '22:30:00', 20, 9900, true, true, false, 'restaurant'),
  ('44444444-4444-4444-8444-444444444402', '44444444-4444-4444-8444-444444444400',
   '11111111-1111-4111-8111-111111111101', 'Desi Flame', 'desi-flame', 'merchant',
   'Borawar Road, Near Marble Mandi', 'Makrana', 'Rajasthan', '341505', 27.029, 74.7412,
   true, '07:00:00', '22:30:00', 22, 9900, true, true, false, 'cloud_kitchen'),
  ('44444444-4444-4444-8444-444444444403', '44444444-4444-4444-8444-444444444400',
   '11111111-1111-4111-8111-111111111102', 'Ammi Ki Rasoi', 'ammi-ki-rasoi', 'merchant',
   'Sharifa Colony, Joosri Road', 'Makrana', 'Rajasthan', '341505', 27.0378, 74.725,
   true, '07:00:00', '22:30:00', 25, 9900, true, true, false, 'home_kitchen')
on conflict (id) do update
set name = excluded.name,
    kitchen_type = excluded.kitchen_type,
    prep_time_minutes = excluded.prep_time_minutes,
    is_active = true,
    is_open = true,
    is_demo = true,
    merchant_id = excluded.merchant_id,
    service_zone_id = excluded.service_zone_id;

-- ── one shared product per master dish ──────────────────────────────────────
insert into public.products (
  category_id, sku, name, slug, unit_label, gst_bps, is_active,
  dietary, image_url, is_veg, food_dish_id
)
select c.id,
       'FD-' || upper(substr(md5(d.id::text), 1, 10)),
       d.name,
       'fd-' || d.slug,
       d.unit_label,
       0,
       true,
       d.dietary,
       d.image_url,
       d.dietary = 'veg',
       d.id
from public.food_dishes d
cross join (select id from public.categories where slug = 'food') c
where d.is_active
  and not exists (
    select 1 from public.products p where p.food_dish_id = d.id and p.is_active
  );

insert into public.product_images (product_id, url, kind, license, attribution, ai_generated, status)
select p.id, d.image_url, 'real', d.image_license, d.image_attribution, false, 'approved'
from public.products p
join public.food_dishes d on d.id = p.food_dish_id
where p.food_dish_id is not null
  and not exists (select 1 from public.product_images pi where pi.product_id = p.id);

-- ── kitchens' shelves and stock ─────────────────────────────────────────────
insert into public.store_products (store_id, product_id, mrp_paise, selling_price_paise, is_available)
select v.store_id::uuid, p.id, v.mrp_paise, v.selling_paise, true
from (values
  ('44444444-4444-4444-8444-444444444401', 'veg-biryani', 18000, 16000),
  ('44444444-4444-4444-8444-444444444401', 'mutton-biryani', 32000, 28000),
  ('44444444-4444-4444-8444-444444444401', 'paneer-butter-masala', 24000, 22000),
  ('44444444-4444-4444-8444-444444444401', 'egg-curry', 18000, 16000),
  ('44444444-4444-4444-8444-444444444401', 'masala-chai', 2500, 2000),
  ('44444444-4444-4444-8444-444444444401', 'gulab-jamun', 4000, 3000),
  ('44444444-4444-4444-8444-444444444402', 'veg-thali', 14000, 12000),
  ('44444444-4444-4444-8444-444444444402', 'dal-baati-churma', 16000, 14000),
  ('44444444-4444-4444-8444-444444444402', 'veg-biryani', 18000, 16000),
  ('44444444-4444-4444-8444-444444444402', 'paneer-butter-masala', 24000, 22000),
  ('44444444-4444-4444-8444-444444444402', 'masala-chai', 2500, 2000),
  ('44444444-4444-4444-8444-444444444402', 'mango-lassi', 6000, 5000),
  ('44444444-4444-4444-8444-444444444403', 'poha', 5000, 4000),
  ('44444444-4444-4444-8444-444444444403', 'idli-sambar', 6000, 5000),
  ('44444444-4444-4444-8444-444444444403', 'masala-dosa', 7000, 6000),
  ('44444444-4444-4444-8444-444444444403', 'kachori', 2500, 2000),
  ('44444444-4444-4444-8444-444444444403', 'veg-thali', 14000, 12000),
  ('44444444-4444-4444-8444-444444444403', 'dal-baati-churma', 16000, 14000)
) as v(store_id, dish_slug, mrp_paise, selling_paise)
join public.food_dishes d on d.slug = v.dish_slug
join public.products p on p.food_dish_id = d.id and p.is_active
on conflict (store_id, product_id) do update
set mrp_paise = excluded.mrp_paise,
    selling_price_paise = excluded.selling_price_paise,
    is_available = true;

insert into public.inventory (store_product_id, store_id, on_hand_qty, reserved_qty, low_stock_threshold)
select sp.id, sp.store_id, 50, 0, 10
from public.store_products sp
join public.products p on p.id = sp.product_id
where p.food_dish_id is not null
  and sp.store_id in (
    '44444444-4444-4444-8444-444444444401',
    '44444444-4444-4444-8444-444444444402',
    '44444444-4444-4444-8444-444444444403'
  )
on conflict (store_product_id) do update
set on_hand_qty = greatest(public.inventory.on_hand_qty, 50),
    reserved_qty = least(public.inventory.reserved_qty, public.inventory.on_hand_qty),
    low_stock_threshold = 10;
