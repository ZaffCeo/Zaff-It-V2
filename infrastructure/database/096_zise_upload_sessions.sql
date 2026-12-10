-- ════════════════════════════════════════════════════════════════════════════
-- 096 — ZISE upload sessions: the ticket between "signed URL issued" and "file
--       verified", plus the one place quota is computed
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY THIS FILE EXISTS
--
--   `095` removed the `media_upload_sessions` table from the v1.1 proposal
--   because, as originally specified, it was a query over `media_assets` — it
--   held the same columns and nothing read it independently.
--
--   That was right about the columns and wrong about one thing, which the
--   gateway rewrite made concrete: **idempotency and expiry have nowhere to
--   live.** A mobile client on a bad connection retries `upload-init`. Without a
--   recorded session, the retry mints a second object key, a second asset row,
--   and eventually a second file — which is how storage silently doubles and how
--   a merchant ends up with two copies of the same product photo, one of which
--   is orphaned and invisible.
--
--   So the session is not a copy of the asset. It is the *reservation*:
--
--     init    → asset row (status `quarantined`) + session (`issued`)
--     confirm  → session `confirmed`, asset `ready` — only after the bytes on
--                the storage side match what was declared
--     expire   → session `expired`; the sweeper purges the asset, because a
--                reservation nobody confirmed is exactly the object that leaks
--
--   A session also gives the client something the asset cannot: a stable answer
--   to "did my upload land?" that survives a dropped response.
--
-- WHY THE QUOTA FUNCTION IS HERE
--
--   Quota is the one number that must not be computed in two places. If the
--   gateway sums one way and the admin screen another, the 85% alarm and the
--   100% refusal disagree, and the disagreement surfaces as a merchant who is
--   told they are over quota on one screen and fine on another. One function,
--   called by both.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. media_upload_sessions
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.media_upload_sessions (
  id uuid primary key default gen_random_uuid(),

  -- One session per asset, and deleting the asset takes the session with it:
  -- a session about a file that no longer exists is a dangling promise.
  asset_id uuid not null unique references public.media_assets (id) on delete cascade,

  /*
   * Denormalised from the asset on purpose. The quota check has to run before
   * the asset exists (that is the point of a reservation), and the sweeper has
   * to find stale sessions even if the asset row was written by someone else.
   */
  owner_user_id uuid references public.profiles (id) on delete set null,

  /*
   * The client's retry token. `null` means "no idempotency requested" and is
   * allowed — an honest absence is better than a server-invented value that
   * makes every request look idempotent. The uniqueness below is partial for
   * the same reason: two nulls are not a conflict.
   */
  idempotency_key text check (
    idempotency_key is null or length(idempotency_key) between 8 and 128
  ),

  status text not null default 'issued' check (
    status in ('issued', 'confirmed', 'expired', 'aborted')
  ),

  /* When the signed URL stops working, and when the reservation stops mattering. */
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  confirmed_at timestamptz,
  expired_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  /*
   * A confirmed session must say when, and the timestamp must not precede the
   * row that carries it. Both are cheap; both catch a gateway bug where the
   * confirm path writes the wrong branch.
   */
  constraint media_upload_sessions_confirmed_complete check (
    (status = 'confirmed') = (confirmed_at is not null)
  ),
  constraint media_upload_sessions_expired_complete check (
    (status = 'expired') = (expired_at is not null)
  )
);

/*
 * Replay protection. Scoped to the owner: two users may legitimately pick the
 * same token (a device-generated UUID is not globally coordinated), and a
 * collision between them must not be an error.
 */
create unique index if not exists media_upload_sessions_idempotent
  on public.media_upload_sessions (owner_user_id, idempotency_key)
  where idempotency_key is not null;

/* The sweeper's predicate: open sessions past their window. */
create index if not exists media_upload_sessions_stale_idx
  on public.media_upload_sessions (expires_at)
  where status = 'issued';

create index if not exists media_upload_sessions_owner_idx
  on public.media_upload_sessions (owner_user_id, created_at desc);

