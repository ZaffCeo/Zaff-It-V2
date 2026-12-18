-- 194 — ReUse chat before a deal: threads, so "is this still there?" has somewhere to go.
--
-- 179 built chat *inside* a deal (`reuse_chat_messages.deal_id` was NOT NULL). The logic
-- was tidy and the feature was unreachable: a deal only exists after an offer is accepted
-- and money is agreed, so the commonest marketplace question — "bhai, cycle abhi hai?" —
-- had nowhere to be asked. The founder asked where chat, saved and notifications live;
-- this is the missing rung.
--
-- A thread is exactly one buyer asking about exactly one listing:
--
--   reuse_threads  (listing_id, buyer_id, seller_id) — unique per (listing, buyer), so a
--                  second tap on "Chat with seller" reopens the same conversation
--                  instead of starting a parallel one.
--
--   reuse_chat_messages  gains a nullable `thread_id`; `deal_id` becomes nullable. A row
--                  is anchored to a thread or to a deal, never both, never neither.
--
-- Who may do what:
--
--   * a thread is visible only to its two parties — not to other buyers of the same
--     listing, which is why the thread exists at all rather than messages hanging off a
--     listing id;
--   * only the buyer can *create* a thread, and `seller_id` must be the listing's own
--     seller, checked in the policy so a modified client cannot invent the other party;
--   * either party may write into it (the seller answers as themselves);
--   * masking stays where it was — the client masks before insert and stores the masked
--     body (`core/reuse/maskedChat.ts`). Text is never raw in this table.
--
-- `last_message_at` is maintained by a trigger rather than by the client: a thread sorted
-- by a client-written timestamp is a thread that can be pushed to the top of somebody's
-- inbox by editing a request.

create table if not exists public.reuse_threads (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.reuse_listings (id) on delete cascade,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  seller_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),

  constraint reuse_thread_parties check (buyer_id <> seller_id),
  constraint reuse_thread_once unique (listing_id, buyer_id)
);

create index if not exists reuse_threads_buyer_idx
  on public.reuse_threads (buyer_id, last_message_at desc);
create index if not exists reuse_threads_seller_idx
  on public.reuse_threads (seller_id, last_message_at desc);

alter table public.reuse_threads enable row level security;

drop policy if exists reuse_threads_read on public.reuse_threads;
create policy reuse_threads_read on public.reuse_threads
  for select to authenticated
  using (buyer_id = auth.uid() or seller_id = auth.uid());

drop policy if exists reuse_threads_insert on public.reuse_threads;
create policy reuse_threads_insert on public.reuse_threads
  for insert to authenticated
  with check (
    buyer_id = auth.uid()
    and seller_id <> auth.uid()
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_threads.listing_id
        and l.seller_id = reuse_threads.seller_id
    )
  );

-- ── messages gain a thread ───────────────────────────────────────────────────

alter table public.reuse_chat_messages
  add column if not exists thread_id uuid references public.reuse_threads (id) on delete cascade;

alter table public.reuse_chat_messages
  alter column deal_id drop not null;

alter table public.reuse_chat_messages
  drop constraint if exists reuse_chat_anchor;
alter table public.reuse_chat_messages
  add constraint reuse_chat_anchor check (deal_id is not null or thread_id is not null);

create index if not exists reuse_chat_thread_idx
  on public.reuse_chat_messages (thread_id, created_at);

drop policy if exists reuse_chat_thread_read on public.reuse_chat_messages;
create policy reuse_chat_thread_read on public.reuse_chat_messages
  for select to authenticated
  using (
    thread_id is not null
    and exists (
      select 1 from public.reuse_threads th
      where th.id = reuse_chat_messages.thread_id
        and (th.buyer_id = auth.uid() or th.seller_id = auth.uid())
    )
  );

drop policy if exists reuse_chat_thread_insert on public.reuse_chat_messages;
create policy reuse_chat_thread_insert on public.reuse_chat_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and thread_id is not null
    and exists (
      select 1 from public.reuse_threads th
      where th.id = reuse_chat_messages.thread_id
        and (th.buyer_id = auth.uid() or th.seller_id = auth.uid())
    )
  );

-- ── the thread's clock, kept by the database ─────────────────────────────────

create or replace function public.reuse_touch_thread()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.thread_id is not null then
    update public.reuse_threads
    set last_message_at = now()
    where id = new.thread_id;
  end if;
  return new;
end;
$$;

revoke all on function public.reuse_touch_thread() from public, anon, authenticated;

drop trigger if exists reuse_touch_thread_on_message on public.reuse_chat_messages;
create trigger reuse_touch_thread_on_message
  after insert on public.reuse_chat_messages
  for each row execute function public.reuse_touch_thread();

-- ── grants ───────────────────────────────────────────────────────────────────

revoke all on public.reuse_threads from anon, authenticated;
grant select, insert on public.reuse_threads to authenticated;

comment on table public.reuse_threads is
  'One buyer asking about one listing: the conversation that has to exist before either
   side will commit to an offer. Unique per (listing, buyer); visible only to the two
   parties.';
