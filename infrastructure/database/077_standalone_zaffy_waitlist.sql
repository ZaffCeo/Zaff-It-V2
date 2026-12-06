-- ════════════════════════════════════════════════════════════════════════════
-- 077 — Standalone Zaffy waitlist (charter §7)
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHAT THE CHARTER ASKS FOR
--
--   A standalone Zaffy is a PLANNED product. Zaffy may invite interest when the
--   user signals they want the companion app, but:
--
--     * no launch date, no beta guarantee, no migration promise
--     * at most one invite per session
--     * a 30-day cooldown after a decline
--     * consent-first registration: store user_id, channel, status and the
--       consent timestamp — and UPDATE rather than duplicate on a second ask
--
-- WHY A TABLE AND NOT A FORM
--
--   Interest is a promise the product has to keep. Without a record, "we will
--   let you know" is a sentence with no memory behind it, and the same user gets
--   asked every session because nothing remembers they already said yes (or no).
--   The cooldown and the one-per-session rule are only enforceable if the
--   answers are stored with a timestamp.
--
-- WHY THE UNIQUENESS IS (user_id, channel) AND NOT user_id
--
--   A user may want the standalone app AND merchant tools. One row per channel is
--   the honest shape; a single row per user would silently drop the second ask.
--   The partial unique index only covers live rows, so a declined record can be
--   re-consented later without breaking the constraint.
--
-- RLS
--
--   Users read and write only their own row. No role may SELECT the table to
--   build a marketing list through PostgREST — that is a service-role job with
--   an explicit query, not something a leaked anon key can do.
--
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.zaffy_standalone_waitlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  /*
   * Where the interest came from. 'chat' is Zaffy's own invite; 'settings' is
   * the explicit toggle. Constrained so a client cannot invent a channel that
   * later analytics cannot interpret.
   */
  channel text not null check (channel in ('chat', 'settings', 'profile', 'onboarding')),
  /*
   * 'invited'   — Zaffy asked, user has not answered (exists so the 30-day
   *               cooldown can start from the ASK, not from the decline).
   * 'declined'  — user said no; cooldown applies.
   * 'joined'    — user said yes; never ask again.
   * 'withdrawn' — user removed themselves after joining.
   */
  status text not null default 'invited' check (status in ('invited', 'joined', 'declined', 'withdrawn')),
  consent_at timestamptz,
  responded_at timestamptz,
  /*
   * When Zaffy may raise it again. NULL for 'joined' (never) and for 'invited'
   * (the ask is already on screen). Set to now() + 30 days on decline.
   */
  next_invite_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.zaffy_standalone_waitlist is
  'Charter §7: consent-first interest in a standalone Zaffy app. One row per (user, channel); decline sets a 30-day cooldown.';

/*
 * One LIVE row per user per channel.
 *
 * `withdrawn`/`declined` are excluded so a user who changes their mind can
 * re-consent — a plain unique(user_id, channel) would have made "no" permanent,
 * which is the opposite of consent-first.
 */
create unique index if not exists zaffy_waitlist_live_unique
  on public.zaffy_standalone_waitlist (user_id, channel)
  where status in ('invited', 'joined');

create index if not exists zaffy_waitlist_due_idx
  on public.zaffy_standalone_waitlist (next_invite_at)
  where status = 'declined';

alter table public.zaffy_standalone_waitlist enable row level security;

/* Read your own interest record — needed so the UI can show "you're on the list". */
drop policy if exists zaffy_waitlist_select_own on public.zaffy_standalone_waitlist;
create policy zaffy_waitlist_select_own
  on public.zaffy_standalone_waitlist
  for select
  to authenticated
  using (user_id = auth.uid());

/* Insert only for yourself. `with check` prevents filing interest for someone else. */
drop policy if exists zaffy_waitlist_insert_own on public.zaffy_standalone_waitlist;
create policy zaffy_waitlist_insert_own
  on public.zaffy_standalone_waitlist
  for insert
  to authenticated
  with check (user_id = auth.uid());

/* Update your own (decline → cooldown, or withdraw). Admins read via service role. */
drop policy if exists zaffy_waitlist_update_own on public.zaffy_standalone_waitlist;
create policy zaffy_waitlist_update_own
  on public.zaffy_standalone_waitlist
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

/* No DELETE policy: withdrawing is a status change, so the cooldown history
 * survives and nobody can erase the record that they were asked. */

