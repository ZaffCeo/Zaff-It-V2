-- ============================================================================
-- 252 — ReUse: a customer can flag a listing, and an admin can act on it.
--
-- WHAT WAS MISSING
-- ----------------
-- Property grew `property_reports` in 242, but ReUse had no way for a customer
-- to say "this is already sold", "the photo is wrong" or "this looks like a scam".
-- 178's own design note says meeting strangers needs a report path before the
-- meeting. Without one, the customer's only option is to stop trusting the shelf.
--
-- SHAPE
-- -----
--   * `reuse_reports` — one row per (listing, reporter, reason). Reasons are a
--     fixed list, not a free-text ticket: a report is a signal, not a support case.
--   * Customers can insert their own report and read their own reports only.
--     They can never report their own listing (the seller has nothing to flag).
--   * Admins review through two SECURITY DEFINER RPCs that check `is_admin()`
--     inside the body: `admin_list_reuse_reports(status)` and
--     `admin_resolve_reuse_report(report_id, decision)`.
--
-- WHAT A DECISION DOES
-- --------------------
--   * `keep`   — close the report; the listing stays live.
--   * `remove` — close the report and close the listing (`status = 'closed'`),
--     which hides it from every browse query because 178's read policy only
--     shows `active` rows to the public.
--
-- No notification is sent to the reporter: the property report flow has none
-- either, and one more notification kind for "we closed your report" would be a
-- promise the admin queue cannot keep at any speed.
-- ============================================================================

create table if not exists public.reuse_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.reuse_listings (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  note text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,

  constraint reuse_report_reason check (
    reason in ('sold', 'wrong_photo', 'no_answer', 'scam', 'other')
  ),
  constraint reuse_report_status check (status in ('open', 'closed')),
  constraint reuse_report_note_len check (note is null or char_length(note) <= 300)
);

comment on table public.reuse_reports is
  'A customer flagging a ReUse listing as sold, wrong, unreachable or a scam. Write-only for customers; an admin resolves it through admin_resolve_reuse_report.';

/* The same complaint from the same person is one complaint. */
create unique index if not exists reuse_reports_one_per_reason
  on public.reuse_reports (listing_id, reporter_id, reason);

create index if not exists reuse_reports_open_idx
  on public.reuse_reports (status, created_at desc)
  where status = 'open';

alter table public.reuse_reports enable row level security;

-- Only the reporter can file, and only against somebody else's listing.
drop policy if exists reuse_reports_insert_own on public.reuse_reports;
create policy reuse_reports_insert_own on public.reuse_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_reports.listing_id
        and l.seller_id <> (select auth.uid())
    )
  );

-- A reporter may see their own reports; nobody else's.
drop policy if exists reuse_reports_read_own on public.reuse_reports;
create policy reuse_reports_read_own on public.reuse_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()));

revoke all on public.reuse_reports from anon, authenticated;
grant select, insert on public.reuse_reports to authenticated;

-- ── the admin queue ──────────────────────────────────────────────────────────

create or replace function public.admin_list_reuse_reports(p_status text default 'open')
returns table (
  id uuid,
  listing_id uuid,
  listing_title text,
  listing_status text,
  reason text,
  note text,
  status text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_status not in ('open', 'closed', 'all') then
    raise exception 'unknown status %', p_status using errcode = '22023';
  end if;

  return query
    select r.id,
           r.listing_id,
           l.title as listing_title,
           l.status as listing_status,
           r.reason,
           r.note,
           r.status,
           r.created_at
      from public.reuse_reports r
      join public.reuse_listings l on l.id = r.listing_id
     where p_status = 'all' or r.status = p_status
     order by r.created_at desc
     limit 100;
end;
$$;

comment on function public.admin_list_reuse_reports(text) is
  'Admin-only queue of ReUse listing reports, newest first, capped at 100. p_status: open | closed | all.';

revoke all on function public.admin_list_reuse_reports(text) from public, anon, authenticated;
grant execute on function public.admin_list_reuse_reports(text) to authenticated, service_role;

create or replace function public.admin_resolve_reuse_report(
  p_report_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.reuse_reports;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_decision not in ('keep', 'remove') then
    return jsonb_build_object('ok', false, 'reason', 'bad_decision');
  end if;

  select * into r from public.reuse_reports where id = p_report_id for update;
  if r.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if r.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'not_open');
  end if;

  update public.reuse_reports
  set status = 'closed', resolved_at = now()
  where id = p_report_id;

  if p_decision = 'remove' then
    update public.reuse_listings
    set status = 'closed', updated_at = now()
    where id = r.listing_id and status <> 'closed';
  end if;

  return jsonb_build_object('ok', true, 'removed', p_decision = 'remove');
end;
$$;

comment on function public.admin_resolve_reuse_report(uuid, text) is
  'Admin-only: closes a ReUse report. decision keep leaves the listing live; remove also closes the listing.';

revoke all on function public.admin_resolve_reuse_report(uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_resolve_reuse_report(uuid, text)
  to authenticated, service_role;
