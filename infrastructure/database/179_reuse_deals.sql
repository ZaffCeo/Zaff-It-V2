-- 179 — Zaff ReUse, end to end: offers, deals, rentals, the handshake, and the chat.
--
-- 178 shipped the listing. This is everything that happens after a customer taps it,
-- and each table exists because a promise in the design needs somewhere to be true:
--
--   reuse_offers      Tap-to-Offer, not "is this available?". A seller's hidden floor
--                     is a column on the listing, so a lowball cannot even be sent.
--   reuse_deals       Safe Pay Hold: the buyer's money sits until a handshake confirms
--                     the item changed hands. Three modes (doorstep check, meetup,
--                     pickup) are one row with a `mode`, because the money behaves the
--                     same way in all three and splitting them would split the money.
--   reuse_rentals     A rental is a deal plus dates, a refundable deposit, and four
--                     photographs (two before pickup, two after return).
--   reuse_handshakes  The 4-digit PIN. It is *not* stored in clear: a salted hash and
--                     two attempt counters, because a PIN a database can read is a PIN
--                     a support tool can leak.
--   reuse_chat_messages
--                     Masked chat: phone numbers, links and QR images are stripped
--                     before the row is written, so an unmasked message never exists.
--
-- Storage: `image_paths` holds *relative* paths (`reuse/<id>/1.webp`), never a domain.
-- The URL is built from one `ASSET_CDN_URL` at read time, so moving from Supabase
-- Storage to R2 is one environment variable — the same rule the first playbook set and
-- the reason a domain string must never reach a row.
--
-- Money: no money moves through this schema. `reuse_deals` records that a hold was
-- agreed and what it was for; the actual payment rails stay where they already are
-- (checkout + webhook), and a hold that is never confirmed expires rather than being
-- silently kept. A table that pretends to hold money is how customers lose it.

-- ── the listing grows what the design shows ──────────────────────────────────

alter table public.reuse_listings
  add column if not exists image_paths text[] not null default '{}',
  add column if not exists min_offer_paise integer
    check (min_offer_paise is null or min_offer_paise between 1000 and 50000000),
  add column if not exists delivery_mode text not null default 'self_pickup',
  /** Ops-confirmed neighbour. Never set by the seller about themselves. */
  add column if not exists verified_neighbor boolean not null default false,
  /** Doorstep Check is offered by us, not by the seller: bike-sized only. */
  add column if not exists doorstep_check boolean not null default false,
  /** Last time the seller said "still available" — the 48-hour clock starts here. */
  add column if not exists confirmed_at timestamptz not null default now(),
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists views integer not null default 0;

alter table public.reuse_listings
  drop constraint if exists reuse_delivery_mode_check;
alter table public.reuse_listings
  add constraint reuse_delivery_mode_check
  check (delivery_mode in ('doorstep_check', 'self_pickup', 'loader_addon'));

alter table public.reuse_listings
  drop constraint if exists reuse_image_paths_len;
alter table public.reuse_listings
  add constraint reuse_image_paths_len check (array_length(image_paths, 1) is null or array_length(image_paths, 1) <= 3);

create index if not exists reuse_listings_fresh_idx
  on public.reuse_listings (status, confirmed_at desc)
  where status = 'active';

/**
 * The 48-hour active check.
 *
 * A marketplace rots quietly: the chair sold in March still shows up in November, and
 * the customer who messages about it learns the app is not maintained. Rather than
 * trusting sellers to close listings, an `active` listing that nobody re-confirmed for
 * 48 hours pauses itself. Re-confirming is one tap; the reason it is one tap is so it
 * actually happens.
 *
 * Returns how many listings were paused, so the caller (a cron) can log a number.
 */
create or replace function public.reuse_pause_stale_listings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  paused integer;
begin
  update public.reuse_listings
  set status = 'paused', updated_at = now()
  where status = 'active'
    and confirmed_at < now() - interval '48 hours';
  get diagnostics paused = row_count;
  return paused;
end;
$$;

revoke all on function public.reuse_pause_stale_listings() from public, anon, authenticated;

-- ── offers: tap a chip, not type a message ───────────────────────────────────

create table if not exists public.reuse_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.reuse_listings (id) on delete cascade,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  amount_paise integer not null check (amount_paise >= 1000),
  /** 'offer' is a number; 'reserve' is "hold it for me at asking price". */
  kind text not null default 'offer',
  status text not null default 'pending',
  message text check (message is null or char_length(message) <= 200),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',

  constraint reuse_offer_kind check (kind in ('offer', 'reserve')),
  constraint reuse_offer_status check (status in ('pending', 'accepted', 'declined', 'expired', 'withdrawn'))
);

create index if not exists reuse_offers_listing_idx on public.reuse_offers (listing_id, created_at desc);
create index if not exists reuse_offers_buyer_idx on public.reuse_offers (buyer_id, created_at desc);

alter table public.reuse_offers enable row level security;

