-- 242 — Saved searches and listing reports: the two things that bring a customer back.
--
-- A classifieds or property grid that forgets you is a grid you stop opening. The two
-- features here are the cheapest ones that fix that, and both are honest about what they
-- can promise:
--
--   * `saved_searches` — one table for ReUse and Property, because the *shape* of the
--     promise is identical ("is locality me itne tak, naya aaye to batao") and two tables
--     would mean two matching functions, two RLS policy sets and two bugs. `vertical`
--     names which app's filters live in `filters`, and the trigger that reads them is per
--     vertical because the columns are.
--   * `property_reports` — "kiraye pe chala gaya", "photo galat hai", "phone nahi lagta".
--     A portal rots without it: the customer's only other option is to stop trusting the
--     whole screen.
--
-- ## What the alerts deliberately do not do
--
-- **No notification storm.** A broker posting twelve flats in a minute must not send
-- twelve alerts; each saved search has a 30-minute cooldown (`last_notified_at`), so the
-- burst becomes one alert that says a new match exists. The in-app count is computed from
-- the listings themselves, so nothing is lost by the cooldown.
--
-- **No email, no WhatsApp.** There is no channel column pretending otherwise: the row goes
-- to `notifications`, which the app already reads and the push dispatcher already scans.
-- When a second channel exists, it gets a column and a reason, not a checkbox now.
--
-- **No match, no alert.** The matcher is the same three or four fields the screen filters
-- on (intent/category, locality/category text, budget, bedrooms). A saved search that fires
-- on things the customer filtered out is worse than no alert: it teaches them to ignore us.

-- ── saved searches ───────────────────────────────────────────────────────────

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  /** Which app's filter vocabulary lives in `filters`. */
  vertical text not null,
  /** What the customer called it, shown back as the chip label. */
  label text not null,
  /**
   * Property: { intent?, query?, maxRentPaise?, minBhk? }
   * ReUse:    { deal?, category?, query?, maxPricePaise? }
   * Keys match the TypeScript `SavedSearchFilters` exactly — see
   * `apps/mobile/src/features/verticals/savedSearch.ts`, which is what the app writes.
   */
  filters jsonb not null,
  last_notified_at timestamptz,
  created_at timestamptz not null default now(),

  constraint saved_search_vertical check (vertical in ('reuse', 'property')),
  constraint saved_search_label_len check (char_length(btrim(label)) between 2 and 60),
  constraint saved_search_filters_is_object check (jsonb_typeof(filters) = 'object'),
  /* A filter blob is a few keys, not a document. 2 KB is generous and stops a client
   * from using this table as storage. */
  constraint saved_search_filters_size check (pg_column_size(filters) <= 2048)
);

comment on table public.saved_searches is
  'One saved filter set per row, for ReUse or Property. Alerts go to public.notifications after a 30-minute cooldown.';

/* Saving the same filter twice is an accident, not two searches. */
create unique index if not exists saved_searches_one_per_shape
  on public.saved_searches (user_id, vertical, md5(filters::text));

create index if not exists saved_searches_vertical_idx
  on public.saved_searches (vertical, created_at desc);

alter table public.saved_searches enable row level security;

drop policy if exists saved_searches_read_own on public.saved_searches;
create policy saved_searches_read_own on public.saved_searches
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists saved_searches_insert_own on public.saved_searches;
create policy saved_searches_insert_own on public.saved_searches
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists saved_searches_delete_own on public.saved_searches;
create policy saved_searches_delete_own on public.saved_searches
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.saved_searches from anon, authenticated;
grant select, insert, delete on public.saved_searches to authenticated;

-- ── property reports ─────────────────────────────────────────────────────────

create table if not exists public.property_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.property_listings (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  note text,
  status text not null default 'open',
  created_at timestamptz not null default now(),

  /* The three complaints portals actually receive, plus an honest catch-all. */
  constraint property_report_reason check (
    reason in ('rented', 'wrong_photo', 'no_answer', 'wrong_price', 'other')
  ),
  constraint property_report_status check (status in ('open', 'reviewing', 'closed')),
  constraint property_report_note_len check (note is null or char_length(note) <= 300)
);

comment on table public.property_reports is
  'A customer telling us a listing is stale or wrong. Write-only for customers; an admin closes it with the service role.';

/* The same complaint from the same person is one complaint. */
create unique index if not exists property_reports_one_per_reason
  on public.property_reports (listing_id, reporter_id, reason);

create index if not exists property_reports_open_idx
  on public.property_reports (status, created_at desc)
  where status = 'open';

alter table public.property_reports enable row level security;

drop policy if exists property_reports_insert_own on public.property_reports;
create policy property_reports_insert_own on public.property_reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

/* A reporter may see their own complaints; nobody else's. */
drop policy if exists property_reports_read_own on public.property_reports;
create policy property_reports_read_own on public.property_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()));

revoke all on public.property_reports from anon, authenticated;
grant select, insert on public.property_reports to authenticated;

-- ── the notification kind ────────────────────────────────────────────────────

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('order', 'promo', 'system', 'zaffy', 'wallet',
                  'reuse_chat', 'reuse_offer', 'reuse_deal', 'saved_search'));

-- ── matching: property ───────────────────────────────────────────────────────

