-- 178 — Zaff ReUse: things people in Makrana already own, to sell or to rent.
--
-- The feature as the founder described it: a place where a user can buy, sell and
-- rent an item. That is three flows over one row, so the row is one table with a
-- `deal` rather than three tables that would drift apart.
--
-- ## What this table deliberately does not do
--
-- No money moves here. There is no price column the platform is paid from, no
-- escrow, no deposit held by us, and no delivery order behind an item — because a
-- second-hand sale is agreed between two people who meet, and a rental is a promise
-- about a thing coming back. Taking a payment we cannot refund without a contract,
-- a condition check and a return flow would be a fake of all three. The page says
-- "cash when you meet" and means it; `price_paise` is what the seller asks, nothing
-- more.
--
-- ## Why `deal` and not two booleans
--
-- "Sell and rent" is a real answer ("cycle for sale, or ₹50 a day"), and two
-- booleans allow the nonsense of neither. One column with three legal values makes
-- the nonsense unrepresentable, and the CHECKs below make "sell with no price" and
-- "rent with no daily rate" unrepresentable too — a listing with neither would be a
-- card that cannot be acted on.

create table if not exists public.reuse_listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  category_slug text not null,
  /** `sell`, `rent`, or `both` — both means the owner will hear either offer. */
  deal text not null default 'sell',
  /** Where the thing is. Free text: Makrana's neighbourhoods are not a dropdown yet. */
  area text,
  condition text not null default 'good',
  /** What the seller asks, in paise. Null when the item is rent-only. */
  price_paise integer,
  /** Per-day rate for a rental. Null when the item is sale-only. */
  rent_per_day_paise integer,
  /** Returnable security the owner wants for a rental. Never collected by us. */
  deposit_paise integer,
  image_url text,
  zone_id uuid references public.service_zones (id) on delete set null,
  /** `active` is the only state a customer can see. */
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint reuse_title_len check (char_length(btrim(title)) between 3 and 80),
  constraint reuse_description_len check (description is null or char_length(description) <= 600),
  constraint reuse_category check (
    category_slug in (
      'furniture', 'appliances', 'electronics', 'books', 'clothing',
      'kitchen', 'kids', 'tools', 'sports', 'other'
    )
  ),
  constraint reuse_deal check (deal in ('sell', 'rent', 'both')),
  constraint reuse_condition check (condition in ('new', 'like_new', 'good', 'fair')),
  constraint reuse_status check (status in ('active', 'paused', 'closed')),
  constraint reuse_price_range check (price_paise is null or price_paise between 1000 and 50000000),
  constraint reuse_rent_range check (
    rent_per_day_paise is null or rent_per_day_paise between 100 and 5000000
  ),
  constraint reuse_deposit_range check (deposit_paise is null or deposit_paise between 0 and 50000000),
  /* A listing must be actionable: something to pay, or something to pay per day. */
  constraint reuse_has_a_price check (
    (deal = 'sell' and price_paise is not null)
    or (deal = 'rent' and rent_per_day_paise is not null)
    or (deal = 'both' and price_paise is not null and rent_per_day_paise is not null)
  )
);

create index if not exists reuse_listings_browse_idx
  on public.reuse_listings (status, created_at desc);

create index if not exists reuse_listings_seller_idx
  on public.reuse_listings (seller_id, created_at desc);

create index if not exists reuse_listings_zone_idx
  on public.reuse_listings (zone_id) where status = 'active';

alter table public.reuse_listings enable row level security;

-- Anyone may look at a live listing. A paused or closed one stays visible to its
-- owner only: the seller taking an item off the market is not a customer's business
-- to keep browsing.
drop policy if exists reuse_listings_read on public.reuse_listings;
create policy reuse_listings_read on public.reuse_listings
  for select to anon, authenticated
  using (status = 'active' or seller_id = auth.uid());

drop policy if exists reuse_listings_insert on public.reuse_listings;
create policy reuse_listings_insert on public.reuse_listings
  for insert to authenticated
  with check (seller_id = auth.uid());

drop policy if exists reuse_listings_update on public.reuse_listings;
create policy reuse_listings_update on public.reuse_listings
  for update to authenticated
  using (seller_id = auth.uid())
  with check (seller_id = auth.uid());

drop policy if exists reuse_listings_delete on public.reuse_listings;
create policy reuse_listings_delete on public.reuse_listings
  for delete to authenticated
  using (seller_id = auth.uid());

revoke all on public.reuse_listings from anon, authenticated;
grant select on public.reuse_listings to anon, authenticated;
grant insert, update, delete on public.reuse_listings to authenticated;

comment on table public.reuse_listings is
  'Zaff ReUse: a neighbour''s item for sale or for rent. No money and no delivery moves through this table — cash on handover, agreed between the two people.';
comment on column public.reuse_listings.deal is
  'sell | rent | both. Constrained so that a listing always has a price the customer can act on.';
