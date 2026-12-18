-- 197 — the ReUse policies stop re-evaluating auth.uid() per row, and app_events gets
-- the index its policy asks for.
--
-- ## What was wrong
--
-- `scripts/check-rls-initplan.mjs` replays every migration into a disposable Postgres and
-- asks the planner how each policy is executed. Four ReUse policies came back with a bare
-- `auth.uid()` inside them:
--
--     ✗ reuse_threads.reuse_threads_read            auth.uid() (2)
--     ✗ reuse_threads.reuse_threads_insert          auth.uid() (2)
--     ✗ reuse_chat_messages.reuse_chat_thread_read  auth.uid() (2)
--     ✗ reuse_chat_messages.reuse_chat_thread_insert auth.uid() (3)
--
-- A bare `auth.uid()` in a policy is a *correlated* subquery: Postgres calls the function
-- once per row it is testing. `(select auth.uid())` is an InitPlan — it is evaluated once
-- for the whole statement and the result is reused. Same answer, same security, one call
-- instead of N. The chat read policy is the one that matters: it runs on every message in
-- a thread, so a 200-message thread made 200 extra `auth.uid()` calls per page.
--
-- This is not a rewrite of the rules. Every predicate below is character-for-character the
-- one in 194, with `(select auth.uid())` in place of `auth.uid()`. The policy names are
-- unchanged, so nothing else in the tree has to know this migration exists.
--
-- ## The index
--
-- `scripts/check-rls-indexes.mjs` reported one policy column without an index:
--
--     ✗ public.app_events.user_id
--
-- 185 created `app_events_created_at_idx` and `app_events_code_idx`, and the policy
-- filters on `user_id` — so every read of an events feed planned a scan. An index whose
-- *leading* column is the tenant column is what the checker asks for; `created_at desc`
-- rides along so the feed's own order comes from the index.
--
-- Both changes are additive: no column is dropped, no row is touched, and re-running this
-- file is a no-op beyond recreating four policies.

begin;

-- ── 1. the four policies, with the uid hoisted into an InitPlan ─────────────

drop policy if exists reuse_threads_read on public.reuse_threads;
create policy reuse_threads_read on public.reuse_threads
  for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()));

drop policy if exists reuse_threads_insert on public.reuse_threads;
create policy reuse_threads_insert on public.reuse_threads
  for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and seller_id <> (select auth.uid())
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_threads.listing_id
        and l.seller_id = reuse_threads.seller_id
    )
  );

drop policy if exists reuse_chat_thread_read on public.reuse_chat_messages;
create policy reuse_chat_thread_read on public.reuse_chat_messages
  for select to authenticated
  using (
    thread_id is not null
    and exists (
      select 1 from public.reuse_threads th
      where th.id = reuse_chat_messages.thread_id
        and (th.buyer_id = (select auth.uid()) or th.seller_id = (select auth.uid()))
    )
  );

drop policy if exists reuse_chat_thread_insert on public.reuse_chat_messages;
create policy reuse_chat_thread_insert on public.reuse_chat_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and thread_id is not null
    and exists (
      select 1 from public.reuse_threads th
      where th.id = reuse_chat_messages.thread_id
        and (th.buyer_id = (select auth.uid()) or th.seller_id = (select auth.uid()))
    )
  );

-- ── 2. the index the app_events policy reads through ───────────────────────

create index if not exists app_events_user_idx
  on public.app_events (user_id, created_at desc);

comment on index public.app_events_user_idx is
  'Leads the column the app_events RLS policy filters on; created_at desc serves the feed order.';

commit;
