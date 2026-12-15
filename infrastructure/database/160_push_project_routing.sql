-- ===========================================================================
-- ZAFF-IT Migration 160: two apps, two Expo projects — push must not mix them
-- ---------------------------------------------------------------------------
-- Expo's push service belongs to an EAS project. A single request carrying
-- tokens from two projects is rejected *as a batch*: the valid tokens in it do
-- not go out. The sweep used one env var (`EXPO_PROJECT_ID`) for every token, so
-- the day the rider app gets its own project, every mixed batch would fail.
--
-- Two halves, and both are needed:
--
--   1. the token remembers the project it registered against
--        `device_tokens.expo_project_id` (column added by 063f, never written)
--        `register_device_token` now stores it, and only ever *overwrites* a
--        known project with a known project — an older client that does not
--        send one must not blank the column.
--
--   2. the sweep knows which project each token belongs to
--        `select_sweep_candidates` returns `project_id` with every token, so
--        `notify-sweep` can group its batches per project instead of assuming
--        one. Rows written before this migration have `null` and fall back to
--        `EXPO_PROJECT_ID`.
--
-- ## What this does NOT do
--
-- It does not create the second EAS project, and it does not know either
-- project's id — those come from the Expo dashboard. Until both apps ship a
-- build that sends its own id, every token still falls back to the one env var
-- and behaviour is exactly what it is today.
--
-- ## Signature note
--
-- `register_device_token` gains a fourth argument with a default, which makes a
-- NEW function; Postgres would otherwise keep the three-argument one callable
-- next to it (a silent second door). The old signature is dropped explicitly
-- and the grants are re-issued on the new one.
-- ===========================================================================

alter table public.device_tokens
    add column if not exists expo_project_id text;

