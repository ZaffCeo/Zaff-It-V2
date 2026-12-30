-- ============================================================================
-- 255 — Play Store UGC Safety: user-to-user blocks and cross-surface abuse reports.
--
-- Play Store User-Generated Content (UGC) policy requires:
--   1. In-app reporting across all public user listings, reviews, and peer chats.
--   2. In-app ability to block abusive users and immediately hide their content.
--   3. Published zero-tolerance guidelines before users post content.
--
-- Note on anonymity / E2E: `ugc_user_blocks` stores only `(blocker_id, blocked_user_id)`
-- strictly scoped via RLS (`auth.uid()`) so a customer controls their own feed without
-- exposing moderation state to other accounts. `ugc_content_reports` allows
-- authenticated users to submit moderation flags and view their own submissions.
-- ============================================================================

create table if not exists public.ugc_user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_user_id),
  constraint ugc_no_self_block check (blocker_id <> blocked_user_id)
);

comment on table public.ugc_user_blocks is
  'User-initiated peer blocks for ReUse chats/listings, Property listings, Service posts, and Reviews. Scoped strictly to blocker_id = auth.uid().';

create index if not exists ugc_user_blocks_blocker_idx
  on public.ugc_user_blocks (blocker_id, created_at desc);

alter table public.ugc_user_blocks enable row level security;

drop policy if exists ugc_user_blocks_select_own on public.ugc_user_blocks;
create policy ugc_user_blocks_select_own on public.ugc_user_blocks
  for select to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists ugc_user_blocks_insert_own on public.ugc_user_blocks;
create policy ugc_user_blocks_insert_own on public.ugc_user_blocks
  for insert to authenticated
  with check (blocker_id = (select auth.uid()));

drop policy if exists ugc_user_blocks_delete_own on public.ugc_user_blocks;
create policy ugc_user_blocks_delete_own on public.ugc_user_blocks
  for delete to authenticated
  using (blocker_id = (select auth.uid()));

revoke all on public.ugc_user_blocks from anon, authenticated;
grant select, insert, delete on public.ugc_user_blocks to authenticated;

create table if not exists public.ugc_content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_user_id uuid references auth.users (id) on delete set null,
  surface text not null,
  target_ref_id text not null,
  reason text not null,
  note text,
  status text not null default 'open',
  created_at timestamptz not null default now(),

  constraint ugc_report_surface check (
    surface in (
      'reuse_chat',
      'reuse_seller',
      'reuse_listing',
      'property_listing',
      'service_provider',
      'product_review'
    )
  ),
  constraint ugc_report_reason check (
    reason in ('scam', 'abuse', 'prohibited', 'wrong_info', 'other')
  ),
  constraint ugc_report_status check (status in ('open', 'closed')),
  constraint ugc_report_note_len check (note is null or char_length(note) <= 300)
);

comment on table public.ugc_content_reports is
  'Play Store UGC abuse & safety flags submitted across peer chats, classified listings, service offers, and reviews.';

create index if not exists ugc_content_reports_reporter_idx
  on public.ugc_content_reports (reporter_id, created_at desc);

create index if not exists ugc_content_reports_open_idx
  on public.ugc_content_reports (status, created_at desc)
  where status = 'open';

alter table public.ugc_content_reports enable row level security;

drop policy if exists ugc_content_reports_select_own on public.ugc_content_reports;
create policy ugc_content_reports_select_own on public.ugc_content_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()));

drop policy if exists ugc_content_reports_insert_own on public.ugc_content_reports;
create policy ugc_content_reports_insert_own on public.ugc_content_reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));

revoke all on public.ugc_content_reports from anon, authenticated;
grant select, insert on public.ugc_content_reports to authenticated;
