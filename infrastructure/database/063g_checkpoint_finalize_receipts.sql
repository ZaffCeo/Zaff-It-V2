-- 063g: checkpoint generation gating + finalize + receipts (CR round-2, PR #82)
--
--   M: select_sweep_candidates redesign — eligibility filters run BEFORE
--     ordering/limit for BOTH queues (deliverable honors p_limit; reconcile
--     has its own 10-cap after filtering); no rank prefix caps remain.
--   m: claim reclaim window 2 min → 4 min (lease margin covers slow renewals).
--   M: checkpoint_dispatch — acceptance writes are lease-generation gated:
--     only the sweep whose lease_id matches can mark a pair accepted;
--     idempotent for the same generation; reclaimed pairs reported 'lost'.
--   M: finalize_push_delivery — ONE atomic finalizer for both completion and
--     reconcile paths: the marker is set only when NO current registration of
--     the user lacks an accepted ledger entry (new tokens registered between
--     selection and completion keep the marker unset).
--   m: renew_dispatch_claims returns ONLY the pairs actually renewed — the
--     worker sends only those; an RPC failure skips the batch.
--   m: receipt correlation columns — expo_ticket_id + sent_token_updated_at
--     persisted with each acceptance so later Expo receipts can retire stale
--     registrations with a version guard.

alter table public.notification_dispatches
    add column if not exists accepted_lease_id uuid;
alter table public.notification_dispatches
    add column if not exists expo_ticket_id text;
alter table public.notification_dispatches
    add column if not exists sent_token_updated_at timestamptz;
alter table public.notification_dispatches
    add column if not exists receipt_checked_at timestamptz;

-- ---------------------------------------------------------------------------
-- select_sweep_candidates v2: filter first, then order/limit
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
    with tokenized as (
        select n.id, n.user_id, n.kind, n.title, n.body, n.data,
               n.push_last_attempt_at, n.created_at,
               (select coalesce(
                    jsonb_agg(jsonb_build_object(
                        'token', dt.expo_push_token,
                        'updated_at', dt.updated_at
                    ) order by dt.updated_at desc),
                    '[]'::jsonb)
                from (
                    select expo_push_token, updated_at
                    from public.device_tokens
                    where user_id = n.user_id
                    order by updated_at desc
                    limit 10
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
            -- at least one token neither accepted nor freshly leased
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

    -- reconcile: every current token durably accepted, marker still unset —
    -- filtered first, then the 10-cap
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
                    order by updated_at desc
                    limit 10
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
              select 1 from jsonb_array_elements(r.tokens) tok
              where not exists (
                  select 1 from public.notification_dispatches nd
                  where nd.notification_id = r.id
                    and nd.expo_push_token = tok->>'token'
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

-- claim: 4-minute reclaim window (lease margin for slow renewals)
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
                    < now() - interval '4 minutes';

        if found then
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

-- checkpoint: lease-generation gated acceptance (CWE learnings — former lease
-- holders cannot overwrite a newer holder's row)
create or replace function public.checkpoint_dispatch(p_pairs jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_item jsonb;
    v_notification_id uuid;
    v_token text;
    v_lease uuid;
    v_ticket text;
    v_snapshot timestamptz;
    v_accepted jsonb := '[]'::jsonb;
    v_lost jsonb := '[]'::jsonb;
begin
    if p_pairs is null or jsonb_typeof(p_pairs) <> 'array' then
        return jsonb_build_object('accepted', '[]'::jsonb, 'lost', '[]'::jsonb);
    end if;

    for v_item in select * from jsonb_array_elements(p_pairs)
    loop
        v_notification_id := (v_item ->> 'notification_id')::uuid;
        v_token := v_item ->> 'expo_push_token';
        v_lease := (v_item ->> 'lease_id')::uuid;
        v_ticket := v_item ->> 'expo_ticket_id';
        v_snapshot := (v_item ->> 'sent_token_updated_at')::timestamptz;
        continue when v_notification_id is null or v_token is null or v_lease is null;

        update public.notification_dispatches
           set status = 'accepted',
               dispatched_at = now(),
               lease_id = null,
               accepted_lease_id = v_lease,
               expo_ticket_id = v_ticket,
               sent_token_updated_at = v_snapshot
         where notification_id = v_notification_id
           and expo_push_token = v_token
           and status = 'in_flight'
           and lease_id = v_lease;

        if found then
            v_accepted := v_accepted || jsonb_build_object(
                'notification_id', v_notification_id,
                'expo_push_token', v_token
            );
        else
            -- idempotent retry of a checkpoint already committed for THIS
            -- generation counts as success
            if exists (
                select 1 from public.notification_dispatches nd
                where nd.notification_id = v_notification_id
                  and nd.expo_push_token = v_token
                  and nd.status = 'accepted'
                  and nd.accepted_lease_id = v_lease
            ) then
                v_accepted := v_accepted || jsonb_build_object(
                    'notification_id', v_notification_id,
                    'expo_push_token', v_token
                );
            else
                -- reclaimed by another sweep: this holder must not mark it
                v_lost := v_lost || jsonb_build_object(
                    'notification_id', v_notification_id,
                    'expo_push_token', v_token
                );
            end if;
        end if;
    end loop;

    return jsonb_build_object('accepted', v_accepted, 'lost', v_lost);
end;
$$;

-- finalize: ONE atomic completion/reconcile path — the marker lands only
-- when no CURRENT registration of the user lacks an accepted entry
create or replace function public.finalize_push_delivery(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_ok boolean;
begin
    update public.notifications n
       set push_dispatched_at = now()
     where n.id = p_notification_id
       and n.push_dispatched_at is null
       and not exists (
           select 1
           from public.device_tokens dt
           where dt.user_id = (select x.user_id from public.notifications x where x.id = p_notification_id)
             and not exists (
                 select 1 from public.notification_dispatches nd
                 where nd.notification_id = p_notification_id
                   and nd.expo_push_token = dt.expo_push_token
                   and nd.status = 'accepted'
             )
       )
    returning true into v_ok;

    return coalesce(v_ok, false);
end;
$$;

-- renew v2: returns ONLY the pairs actually renewed (reclaimed pairs drop out)
create or replace function public.renew_dispatch_claims(p_leases jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
    v_item jsonb;
    v_renewed jsonb := '[]'::jsonb;
begin
    if p_leases is null or jsonb_typeof(p_leases) <> 'array' then
        return '[]'::jsonb;
    end if;

    for v_item in select * from jsonb_array_elements(p_leases)
    loop
        update public.notification_dispatches
           set dispatched_at = now()
         where notification_id = (v_item ->> 'notification_id')::uuid
           and expo_push_token = v_item ->> 'expo_push_token'
           and status = 'in_flight'
           and lease_id = (v_item ->> 'lease_id')::uuid;
        if found then
            v_renewed := v_renewed || jsonb_build_object(
                'notification_id', (v_item ->> 'notification_id')::uuid,
                'expo_push_token', v_item ->> 'expo_push_token',
                'lease_id', (v_item ->> 'lease_id')::uuid
            );
        end if;
    end loop;

    return v_renewed;
end;
$$;

revoke all on function public.select_sweep_candidates(integer) from public, anon, authenticated;
revoke all on function public.claim_dispatch_pairs(jsonb) from public, anon, authenticated;
revoke all on function public.checkpoint_dispatch(jsonb) from public, anon, authenticated;
revoke all on function public.finalize_push_delivery(uuid) from public, anon, authenticated;
revoke all on function public.renew_dispatch_claims(jsonb) from public, anon, authenticated;
revoke all on function public.release_dispatch_claims(jsonb) from public, anon, authenticated;
grant execute on function public.select_sweep_candidates(integer) to service_role;
grant execute on function public.claim_dispatch_pairs(jsonb) to service_role;
grant execute on function public.checkpoint_dispatch(jsonb) to service_role;
grant execute on function public.finalize_push_delivery(uuid) to service_role;
grant execute on function public.renew_dispatch_claims(jsonb) to service_role;
grant execute on function public.release_dispatch_claims(jsonb) to service_role;
