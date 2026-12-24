-- 240 — Zaff Property: jagah, saamaan nahi.
--
-- ReUse me cheez haath badalti hai, ek baar ka sauda. Property me rishta hota hai:
-- kiraya mahino ka, khareed saal-bhar ke contract ka. Isliye apna table, apna route,
-- aur apne filters — condition-grading aur "buy now" yahan bekaar hain.
--
-- ## Jo yeh table jaan-boojh kar nahi karta
--
-- **Paisa nahi.** Koi booking amount nahi, koi token nahi, deposit Zaff ke paas nahi,
-- rent collection nahi. `deposit_paise` wo hai jo **malik** kirayedar se maangta hai,
-- aur `brokerage_paise` wo jo **broker** maangta hai — dono listing par likhe hue
-- sach hain, platform ki kamai nahi. Property me fraud ka sabse aam raasta booking
-- amount hai, aur us paise ko wapas karne ke liye agreement, dispute aur refund flow
-- chahiye; teenon ke bina paisa lena sirf ek naya jhagda kharidna hai.
--
-- **Ownership verify nahi hoti.** v1 me hum registry/jamabandi nahi dekhte, isliye
-- table me `ownership_verified` column hi nahi hai. Jo column nahi hai, wo badge
-- nahi ban sakta.
--
-- ## RERA (negotiable nahi)
--
-- Rajasthan me 500 sq m se zyada land ya 8 se zyada flats/plots wale project ko
-- advertise karne se pehle RajRERA registration chahiye (RAJ/P/YYYY/NNNN), aur
-- advertisement me number + authority ki website doni chahiye. Isliye
-- `rera_status` column hai aur `claimed` ka matlab sirf itna hai ki owner ne number
-- diya — page par saaf likha jaata hai ki hum use verify nahi karte.

create table if not exists public.property_listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  /** Kiraya, khareed, ya commercial (dukaan/godown/workshop). */
  intent text not null default 'rent',
  property_type text not null default 'flat',
  /** Kamre. Plot/dukaan ke liye null — 0 likhna jhooth hota. */
  bhk smallint,
  area_sqft integer,
  floor smallint,
  total_floors smallint,
  facing text,
  age_years smallint,
  furnishing text not null default 'unfurnished',
  available_from date,
  /**
   * `intent = 'rent'` / `'commercial'` → mahine ka kiraya; `intent = 'sale'` → poora
   * daam. Ek hi column, matlab `intent` se — do columns me se ek hamesha null rehta,
   * aur "kaunsa price sach hai" ka sawaal har query me aata.
   */
  price_paise bigint,
  deposit_paise bigint,
  brokerage_paise bigint not null default 0,
  locality text not null,
  /** Ghar ka exact address kabhi public nahi — sirf "station ke paas" jaisa hint. */
  address_hint text,
  amenities text[] not null default '{}',
  /** RajRERA number, jaisa owner ne diya. Format check neeche hai. */
  rera_number text,
  rera_status text not null default 'not_applicable',
  title text not null,
  description text,
  photo_urls text[] not null default '{}',
  /** Seeded sample row (see 213). `delete from property_listings where is_demo;` */
  is_demo boolean not null default false,
  status text not null default 'active',
  /** 60 din baad listing khud expire hoti hai — bina expiry portal kabadkhana ban jaata hai. */
  expires_at timestamptz not null default now() + interval '60 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint property_title_len check (char_length(btrim(title)) between 3 and 80),
  constraint property_locality_len check (char_length(btrim(locality)) between 2 and 60),
  constraint property_description_len check (description is null or char_length(description) <= 800),
  constraint property_intent check (intent in ('rent', 'sale', 'commercial')),
  constraint property_type check (
    property_type in ('flat', 'house', 'room', 'pg', 'shop', 'office', 'godown', 'plot', 'workshop')
  ),
  constraint property_furnishing check (furnishing in ('unfurnished', 'semi', 'furnished')),
  constraint property_status check (status in ('active', 'paused', 'rented', 'sold', 'expired')),
  constraint property_rera_status check (
    rera_status in ('not_applicable', 'claimed', 'verified', 'unregistered')
  ),
  constraint property_bhk_range check (bhk is null or bhk between 1 and 10),
  constraint property_area_range check (area_sqft is null or area_sqft between 50 and 100000),
  constraint property_floor_range check (floor is null or floor between -2 and 60),
  constraint property_total_floors_range check (total_floors is null or total_floors between 0 and 60),
  constraint property_age_range check (age_years is null or age_years between 0 and 100),
  /* Monthly rent ₹500–₹10L; sale ₹1L–₹100 crore. Outside that is a typo or a joke. */
  constraint property_price_range check (
    price_paise is null
    or (intent in ('rent', 'commercial') and price_paise between 50000 and 100000000)
    or (intent = 'sale' and price_paise between 10000000 and 100000000000)
  ),
  constraint property_has_price check (price_paise is not null),
  constraint property_deposit_range check (deposit_paise is null or deposit_paise between 0 and 100000000),
  constraint property_brokerage_range check (brokerage_paise between 0 and 100000000),
  /* A RERA number that does not look like one is worse than none: it is a badge
   * somebody will read as checked. `claimed`/`verified` require the shape. */
  constraint property_rera_number_shape check (
    rera_status in ('not_applicable', 'unregistered')
    or (rera_number is not null and rera_number ~ '^RAJ/P/[0-9]{4}/[0-9]{3,5}$')
  )
);

