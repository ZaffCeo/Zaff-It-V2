-- 063j: session-bound registrations + renewal ownership recheck (CR round-1, PR #83)
--
--   M CWE-613: every registration is bound to the auth session that created
--     it (device_tokens.session_id = auth.jwt()->>'session_id'). Selection,
--     claim, and renewal only accept tokens whose OWN binding session is
--     still live — installation X signed-out keeps receiving nothing even
--     when the user signs in on installation Y. Legacy rows (session_id
--     NULL) fall back to the user-level session check, then bind on next
--     registration refresh.
--   M CWE-367: renew_dispatch_claims now rechecks token→notification
--     ownership — a token reassigned to another account between claim and
--     renewal is DROPPED from the returned set (never sent), for both the
--     batch and single-fallback paths.
--   m: corrected prune documentation — the canonical single-CTE
--     backup+prune pattern (063i shipped two statements; verified 0 rows
--     were pruned live, so no restore is needed); restore command now
--     carries ON CONFLICT DO NOTHING.

alter table public.device_tokens
    add column if not exists session_id uuid;

-- registration: bind the token to the caller's CURRENT auth session
create or replace function public.register_device_token(
    p_expo_push_token text,
    p_platform text default 'android',
    p_app_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_user_id uuid := auth.uid();
    v_session_id uuid;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;
    if p_expo_push_token is null or length(trim(p_expo_push_token)) < 8 then
        raise exception 'Valid push token required';
    end if;

    -- per-user serialization (063i r4) — held through pruning
    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

    -- session binding (CWE-613): the JWT carries session_id on every
    -- authenticated PostgREST/RPC call
    v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;

    insert into public.device_tokens
        (user_id, expo_push_token, platform, app_version, session_id)
    values
        (v_user_id, trim(p_expo_push_token),
         coalesce(p_platform, 'android'), p_app_version, v_session_id)
    on conflict (expo_push_token) do update
        set user_id = excluded.user_id,
            platform = excluded.platform,
            app_version = excluded.app_version,
            session_id = excluded.session_id,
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

revoke all on function public.register_device_token(text, text, text) from public, anon;
grant execute on function public.register_device_token(text, text, text) to authenticated;

-- token liveness: the token's OWN binding session must be live; legacy rows
-- (session_id NULL) fall back to any live session of the user
create or replace function public.device_token_session_live(p_token text)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'auth'
as $$
    select exists (
        select 1
        from public.device_tokens dt
        where dt.expo_push_token = p_token
          and (
              (dt.session_id is not null and exists (
                  select 1 from auth.sessions s
                  where s.id = dt.session_id
                    and (s.not_after is null or s.not_after > now())
              ))
              or
              (dt.session_id is null and exists (
                  select 1 from auth.sessions s
                  where s.user_id = dt.user_id
                    and (s.not_after is null or s.not_after > now())
              ))
          )
    );
$$;

revoke all on function public.device_token_session_live(text) from public, anon, authenticated;
grant execute on function public.device_token_session_live(text) to service_role;

-- renewal: ONLY still-owned pairs renew (CWE-367) — ownership changed ⇒ the
-- pair drops out of the returned set and is never sent, on every path
create or replace function public.renew_dispatch_claims(p_leases jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_item jsonb;
    v_notification_id uuid;
    v_token text;
    v_renewed jsonb := '[]'::jsonb;
begin
    if p_leases is null or jsonb_typeof(p_leases) <> 'array' then
        return '[]'::jsonb;
    end if;

    for v_item in select * from jsonb_array_elements(p_leases)
    loop
        v_notification_id := (v_item ->> 'notification_id')::uuid;
        v_token := v_item ->> 'expo_push_token';
        continue when v_notification_id is null or v_token is null;

        update public.notification_dispatches nd
           set dispatched_at = now()
         where nd.notification_id = v_notification_id
           and nd.expo_push_token = v_token
           and nd.status = 'in_flight'
           and nd.lease_id = (v_item ->> 'lease_id')::uuid
           -- ownership recheck at renewal: token must still belong to the
           -- notification's CURRENT recipient
           and exists (
               select 1
               from public.device_tokens dt
               join public.notifications n on n.id = v_notification_id
               where dt.expo_push_token = v_token
                 and dt.user_id = n.user_id
           );
        if found then
            v_renewed := v_renewed || jsonb_build_object(
                'notification_id', v_notification_id,
                'expo_push_token', v_token,
                'lease_id', (v_item ->> 'lease_id')::uuid
            );
        end if;
    end loop;

    return v_renewed;
end;
$$;

revoke all on function public.renew_dispatch_claims(jsonb) from public, anon, authenticated;
grant execute on function public.renew_dispatch_claims(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Corrected prune documentation (CR r1): the 063i prune ran with two
-- statements; the canonical single-CTE pattern for future destructive prunes
-- (backup insert and delete share one snapshot, and a backup failure aborts
-- the delete):
--
--   with ranked as (
--       select id, row_number() over (partition by user_id
--                                     order by updated_at desc, id desc) as rn
--       from public.device_tokens
--   ),
--   pruned as (
--       delete from public.device_tokens dt
--       using ranked rk
--       where rk.id = dt.id and rk.rn > 10
--       returning dt.*
--   )
--   insert into private.device_tokens_prune_backup_063h
--   select * from pruned;
--
-- Restore (non-conflicting rows only — a re-registered token stays live):
--   insert into public.device_tokens
--   select * from private.device_tokens_prune_backup_063h
--   on conflict (expo_push_token) do nothing;
--
-- Live verification at apply time: 0 rows in the backup table and 0 live
-- tokens — the 063i prune deleted nothing; no restore required.
-- ---------------------------------------------------------------------------
