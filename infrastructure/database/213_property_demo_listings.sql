-- 213 — sample property rows, so the screen can be looked at before Makrana lists.
--
-- The same honesty rules as 192 (ReUse demo rows), because a fake house is worse
-- than a fake cycle: somebody could read a made-up rent, call a number and be told
-- the house does not exist. So:
--
--   * every row is `is_demo = true`; one statement removes all of them:
--         delete from public.property_listings where is_demo;
--   * **no photographs.** The cards draw a glyph tile. A stock photo of somebody's
--     real house would be a lie about what is available.
--   * **no owner names, no phone numbers.** There is deliberately no phone column:
--     a seeker raises a `visit` lead, and the contact stays inside the app.
--   * localities are Makrana's real ones so the filter behaves like the pilot will,
--     and prices are ordinary local numbers, marked demo.
--   * rows hang from an existing profile, never a fabricated auth user: on a fresh
--     or production database this file seeds nothing and the screen shows its empty
--     state, which is the correct thing to show.

begin;

insert into public.property_listings
  (owner_id, intent, property_type, bhk, area_sqft, floor, total_floors, facing,
   age_years, furnishing, available_from, price_paise, deposit_paise, brokerage_paise,
   locality, address_hint, amenities, title, description, is_demo)
select
  v.owner_id, v.intent, v.property_type, v.bhk, v.area_sqft, v.floor, v.total_floors,
  v.facing, v.age_years, v.furnishing, v.available_from, v.price_paise, v.deposit_paise,
  v.brokerage_paise, v.locality, v.address_hint, v.amenities, v.title, v.description,
  true
from (
  values
    ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'rent', 'flat', 2::smallint, 650, 1::smallint, 3::smallint,
     'east', 6::smallint, 'semi', '2027-01-05'::date, 450000::bigint, 900000::bigint, 0::bigint,
     'Malviya Nagar', 'Station road se 5 minute',
     array['water', 'parking', 'toilet']::text[],
     '2 kamre, semi-furnished, Malviya Nagar',
     'Do kamre, ek hall, borewell paani, do-pahiya parking. Family ke liye theek.'),
    ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'rent', 'room', 1::smallint, 180, 0::smallint, 1::smallint,
     'north', 12::smallint, 'unfurnished', '2027-01-01'::date, 150000::bigint, 300000::bigint, 0::bigint,
     'Sadar Bazar', 'Main road ke paas',
     array['water', 'toilet']::text[],
     'Ek kamra, Sadar Bazar ke paas',
     'Akela aadmi ya student ke liye. Common bathroom, 24 ghante paani.'),
    ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'commercial', 'shop', null::smallint, 400, 0::smallint, 2::smallint,
     'east', 10::smallint, 'unfurnished', '2027-02-01'::date, 1200000::bigint, 2400000::bigint, 600000::bigint,
     'Main Road', 'Marble mandi ke saamne',
     array['frontage', 'shutter', 'power']::text[],
     'Dukaan, Main Road frontage',
     '400 sqft dukaan, road facing shutter, teen-phase connection. Dukaan ya office ke liye.'),
    ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'sale', 'house', 3::smallint, 1200, 0::smallint, 2::smallint,
     'west', 18::smallint, 'unfurnished', null::date, 3500000000::bigint, null::bigint, 10000000::bigint,
     'Bharat Nagar', 'School ke paas',
     array['water', 'parking', 'boundary']::text[],
     'Purana makan, 1200 sqft, Bharat Nagar',
     'Aangan ke saath purana makan. Registry se pehle document check karwa lein.'),
    ('88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'::uuid, 'sale', 'plot', null::smallint, 2000, null::smallint, null::smallint,
     null::text, null::smallint, 'unfurnished', null::date, 2500000000::bigint, null::bigint, 0::bigint,
     'Gandhi Colony', 'Colony ki andar wali gali',
     array['boundary', 'road']::text[],
     'Plot, 2000 sqft, Gandhi Colony',
     'Chaar taraf boundary, colony ki pukki gali. Naap aur jamabandi khud check karwa lein.')
) as v(owner_id, intent, property_type, bhk, area_sqft, floor, total_floors, facing,
       age_years, furnishing, available_from, price_paise, deposit_paise,
       brokerage_paise, locality, address_hint, amenities, title, description)
where exists (
  select 1 from auth.users where id = '88d4c82e-fb80-4fed-a2d9-a76a7a18cc80'
);

commit;
