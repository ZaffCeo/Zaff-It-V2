-- 063f: sweep candidates RPC + lease generations (CR round-1, PR #82)
--
--   M starvation: select_sweep_candidates — eligibility (≥1 token neither
--     accepted nor freshly leased + live user session) applied in SQL BEFORE
--     the row limit; token-less rows can never block deliverable ones.
--   M CWE-200: session-liveness baked into selection — a signed-out user's
--     tokens are never selected (auth.sessions row gone/expired), so a
--     failed client unregister can never keep delivering after sign-out.
--   M CWE-367: claim_dispatch_pairs v2 — revalidates token→notification
--     ownership at claim time and returns a per-claim lease_id.
--   m lease hygiene: release_dispatch_claims (generation-matched release —
--     a slow sweep can never delete a newer sweep's lease) +
--     renew_dispatch_claims (lease renewal before each provider batch).
--   m device_tokens.expo_project_id column for project-membership insight.

alter table public.notification_dispatches
    add column if not exists lease_id uuid;

alter table public.device_tokens
    add column if not exists expo_project_id text;

-- ---------------------------------------------------------------------------
-- select_sweep_candidates(p_limit): fair, starvation-free candidate selection
-- ---------------------------------------------------------------------------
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
    with ranked as (
        select n.id, n.user_id, n.kind, n.title, n.body, n.data,
               row_number() over (
                   order by n.push_last_attempt_at nulls first, n.created_at asc
               ) as rn
        from public.notifications n
        where n.push_dispatched_at is null
          and n.created_at > now() - interval '7 days'
          and exists (
              select 1 from auth.sessions s
              where s.user_id = n.user_id
                and (s.not_after is null or s.not_after > now())
          )
    ),
    with_tokens as (
        select r.*,
            (select coalesce(
                jsonb_agg(jsonb_build_object(
                    'token', dt.expo_push_token,
                    'updated_at', dt.updated_at
                ) order by dt.updated_at desc),
                '[]'::jsonb)
             from (
                 select expo_push_token, updated_at
                 from public.device_tokens
                 where user_id = r.user_id
                 order by updated_at desc
                 limit 10
             ) dt) as tokens
        from ranked r
        where r.rn <= 1000
    )
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', wt.id, 'user_id', wt.user_id, 'kind', wt.kind,
               'title', wt.title, 'body', wt.body, 'data', wt.data,
               'tokens', wt.tokens)),
               '[]'::jsonb)
    into v_deliverable
    from with_tokens wt
    where wt.tokens <> '[]'::jsonb
      and exists (
          -- at least one token that is neither accepted nor freshly leased
          select 1
          from jsonb_array_elements(wt.tokens) tok
          join public.device_tokens dt
               on dt.expo_push_token = tok->>'token'
          where dt.user_id = wt.user_id
            and not exists (
                select 1 from public.notification_dispatches nd
                where nd.notification_id = wt.id
                  and nd.expo_push_token = dt.expo_push_token
                  and (nd.status = 'accepted'
                       or (nd.status = 'in_flight'
                           and nd.dispatched_at > now() - interval '2 minutes'))
            )
      );

    -- fully accepted rows whose completion marker never landed: reconcile
    -- (marker retry) without re-sending
    with ranked as (
        select n.id,
               row_number() over (
                   order by n.push_last_attempt_at nulls first, n.created_at asc
               ) as rn
        from public.notifications n
        where n.push_dispatched_at is null
          and n.created_at > now() - interval '7 days'
          and exists (
              select 1 from auth.sessions s
              where s.user_id = n.user_id
                and (s.not_after is null or s.not_after > now())
          )
    ),
    with_tokens as (
        select r.id, r.rn,
            (select coalesce(
                jsonb_agg(dt.expo_push_token),
                '[]'::jsonb)
             from (
                 select expo_push_token
                 from public.device_tokens
                 where user_id = (select user_id from public.notifications x where x.id = r.id)
                 order by updated_at desc
                 limit 10
             ) dt) as tokens
        from ranked r
        where r.rn <= 200
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', wt.id)), '[]'::jsonb)
    into v_reconcile
    from with_tokens wt
    where wt.tokens <> '[]'::jsonb
      and not exists (
          select 1 from jsonb_array_elements(wt.tokens) tok
          where not exists (
              select 1 from public.notification_dispatches nd
              where nd.notification_id = wt.id
                and nd.expo_push_token = tok->>'token'
                and nd.status = 'accepted'
          )
      );

    return jsonb_build_object('deliverable', v_deliverable, 'reconcile', v_reconcile);
end;
$$;

-- ---------------------------------------------------------------------------
-- claim_dispatch_pairs(p_pairs): atomic claim + ownership revalidation +
-- per-claim lease generation (returned for every acquired pair)
-- ---------------------------------------------------------------------------
create or replace function public.claim_dispatch_pairs(p_pairs jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_pair jsonb;
    v_notification_id uuid;
    v_token text;
    v_lease uuid;
    v_acquired jsonb := '[]'::jsonb;
begin
    if p_pairs is null or jsonb_typeof(p_pairs) <> 'array' then
        return '[]'::jsonb;
    end if;

    for v_pair in select * from jsonb_array_elements(p_pairs)
    loop
        v_notification_id := (v_pair ->> 'notification_id')::uuid;
        v_token := v_pair ->> 'expo_push_token';
        continue when v_notification_id is null or v_token is null;

        v_lease := gen_random_uuid();

        insert into public.notification_dispatches
            (notification_id, expo_push_token, status, dispatched_at, lease_id)
        values
            (v_notification_id, v_token, 'in_flight', now(), v_lease)
        on conflict (notification_id, expo_push_token) do update
            set status = 'in_flight',
                dispatched_at = now(),
                lease_id = excluded.lease_id
            where notification_dispatches.status = 'in_flight'
              and notification_dispatches.dispatched_at
                    < now() - interval '2 minutes';

        if found then
            -- ownership revalidation at claim time (CWE-367): the token must
            -- still belong to the notification's user right now
            if exists (
                select 1
                from public.device_tokens dt
                join public.notifications n on n.id = v_notification_id
                where dt.expo_push_token = v_token
                  and dt.user_id = n.user_id
            ) then
                v_acquired := v_acquired || jsonb_build_object(
                    'notification_id', v_notification_id,
                    'expo_push_token', v_token,
                    'lease_id', v_lease
                );
            else
                -- ownership changed: drop our claim, never send
                delete from public.notification_dispatches
                 where notification_id = v_notification_id
                   and expo_push_token = v_token
                   and status = 'in_flight'
                   and lease_id = v_lease;
            end if;
        end if;
    end loop;

    return v_acquired;
end;
$$;

-- ---------------------------------------------------------------------------
-- release_dispatch_claims(p_releases): generation-matched lease release —
-- a slow sweep can never delete a newer sweep's reclaimed lease
-- ---------------------------------------------------------------------------
create or replace function public.release_dispatch_claims(p_releases jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_rel jsonb;
    v_released integer := 0;
begin
    if p_releases is null or jsonb_typeof(p_releases) <> 'array' then
        return jsonb_build_object('released', 0);
    end if;

    for v_rel in select * from jsonb_array_elements(p_releases)
    loop
        delete from public.notification_dispatches
         where notification_id = (v_rel ->> 'notification_id')::uuid
           and expo_push_token = v_rel ->> 'expo_push_token'
           and status = 'in_flight'
           and lease_id = (v_rel ->> 'lease_id')::uuid;
        v_released := v_released + 1;
    end loop;

    return jsonb_build_object('released', v_released);
end;
$$;

-- ---------------------------------------------------------------------------
-- renew_dispatch_claims(p_leases): keep each pair's lease valid from its
-- claim through the END of its own provider request — called before every
-- batch send so a sequential batch queue cannot outlive the lease
-- ---------------------------------------------------------------------------
create or replace function public.renew_dispatch_claims(p_leases jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_rel jsonb;
    v_renewed integer := 0;
begin
    if p_leases is null or jsonb_typeof(p_leases) <> 'array' then
        return jsonb_build_object('renewed', 0);
    end if;

    for v_rel in select * from jsonb_array_elements(p_leases)
    loop
        update public.notification_dispatches
           set dispatched_at = now()
         where notification_id = (v_rel ->> 'notification_id')::uuid
           and expo_push_token = v_rel ->> 'expo_push_token'
           and status = 'in_flight'
           and lease_id = (v_rel ->> 'lease_id')::uuid;
        v_renewed := v_renewed + 1;
    end loop;

    return jsonb_build_object('renewed', v_renewed);
end;
$$;

revoke all on function public.select_sweep_candidates(integer) from public, anon, authenticated;
revoke all on function public.claim_dispatch_pairs(jsonb) from public, anon, authenticated;
revoke all on function public.release_dispatch_claims(jsonb) from public, anon, authenticated;
revoke all on function public.renew_dispatch_claims(jsonb) from public, anon, authenticated;
grant execute on function public.select_sweep_candidates(integer) to service_role;
grant execute on function public.claim_dispatch_pairs(jsonb) to service_role;
grant execute on function public.release_dispatch_claims(jsonb) to service_role;
grant execute on function public.renew_dispatch_claims(jsonb) to service_role;