revoke all on public.zaffy_standalone_waitlist from anon;
grant select, insert, update on public.zaffy_standalone_waitlist to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- The decision function: may Zaffy invite this user, right now?
--
-- Returns the decision AND the reason, so the assistant can be honest ("aapne
-- pehle nahi kaha tha, dobara puchhne ki jagah nahi hai") instead of silently
-- skipping the feature and looking broken.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.zaffy_standalone_invite_allowed(p_user_id uuid, p_channel text default 'chat')
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.zaffy_standalone_waitlist;
begin
  /*
   * SECURITY DEFINER with an explicit identity check.
   *
   * 065 and 075 both exist because a definer function without one let any
   * signed-in user act as anyone. Here the guard is the caller's own id — the
   * function answers "may I invite THE CALLER", so passing someone else's id is
   * meaningless and refused.
   */
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  select * into v_row
  from public.zaffy_standalone_waitlist
  where user_id = p_user_id and channel = p_channel
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('allowed', true, 'reason', 'never_asked');
  end if;

  if v_row.status = 'joined' then
    return jsonb_build_object('allowed', false, 'reason', 'already_joined');
  end if;

  if v_row.status = 'withdrawn' then
    return jsonb_build_object('allowed', false, 'reason', 'withdrawn');
  end if;

  /* An open ask means the question is already on screen. */
  if v_row.status = 'invited' and v_row.responded_at is null then
    return jsonb_build_object('allowed', false, 'reason', 'invite_open');
  end if;

  /*
   * The 30-day cooldown. Measured from next_invite_at, which the writer sets to
   * responded_at + 30 days — computing it from the stored value (not from
   * now() again) means a later clock change cannot shorten somebody's cooldown.
   */
  if v_row.next_invite_at is not null and v_row.next_invite_at > now() then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'cooldown',
      'next_invite_at', v_row.next_invite_at
    );
  end if;

  return jsonb_build_object('allowed', true, 'reason', 'cooldown_elapsed');
end;
$$;

revoke all on function public.zaffy_standalone_invite_allowed(uuid, text) from public, anon;
grant execute on function public.zaffy_standalone_invite_allowed(uuid, text) to authenticated;

comment on function public.zaffy_standalone_invite_allowed(uuid, text) is
  'Charter §7: may Zaffy invite this caller to the standalone waitlist right now? Enforces one open ask and the 30-day cooldown.';

-- ─────────────────────────────────────────────────────────────────────────────
-- Recording an answer. Kept as a function so the cooldown arithmetic happens in
-- one place — a client computing next_invite_at itself would be a second source
-- of truth for a promise made to the user.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.zaffy_standalone_record(
  p_user_id uuid,
  p_channel text,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.zaffy_standalone_waitlist;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  if p_channel not in ('chat', 'settings', 'profile', 'onboarding') then
    raise exception 'invalid channel' using errcode = '22023';
  end if;

  if p_status not in ('invited', 'joined', 'declined', 'withdrawn') then
    raise exception 'invalid status' using errcode = '22023';
  end if;

  /* UPDATE, never duplicate: a second ask updates the existing live row. This is
   * the charter's "update not duplicate" rule, enforced by the writer so a
   * client that calls twice cannot create two records. */
  select * into v_row
  from public.zaffy_standalone_waitlist
  where user_id = p_user_id and channel = p_channel
    and status in ('invited', 'joined')
  order by created_at desc
  limit 1
  for update;

  if found then
    update public.zaffy_standalone_waitlist
    set status = p_status,
        consent_at = case when p_status = 'joined' then coalesce(consent_at, now()) else consent_at end,
        responded_at = case when p_status in ('joined', 'declined', 'withdrawn') then now() else responded_at end,
        -- Cooldown starts when the user answers "no", and is cleared when they say yes.
        next_invite_at = case
          when p_status = 'declined' then now() + interval '30 days'
          when p_status = 'joined' then null
          else next_invite_at
        end,
        updated_at = now()
    where id = v_row.id;
  else
    insert into public.zaffy_standalone_waitlist (user_id, channel, status, consent_at, responded_at, next_invite_at)
    values (
      p_user_id,
      p_channel,
      p_status,
      case when p_status = 'joined' then now() else null end,
      case when p_status in ('joined', 'declined', 'withdrawn') then now() else null end,
      case when p_status = 'declined' then now() + interval '30 days' else null end
    );
  end if;

  select * into v_row
  from public.zaffy_standalone_waitlist
  where user_id = p_user_id and channel = p_channel
  order by created_at desc
  limit 1;

  return jsonb_build_object(
    'status', v_row.status,
    'channel', v_row.channel,
    'consent_at', v_row.consent_at,
    'next_invite_at', v_row.next_invite_at
  );
end;
$$;

revoke all on function public.zaffy_standalone_record(uuid, text, text) from public, anon;
grant execute on function public.zaffy_standalone_record(uuid, text, text) to authenticated;

comment on function public.zaffy_standalone_record(uuid, text, text) is
  'Charter §7: record consent/decline. Updates the live row rather than duplicating; decline sets a 30-day cooldown.';

-- Verify:
--   select count(*) from public.zaffy_standalone_waitlist;   -- 0 after migration
--   select public.zaffy_standalone_invite_allowed(auth.uid()); -- as a signed-in user