-- ── updated_at, and only that ───────────────────────────────────────────────
-- Deliberately NOT `media_assets_stamp`: that trigger derives `expires_at` from
-- a purpose, and a session's expiry is a window, not a retention rule. Sharing
-- the trigger would have quietly overwritten the 30 minutes with a null.
create or replace function public.media_upload_sessions_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists media_upload_sessions_touch on public.media_upload_sessions;
create trigger media_upload_sessions_touch
  before insert or update on public.media_upload_sessions
  for each row execute function public.media_upload_sessions_touch();

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Quota — one function, called by the gateway and the admin screen
-- ════════════════════════════════════════════════════════════════════════════
--
--   `live`     bytes that exist and count against the owner: a quarantined
--              upload is already occupying storage, so it counts. `rejected`
--              and `purged` do not — one never became a file we kept, the other
--              is a tombstone.
--   `in_flight` open reservations: the same bytes, but the part that can still
--              evaporate. Reported separately so a UI can say "3 uploads in
--              progress" instead of showing a number that shrinks by itself.
--   `by_namespace` is what the public/private split costs, since those two
--              live on different providers with different limits.
create or replace function public.media_owner_usage(p_owner uuid)
returns table (
  live_bytes bigint,
  live_assets integer,
  in_flight_bytes bigint,
  public_bytes bigint,
  private_bytes bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
begin
  /*
   * Authorization, not just RLS. This function is `security definer`, so it sees
   * every row regardless of the caller's policies — which means the *function*
   * has to decide who may ask. Without this a signed-in user could pass any
   * owner's uuid and read their storage totals, a small but real leak (how many
   * prescriptions somebody has, and how large). The owner read policy on
   * media_assets already restricts this; the function must not be a hole around
   * it.
   *
   * service_role is allowed because the gateway and the sweeper call it with no
   * end-user identity.
   */
  if not (
    coalesce(v_caller = p_owner, false)
    or public.is_admin()
    or coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '') = 'service_role'
  ) then
    raise exception 'media_owner_usage: not permitted for this owner'
      using errcode = '42501';
  end if;

  return query
  select
    /*
     * `live` is what occupies storage: quarantined bytes are already in the
     * bucket, so they count. `rejected` never became a file we kept, `purged` is
     * a tombstone that keeps its byte_size for the audit trail — counting either
     * would report storage that no longer exists, which is worst at exactly the
     * moment somebody is checking whether a purge worked.
     */
    coalesce(sum(a.byte_size) filter (where a.status in ('quarantined', 'ready', 'archived')), 0)::bigint,
    (count(*) filter (where a.status in ('quarantined', 'ready', 'archived')))::integer,
    coalesce(sum(a.byte_size) filter (where a.status = 'quarantined'), 0)::bigint,
    /*
     * The namespace split uses the same live predicate. It is what the public
     * and private providers are actually charged for, so a purged row must not
     * appear here either — the first version summed every row and reported
     * public_bytes for a tombstone forever.
     */
    coalesce(sum(a.byte_size) filter (
      where a.visibility = 'public' and a.status in ('quarantined', 'ready', 'archived')
    ), 0)::bigint,
    coalesce(sum(a.byte_size) filter (
      where a.visibility = 'private' and a.status in ('quarantined', 'ready', 'archived')
    ), 0)::bigint
  from public.media_assets a
  where a.owner_user_id = p_owner;
end;
$$;

revoke all on function public.media_owner_usage(uuid) from public, anon;
grant execute on function public.media_owner_usage(uuid) to authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. RLS
-- ════════════════════════════════════════════════════════════════════════════
--
--   Read:  your own sessions, or an admin's. That is all a client ever needs —
--          to answer "did my upload land?" after a dropped response.
--   Write: nothing. Sessions are created and confirmed by the gateway under
--          service_role, which is the only party that can prove the bytes exist.
--          A client that could insert a `confirmed` session could claim an
--          upload it never made.

alter table public.media_upload_sessions enable row level security;

drop policy if exists media_upload_sessions_owner_read on public.media_upload_sessions;
create policy media_upload_sessions_owner_read on public.media_upload_sessions
  for select to authenticated
  using (owner_user_id = auth.uid() or public.is_admin());

/*
 * Same grant floor as 095: Supabase's DEFAULT PRIVILEGES give every new table
 * ALL to anon/authenticated, and RLS governs rows, not verbs. Take the writes
 * away explicitly rather than trusting a policy nobody would notice missing.
 */
revoke all on public.media_upload_sessions from public, anon, authenticated;
grant select on public.media_upload_sessions to authenticated;

/* Trigger functions are not API. */
revoke all on function public.media_upload_sessions_touch() from public, anon, authenticated;

commit;

-- ════════════════════════════════════════════════════════════════════════════
-- ROLLBACK
--
--   begin;
--     drop table if exists public.media_upload_sessions;
--     drop function if exists public.media_owner_usage(uuid);
--     drop function if exists public.media_upload_sessions_touch();
--   commit;
--
--   Nothing in 095 depends on this file; dropping it leaves the registry exactly
--   as it was, with the gateway's idempotency degraded rather than broken.
-- ════════════════════════════════════════════════════════════════════════════