-- 1. registration records the project ---------------------------------------
create or replace function public.register_device_token(
    p_expo_push_token text,
    p_platform text default 'android',
    p_app_version text default null,
    p_expo_project_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_user_id uuid := auth.uid();
    v_session_id uuid;
    v_project_id text := nullif(trim(coalesce(p_expo_project_id, '')), '');
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;
    if p_expo_push_token is null or length(trim(p_expo_push_token)) < 8 then
        raise exception 'Valid push token required';
    end if;
    -- an EAS project id is a UUID; this column decides where a push is sent,
    -- so junk (whitespace, over-long strings) is refused rather than stored
    if v_project_id is not null
       and (length(v_project_id) > 64 or v_project_id !~ '^[A-Za-z0-9._:-]+$') then
        raise exception 'Invalid Expo project id';
    end if;

    -- per-user serialization (063i r4) — held through pruning
    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

    -- session binding (CWE-613): the JWT carries session_id on every
    -- authenticated PostgREST/RPC call
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;

    insert into public.device_tokens
        (user_id, expo_push_token, platform, app_version, session_id, expo_project_id)
    values
        (v_user_id, trim(p_expo_push_token),
         coalesce(p_platform, 'android'), p_app_version, v_session_id, v_project_id)
    on conflict (expo_push_token) do update
        set user_id = excluded.user_id,
            platform = excluded.platform,
            app_version = excluded.app_version,
            session_id = excluded.session_id,
            -- keep a known project when this client did not send one
            expo_project_id = coalesce(
                excluded.expo_project_id,
                public.device_tokens.expo_project_id
            ),
            updated_at = now();

    -- enforce the 10-token per-user cap (keep the 10 newest registrations)
    delete from public.device_tokens
     where user_id = v_user_id
       and id not in (
           select id
           from public.device_tokens
          where user_id = v_user_id
          order by updated_at desc
          limit 10
       );

    return jsonb_build_object('registered', true);
end;
$$;

-- the three-argument version would stay callable next to the new one
drop function if exists public.register_device_token(text, text, text);

revoke all on function public.register_device_token(text, text, text, text)
    from public, anon;
grant execute on function public.register_device_token(text, text, text, text)
    to authenticated;

-- 2. candidates carry the project of each token -----------------------------
-- Body is 063i/063k as deployed (session-liveness filter included); the only
-- addition is 'project_id' on every token object.
create or replace function public.select_sweep_candidates(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_deliverable jsonb;
    v_reconcile jsonb;
begin
    with tokenized as (
        select n.id, n.user_id, n.kind, n.title, n.body, n.data,
               n.push_last_attempt_at, n.created_at,
               (select coalesce(
                    jsonb_agg(jsonb_build_object(
                        'token', dt.expo_push_token,
                        'updated_at', dt.updated_at,
                        'project_id', dt.expo_project_id
                    ) order by dt.updated_at desc),
                    '[]'::jsonb)
                from (
                    select expo_push_token, updated_at, expo_project_id
                    from public.device_tokens
                    where user_id = n.user_id
                      and public.device_token_session_live(expo_push_token)
                    order by updated_at desc
                ) dt) as tokens
        from public.notifications n
        where n.push_dispatched_at is null
          and n.created_at > now() - interval '7 days'
          and exists (
              select 1 from auth.sessions s
              where s.user_id = n.user_id
                and (s.not_after is null or s.not_after > now())
          )
          and exists (
              select 1 from public.device_tokens dt0
              where dt0.user_id = n.user_id
          )
    ),
    eligible as (
        select t.*
        from tokenized t
        where exists (
            select 1
            from jsonb_array_elements(t.tokens) tok
            join public.device_tokens dt
                 on dt.expo_push_token = tok->>'token'
            where dt.user_id = t.user_id
              and not exists (
                select 1 from public.notification_dispatches nd
                where nd.notification_id = t.id
                  and nd.expo_push_token = dt.expo_push_token
                  and (nd.status = 'accepted'
                       or (nd.status = 'in_flight'
                           and nd.dispatched_at > now() - interval '4 minutes'))
              )
        )
    ),
    limited as (
        select e.*
        from eligible e
        order by e.push_last_attempt_at nulls first, e.created_at asc, e.id asc
        limit greatest(p_limit, 1)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', l.id, 'user_id', l.user_id, 'kind', l.kind,
               'title', l.title, 'body', l.body, 'data', l.data,
               'tokens', l.tokens)),
               '[]'::jsonb)
    into v_deliverable
    from limited l;

    with tokenized as (
        select n.id, n.user_id,
               n.push_last_attempt_at, n.created_at,
               (select coalesce(
                    jsonb_agg(dt.expo_push_token),
                    '[]'::jsonb)
                from (
                    select expo_push_token
                    from public.device_tokens
                    where user_id = n.user_id
                      and public.device_token_session_live(expo_push_token)
                    order by updated_at desc
                ) dt) as tokens
        from public.notifications n
        where n.push_dispatched_at is null
          and n.created_at > now() - interval '7 days'
          and exists (
              select 1 from auth.sessions s
              where s.user_id = n.user_id
                and (s.not_after is null or s.not_after > now())
          )
          and exists (
              select 1 from public.device_tokens dt0
              where dt0.user_id = n.user_id
          )
    ),
    reconcile_eligible as (
        select r.*
        from tokenized r
        where r.tokens <> '[]'::jsonb
          and not exists (
              select 1
              from jsonb_array_elements_text(r.tokens) as tok(token)
              where not exists (
                  select 1 from public.notification_dispatches nd
                  where nd.notification_id = r.id
                    and nd.expo_push_token = tok.token
                    and nd.status = 'accepted'
              )
          )
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id)), '[]'::jsonb)
    into v_reconcile
    from (
        select re.*
        from reconcile_eligible re
        order by re.push_last_attempt_at nulls first, re.created_at asc, re.id asc
        limit 10
    ) x;

    return jsonb_build_object('deliverable', v_deliverable, 'reconcile', v_reconcile);
end;
$$;

revoke all on function public.select_sweep_candidates(integer)
    from public, anon, authenticated;
grant execute on function public.select_sweep_candidates(integer) to service_role;

-- 3. every row must be routable --------------------------------------------
-- The sweep falls back to EXPO_PROJECT_ID for `null`, so a null is not an
-- error — but an empty string is a bug in the caller, not a project.
update public.device_tokens
   set expo_project_id = null
 where expo_project_id is not null
   and trim(expo_project_id) = '';
