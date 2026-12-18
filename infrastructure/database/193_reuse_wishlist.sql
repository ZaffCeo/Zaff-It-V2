-- 193 — ReUse wishlist: the heart is a signal, not a bookmark.
--
-- The founder's framing: "Saved means Wishlist — jo item heart karega wo user ke
-- wishlist me rahega, jisse hame user ka interest pata chalega."
--
-- Two jobs, and the second one is why this is a table and not device storage:
--
--   1. the customer's own list, reachable from the hub's Wishlist tab;
--   2. a durable signal of *intent* — a heart on a ₹6,500 almirah in Makrana says more
--      about what this town wants than a page view, and unlike a view it is deliberate.
--
-- Why not AsyncStorage: the wishlist has to survive a reinstall and a new phone, and a
-- server-side list is the only version that can answer "how many people saved this
-- listing" for the seller later, which is the number a seller actually acts on.
--
-- Why the primary key is (user_id, listing_id): saving twice is not an event. A double
-- tap, a retried request and a returning customer must all land on the same row, so the
-- insert is written `on conflict do nothing` by the client and there is nothing to
-- deduplicate afterwards.
--
-- Deleting a listing removes its saves (cascade): a wishlist entry for a thing that no
-- longer exists is a dead tap target.

create table if not exists public.reuse_saved_listings (
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.reuse_listings (id) on delete cascade,
  /** When it was saved. The wishlist reads newest-first, and a price-drop pass will
   *  want to know which saves predate the drop. */
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

/* The primary key already indexes (user_id, listing_id), which answers "my list" and
 * "did I save this". This second index answers the question the seller asks. */
create index if not exists reuse_saved_listing_idx
  on public.reuse_saved_listings (listing_id);

alter table public.reuse_saved_listings enable row level security;

/* One policy shape for all three verbs: a save belongs to exactly one person and is
 * invisible to everybody else, including the seller of the listing. The seller learns
 * how many people saved it from a counter, never from the row. */
drop policy if exists reuse_saved_own on public.reuse_saved_listings;
create policy reuse_saved_own on public.reuse_saved_listings
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ── grants ───────────────────────────────────────────────────────────────────
-- Same shape as 179: revoke from PUBLIC/anonymous first, then grant the one caller.

revoke all on public.reuse_saved_listings from anon;
revoke all on public.reuse_saved_listings from public;
grant select, insert, delete on public.reuse_saved_listings to authenticated;

/* Supabase hands `authenticated` every verb on a new table by default. A save is created
 * and removed; it is never edited, truncated or referenced, so those privileges come off
 * — the app should not be able to do something the feature has no verb for. */
revoke update, truncate, references, trigger on public.reuse_saved_listings from authenticated;
revoke update, truncate, references, trigger on public.reuse_saved_listings from anon;