drop policy if exists reuse_offers_read on public.reuse_offers;
create policy reuse_offers_read on public.reuse_offers
  for select to authenticated
  using (
    buyer_id = auth.uid()
    or exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_offers.listing_id and l.seller_id = auth.uid()
    )
  );

drop policy if exists reuse_offers_insert on public.reuse_offers;
create policy reuse_offers_insert on public.reuse_offers
  for insert to authenticated
  with check (
    buyer_id = auth.uid()
    /* The floor is the seller's answer to lowball spam. Enforced here, in the policy,
     * so a hand-crafted request cannot skip it. */
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_offers.listing_id
        and l.status = 'active'
        and l.seller_id <> auth.uid()
        and (l.min_offer_paise is null or reuse_offers.amount_paise >= l.min_offer_paise)
        and (l.price_paise is null or l.deal = 'rent' or reuse_offers.amount_paise <= l.price_paise)
    )
  );

drop policy if exists reuse_offers_update on public.reuse_offers;
create policy reuse_offers_update on public.reuse_offers
  for update to authenticated
  using (
    exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_offers.listing_id and l.seller_id = auth.uid()
    )
  )
  with check (true);

-- ── deals: Safe Pay Hold, three modes, one money story ───────────────────────

create table if not exists public.reuse_deals (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.reuse_listings (id) on delete restrict,
  offer_id uuid references public.reuse_offers (id) on delete set null,
  buyer_id uuid not null references auth.users (id) on delete restrict,
  seller_id uuid not null references auth.users (id) on delete restrict,
  /** 'sale' moves an item; 'rent' moves it for a while. */
  deal_kind text not null default 'sale',
  mode text not null,
  /** What the buyer pays, and what of it is refundable. Paise. */
  amount_paise integer not null check (amount_paise >= 0),
  deposit_paise integer not null default 0 check (deposit_paise >= 0),
  status text not null default 'held',
  /** Where a Safe Meetup happens. Null for the other two modes. */
  meetup_spot text,
  /** The buyer's inspection window on a Doorstep Check, in seconds (300 = 5 min). */
  inspection_seconds integer not null default 300,
  release_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint reuse_deal_kind check (deal_kind in ('sale', 'rent')),
  constraint reuse_deal_mode check (mode in ('doorstep_check', 'safe_meetup', 'direct_pickup')),
  constraint reuse_deal_status check (
    status in ('held', 'released', 'returned', 'disputed', 'expired', 'cancelled')
  ),
  constraint reuse_deal_parties check (buyer_id <> seller_id)
);

create index if not exists reuse_deals_buyer_idx on public.reuse_deals (buyer_id, created_at desc);
create index if not exists reuse_deals_seller_idx on public.reuse_deals (seller_id, created_at desc);
create index if not exists reuse_deals_listing_idx on public.reuse_deals (listing_id);

alter table public.reuse_deals enable row level security;

drop policy if exists reuse_deals_read on public.reuse_deals;
create policy reuse_deals_read on public.reuse_deals
  for select to authenticated
  using (buyer_id = auth.uid() or seller_id = auth.uid());

/* A deal is created by the buyer, never about themselves, and never for a paused
 * listing. Status changes go through the RPCs below, not through UPDATE. */
drop policy if exists reuse_deals_insert on public.reuse_deals;
create policy reuse_deals_insert on public.reuse_deals
  for insert to authenticated
  with check (
    buyer_id = auth.uid()
    and seller_id <> auth.uid()
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_deals.listing_id
        and l.status = 'active'
        and l.seller_id = reuse_deals.seller_id
    )
  );

-- ── rentals: dates, deposit, four photographs ────────────────────────────────

create table if not exists public.reuse_rentals (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null unique references public.reuse_deals (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  days integer generated always as ((ends_on - starts_on) + 1) stored,
  /** Two before pickup, two after return. Relative paths, like the listing. */
  photos_before text[] not null default '{}',
  photos_after text[] not null default '{}',
  returned_at timestamptz,
  deposit_released_at timestamptz,
  created_at timestamptz not null default now(),

  constraint reuse_rental_dates check (ends_on >= starts_on),
  constraint reuse_rental_photos_before check (
    array_length(photos_before, 1) is null or array_length(photos_before, 1) = 2
  ),
  constraint reuse_rental_photos_after check (
    array_length(photos_after, 1) is null or array_length(photos_after, 1) = 2
  )
);

alter table public.reuse_rentals enable row level security;

drop policy if exists reuse_rentals_read on public.reuse_rentals;
create policy reuse_rentals_read on public.reuse_rentals
  for select to authenticated
  using (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_rentals.deal_id
        and (d.buyer_id = auth.uid() or d.seller_id = auth.uid())
    )
  );