/**
 * Does this property fit the saved filter blob?
 *
 * Mirrors `filterProperties` in `propertyModel.ts` — same four keys, same rules: a budget
 * only applies to a monthly price (so a sale is never hidden by "under ₹10,000"), and a
 * bedroom floor drops plots and shops rather than treating them as zero.
 */
create or replace function public.property_saved_search_matches(
  p_filters jsonb,
  p_intent text,
  p_locality text,
  p_title text,
  p_price_paise bigint,
  p_bhk smallint
)
returns boolean
language sql
immutable
as $$
  select
    -- intent
    (coalesce(p_filters->>'intent', 'all') in ('all', p_intent))
    -- free text over locality + title + address hint (blank means "anywhere")
    and (
      coalesce(btrim(p_filters->>'query'), '') = ''
      or (coalesce(p_locality, '') || ' ' || coalesce(p_title, ''))
           ilike '%' || btrim(p_filters->>'query') || '%'
    )
    -- monthly budget: only meaningful on a rent/commercial price
    and (
      (p_filters->>'maxRentPaise') is null
      or p_intent = 'sale'
      or p_price_paise <= (p_filters->>'maxRentPaise')::bigint
    )
    -- bedrooms
    and (
      (p_filters->>'minBhk') is null
      or (p_bhk is not null and p_bhk >= (p_filters->>'minBhk')::smallint)
    );
$$;

revoke all on function public.property_saved_search_matches(jsonb, text, text, text, bigint, smallint)
  from public, anon, authenticated;

create or replace function public.property_notify_saved_searches()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_search record;
begin
  for v_search in
    select ss.id, ss.user_id
    from public.saved_searches ss
    where ss.vertical = 'property'
      and ss.user_id <> new.owner_id
      and (ss.last_notified_at is null or ss.last_notified_at < now() - interval '30 minutes')
      and public.property_saved_search_matches(
        ss.filters, new.intent, new.locality, new.title, new.price_paise, new.bhk
      )
  loop
    insert into public.notifications (user_id, kind, title, body, data)
    values (
      v_search.user_id,
      'saved_search',
      left(new.title, 80),
      new.locality || ' · ' || (new.price_paise / 100)::text,
      jsonb_build_object(
        'screen', 'Property',
        'listing_id', new.id,
        'saved_search_id', v_search.id
      )
    );
    update public.saved_searches set last_notified_at = now() where id = v_search.id;
  end loop;
  return new;
exception
  when others then
    raise warning 'property_notify_saved_searches failed for listing %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.property_notify_saved_searches() from public, anon, authenticated;

drop trigger if exists property_notify_saved_searches_on_insert on public.property_listings;
create trigger property_notify_saved_searches_on_insert
  after insert on public.property_listings
  for each row execute function public.property_notify_saved_searches();

-- ── matching: reuse ──────────────────────────────────────────────────────────

/**
 * ReUse's saved filter blob: `{ deal?, category?, query?, maxPricePaise? }`.
 *
 * `deal` is 'sell' | 'rent' | 'both' on the listing and 'sell' | 'rent' on the search, so
 * a "sell" search also matches a listing that offers both — the seller will hear either
 * offer, which is exactly what the customer asked for.
 */
create or replace function public.reuse_saved_search_matches(
  p_filters jsonb,
  p_deal text,
  p_category text,
  p_title text,
  p_area text,
  p_price_paise integer,
  p_rent_per_day_paise integer
)
returns boolean
language sql
immutable
as $$
  select
    (
      (p_filters->>'deal') is null
      or p_deal = (p_filters->>'deal')
      or p_deal = 'both'
    )
    and ((p_filters->>'category') is null or p_category = (p_filters->>'category'))
    and (
      coalesce(btrim(p_filters->>'query'), '') = ''
      or (coalesce(p_title, '') || ' ' || coalesce(p_area, ''))
           ilike '%' || btrim(p_filters->>'query') || '%'
    )
    and (
      (p_filters->>'maxPricePaise') is null
      or (p_price_paise is not null and p_price_paise <= (p_filters->>'maxPricePaise')::integer)
    );
$$;

revoke all on function public.reuse_saved_search_matches(jsonb, text, text, text, text, integer, integer)
  from public, anon, authenticated;

create or replace function public.reuse_notify_saved_searches()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_search record;
begin
  for v_search in
    select ss.id, ss.user_id
    from public.saved_searches ss
    where ss.vertical = 'reuse'
      and ss.user_id <> new.seller_id
      and (ss.last_notified_at is null or ss.last_notified_at < now() - interval '30 minutes')
      and public.reuse_saved_search_matches(
        ss.filters, new.deal, new.category_slug, new.title, new.area,
        new.price_paise, new.rent_per_day_paise
      )
  loop
    insert into public.notifications (user_id, kind, title, body, data)
    values (
      v_search.user_id,
      'saved_search',
      left(new.title, 80),
      coalesce(new.area, ''),
      jsonb_build_object(
        'screen', 'ReUse',
        'listing_id', new.id,
        'saved_search_id', v_search.id
      )
    );
    update public.saved_searches set last_notified_at = now() where id = v_search.id;
  end loop;
  return new;
exception
  when others then
    raise warning 'reuse_notify_saved_searches failed for listing %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.reuse_notify_saved_searches() from public, anon, authenticated;

drop trigger if exists reuse_notify_saved_searches_on_insert on public.reuse_listings;
create trigger reuse_notify_saved_searches_on_insert
  after insert on public.reuse_listings
  for each row execute function public.reuse_notify_saved_searches();