comment on table public.property_listings is
  'Zaff Property: a place to rent, buy or run a shop from. No money moves through this table — deposit is the owner''s ask, brokerage the broker''s, and Zaff collects neither.';
comment on column public.property_listings.price_paise is
  'Monthly rent when intent is rent/commercial, full asking price when intent is sale.';
comment on column public.property_listings.rera_status is
  'not_applicable (plot/old building), claimed (owner typed a number, we did not check), verified (an admin matched it on rera.rajasthan.gov.in), unregistered (no number given).';
comment on column public.property_listings.expires_at is
  'Listings expire so the market does not fill with rented houses. The owner renews; nothing renews silently.';

create index if not exists property_listings_browse_idx
  on public.property_listings (intent, status, created_at desc);

create index if not exists property_listings_owner_idx
  on public.property_listings (owner_id, created_at desc);

/* Locality is the filter Makrana actually uses ("Malviya Nagar", "station ke paas"),
 * so it gets a trigram index rather than an equality btree. pg_trgm is already live. */
create index if not exists property_listings_locality_trgm_idx
  on public.property_listings using gin (locality gin_trgm_ops);

create index if not exists property_listings_title_trgm_idx
  on public.property_listings using gin (title gin_trgm_ops);

create index if not exists property_listings_is_demo_idx
  on public.property_listings (is_demo)
  where is_demo;

/*
 * Leads — the only write a seeker makes.
 *
 * `visit` is about one listing (visit ka slot maangna). `broker`, `legal`,
 * `typing`, `stamp` and `callback` are service asks: the customer wants a person,
 * not a listing, and v1 has no marketplace of providers yet, so the row is the
 * promise that somebody will call. `listing_id` is therefore required for `visit`
 * and optional for the rest — a constraint, not a convention.
 */
create table if not exists public.property_leads (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.property_listings (id) on delete cascade,
  seeker_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  note text,
  status text not null default 'new',
  created_at timestamptz not null default now(),

  constraint property_lead_kind check (
    kind in ('visit', 'broker', 'legal', 'typing', 'stamp', 'callback')
  ),
  constraint property_lead_status check (status in ('new', 'contacted', 'closed')),
  constraint property_lead_note_len check (note is null or char_length(note) <= 500),
  constraint property_lead_listing check (kind <> 'visit' or listing_id is not null)
);

comment on table public.property_leads is
  'One row per ask: a visit, or a request for a broker / lawyer / typist / stamp work. The contact is the seeker''s own account — nothing extra is collected here.';

create index if not exists property_leads_listing_idx
  on public.property_leads (listing_id, created_at desc);

create index if not exists property_leads_seeker_idx
  on public.property_leads (seeker_id, created_at desc);

/* One open visit ask per seeker per listing: tapping "visit maango" twice is an
 * accident, not two visits. The partial index makes the accident impossible. */
create unique index if not exists property_leads_one_open_visit
  on public.property_leads (listing_id, seeker_id)
  where kind = 'visit' and status <> 'closed';

alter table public.property_listings enable row level security;
alter table public.property_leads enable row level security;

drop policy if exists property_listings_read on public.property_listings;
create policy property_listings_read on public.property_listings
  for select to anon, authenticated
  using (status = 'active' or owner_id = (select auth.uid()));

drop policy if exists property_listings_insert on public.property_listings;
create policy property_listings_insert on public.property_listings
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists property_listings_update on public.property_listings;
create policy property_listings_update on public.property_listings
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists property_listings_delete on public.property_listings;
create policy property_listings_delete on public.property_listings
  for delete to authenticated
  using (owner_id = (select auth.uid()));

/* A seeker reads their own asks; an owner reads the asks on their own listings. */
drop policy if exists property_leads_read on public.property_leads;
create policy property_leads_read on public.property_leads
  for select to authenticated
  using (
    seeker_id = (select auth.uid())
    or exists (
      select 1 from public.property_listings p
      where p.id = property_leads.listing_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists property_leads_insert on public.property_leads;
create policy property_leads_insert on public.property_leads
  for insert to authenticated
  with check (seeker_id = (select auth.uid()));

/* Status lives on the lead, not on the seeker: the owner moves new → contacted. */
drop policy if exists property_leads_update_owner on public.property_leads;
create policy property_leads_update_owner on public.property_leads
  for update to authenticated
  using (
    exists (
      select 1 from public.property_listings p
      where p.id = property_leads.listing_id and p.owner_id = (select auth.uid())
    )
  )
  with check (true);

revoke all on public.property_listings from anon, authenticated;
grant select on public.property_listings to anon, authenticated;
grant insert, update, delete on public.property_listings to authenticated;

revoke all on public.property_leads from anon, authenticated;
grant select, insert, update on public.property_leads to authenticated;