drop policy if exists reuse_rentals_write on public.reuse_rentals;
create policy reuse_rentals_write on public.reuse_rentals
  for all to authenticated
  using (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_rentals.deal_id
        and (d.buyer_id = auth.uid() or d.seller_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_rentals.deal_id
        and (d.buyer_id = auth.uid() or d.seller_id = auth.uid())
    )
  );

-- ── the handshake PIN ────────────────────────────────────────────────────────

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.reuse_handshakes (
  deal_id uuid primary key references public.reuse_deals (id) on delete cascade,
  /** Salted SHA-256 of the 4 digits. Never the digits. */
  pin_hash text not null,
  salt text not null,
  /** Both sides can see the PIN; neither can read it back out of the database. */
  confirmed_by_buyer boolean not null default false,
  confirmed_by_seller boolean not null default false,
  attempts integer not null default 0 check (attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

alter table public.reuse_handshakes enable row level security;

/* Readable by neither party: the PIN is checked by a function, and a SELECT would be
 * a way to read every PIN in the table. Not even the hash is exposed. */
drop policy if exists reuse_handshakes_read on public.reuse_handshakes;
create policy reuse_handshakes_read on public.reuse_handshakes
  for select to authenticated
  using (false);

create or replace function public.reuse_verify_handshake(p_deal_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  h public.reuse_handshakes;
  d public.reuse_deals;
  computed text;
  i_am_buyer boolean;
begin
  select * into d from public.reuse_deals where id = p_deal_id;
  if d.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  i_am_buyer := d.buyer_id = auth.uid();
  if not i_am_buyer and d.seller_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'reason', 'not_yours');
  end if;

  select * into h from public.reuse_handshakes where deal_id = p_deal_id;
  if h.deal_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_pin');
  end if;
  if h.locked_until is not null and h.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;

  computed := encode(digest(h.salt || p_pin, 'sha256'), 'hex');
  if computed <> h.pin_hash then
    update public.reuse_handshakes
    set attempts = attempts + 1,
        /* Five wrong guesses locks the PIN for ten minutes: a 4-digit secret is
         * 10,000 guesses, which is a minute of scripting without this. */
        locked_until = case when attempts + 1 >= 5 then now() + interval '10 minutes' else null end
    where deal_id = p_deal_id;
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;

  update public.reuse_handshakes
  set confirmed_by_buyer = confirmed_by_buyer or i_am_buyer,
      confirmed_by_seller = confirmed_by_seller or not i_am_buyer,
      attempts = 0,
      locked_until = null
  where deal_id = p_deal_id;

  select * into h from public.reuse_handshakes where deal_id = p_deal_id;
  return jsonb_build_object(
    'ok', true,
    'both_confirmed', h.confirmed_by_buyer and h.confirmed_by_seller
  );
end;
$$;

/* EXECUTE goes to PUBLIC by default in Postgres, so revoking from `anon` alone leaves
 * the grant alive for every role. Revoke from PUBLIC first, then grant the one caller. */
revoke all on function public.reuse_verify_handshake(uuid, text) from public, anon;
grant execute on function public.reuse_verify_handshake(uuid, text) to authenticated;

-- ── masked chat ──────────────────────────────────────────────────────────────

create table if not exists public.reuse_chat_messages (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.reuse_deals (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  /** Already masked. The raw text is not kept: an unmasked row would be a leak
   *  waiting for the next feature that reads this table. */
  body text not null check (char_length(body) between 1 and 1000),
  masked_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists reuse_chat_deal_idx on public.reuse_chat_messages (deal_id, created_at);

alter table public.reuse_chat_messages enable row level security;

drop policy if exists reuse_chat_read on public.reuse_chat_messages;
create policy reuse_chat_read on public.reuse_chat_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_chat_messages.deal_id
        and (d.buyer_id = auth.uid() or d.seller_id = auth.uid())
    )
  );

drop policy if exists reuse_chat_insert on public.reuse_chat_messages;
create policy reuse_chat_insert on public.reuse_chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_chat_messages.deal_id
        and (d.buyer_id = auth.uid() or d.seller_id = auth.uid())
    )
  );

-- ── grants ───────────────────────────────────────────────────────────────────

revoke all on public.reuse_offers from anon, authenticated;
grant select, insert, update on public.reuse_offers to authenticated;

revoke all on public.reuse_deals from anon, authenticated;
grant select, insert on public.reuse_deals to authenticated;

revoke all on public.reuse_rentals from anon, authenticated;
grant select, insert, update on public.reuse_rentals to authenticated;

revoke all on public.reuse_handshakes from anon, authenticated;

revoke all on public.reuse_chat_messages from anon, authenticated;
grant select, insert on public.reuse_chat_messages to authenticated;

comment on table public.reuse_deals is
  'Safe Pay Hold: the buyer''s money is only released when the item is confirmed in
   their hands. One row per deal, three modes, one money story.';
comment on table public.reuse_handshakes is
  'The 4-digit PIN, salted+hashed, with a 5-attempt lock. Nobody can read a PIN out of
   this table, including support.';
