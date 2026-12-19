-- 192_reuse_demo_listings.sql
--
-- Fifteen listings so the two ReUse rails on Home can be looked at before a single
-- neighbour has posted anything. Without them the rails correctly render nothing, which
-- makes the feature impossible to review on a phone.
--
-- What makes this honest rather than fake:
--
--   * every row is marked `is_demo = true`. One query removes the lot:
--         delete from public.reuse_listings where is_demo;
--     Nothing else in the system has to know the flag exists.
--   * **no photographs.** `image_paths` is empty for all fifteen, so the cards draw the
--     category glyph tile. A stock photo of somebody else's cycle would be a lie about
--     what is for sale; a glyph is a placeholder that says so.
--   * **no brands in the titles.** "Mixer grinder", not a brand — a demo row must not
--     put a manufacturer's name next to a price we made up.
--   * prices are ordinary second-hand Makrana numbers, marked demo, and they are not
--     wired to any payment path: tapping a card still opens nothing until the item screen
--     ships.
--   * the seller is a real profile rather than a phantom uuid, so seller-side queries and
--     RLS behave exactly as they will with real listings — **if that profile exists**.
--     `reuse_listings.seller_id` references `auth.users`, and creating a fake auth user in
--     a live database to hang demo rows from is not a trade worth making, so the insert is
--     guarded: on a fresh or production database, where the demo seller is absent, this
--     file seeds nothing and the rails render their empty state (which is correct). Create
--     the demo seller first if you are reviewing the rails.
--
-- Coordinates sit within a few hundred metres of Makrana's main road, so distance sorting
-- runs for real instead of comparing nulls.

begin;

alter table public.reuse_listings
  add column if not exists is_demo boolean not null default false;

comment on column public.reuse_listings.is_demo is
  'Seeded sample listing, not a real seller. Remove all of them with: delete from public.reuse_listings where is_demo;';

create index if not exists reuse_listings_is_demo_idx
  on public.reuse_listings (is_demo)
  where is_demo;

insert into public.reuse_listings
  (seller_id, title, description, category_slug, deal, area, condition,
   price_paise, rent_per_day_paise, deposit_paise, status, confirmed_at,
   latitude, longitude, is_demo)
select * from (values
  -- for sale -------------------------------------------------------------------------
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Gents cycle', 'Daily use, both tyres new last month.',
   'sports', 'sell', 'Station Road', 'good', 240000, null, null, 'active', now(), 27.0477, 74.7161, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Study table', 'Wooden, one drawer, slight scratch on top.',
   'furniture', 'sell', 'Naya Bazaar', 'good', 120000, null, null, 'active', now(), 27.0461, 74.7149, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Mixer grinder', 'Three jars, working, only 1 year old.',
   'appliances', 'sell', 'Adarsh Nagar', 'like_new', 85000, null, null, 'active', now(), 27.0498, 74.7191, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Steel almirah', 'Two doors, with locker, shifting so selling.',
   'furniture', 'sell', 'Kuchaman Road', 'good', 650000, null, null, 'active', now(), 27.0429, 74.7102, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Water cooler', '25 litre, cools properly, used in shop.',
   'appliances', 'sell', 'Bypass Road', 'fair', 450000, null, null, 'active', now(), 27.0521, 74.7213, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Sewing machine', 'Hand machine, serviced, works smooth.',
   'appliances', 'sell', 'Naya Bazaar', 'good', 380000, null, null, 'active', now(), 27.0458, 74.7155, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Guitar', 'Acoustic, six string, one peg replaced.',
   'other', 'sell', 'Station Road', 'good', 320000, null, null, 'active', now(), 27.0482, 74.7168, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Sofa set 3+1+1', 'Grey fabric, clean, no tears.',
   'furniture', 'sell', 'Adarsh Nagar', 'good', 900000, null, null, 'active', now(), 27.0503, 74.7198, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Iron press', 'Heavy weight, good for shop use.',
   'appliances', 'sell', 'Kuchaman Road', 'fair', 120000, null, null, 'active', now(), 27.0435, 74.7091, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Badminton racket set', 'Two rackets, cover and 3 shuttles.',
   'sports', 'sell', 'Bypass Road', 'good', 90000, null, null, 'active', now(), 27.0514, 74.7204, true),

  -- for rent -------------------------------------------------------------------------
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'DSLR camera', 'Wedding and function use, body + one lens.',
   'electronics', 'rent', 'Station Road', 'good', null, 35000, 500000, 'active', now(), 27.0472, 74.7157, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Drill machine', 'With three bits, for home work.',
   'tools', 'rent', 'Naya Bazaar', 'good', null, 15000, 100000, 'active', now(), 27.0465, 74.7142, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Plastic chairs (10)', 'Function chairs, stackable.',
   'furniture', 'rent', 'Adarsh Nagar', 'good', null, 20000, 50000, 'active', now(), 27.0492, 74.7186, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Folding tables (2)', 'For functions, 4x2 feet each.',
   'furniture', 'rent', 'Kuchaman Road', 'good', null, 25000, 60000, 'active', now(), 27.0441, 74.7117, true),
  ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'Projector', 'Full HD, with screen and cable.',
   'electronics', 'rent', 'Bypass Road', 'like_new', null, 60000, 300000, 'active', now(), 27.0527, 74.7221, true)
) as demo(seller_id, title, description, category_slug, deal, area, condition,
   price_paise, rent_per_day_paise, deposit_paise, status, confirmed_at,
   latitude, longitude, is_demo)
where exists (
  select 1 from auth.users where id = '88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'
);

commit;
