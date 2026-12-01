-- 063i: reconcile text expansion + locked registration cap + one-time prune
-- (CR round-4, PR #82)
--
--   M: reconciliation expands the token array with jsonb_array_elements_text
--     — the raw jsonb scalars made tok->>'token' return NULL, so fully
--     accepted notifications were never selected for finalization.
--   M: registration + pruning serialize per user via pg_advisory_xact_lock
--     (transaction-scoped, inside the same RPC call — different users still
--     run concurrently).
--   m: one-time prune brings EXISTING registrations to the 10-token cap with
--     a private backup table for recovery.

-- ROLLBACK & RECOVERY (CR r4 — destructive prune):
--   * Function rollback: the pre-063h register_device_token (063c version,
--     no cap/prune) can be restored by re-running that migration's CREATE
--     FUNCTION — future registrations then stop pruning.
--   * Pruned-row recovery: the one-time prune below copies every deleted row
--     to private.device_tokens_prune_backup_063h before deleting. Restore
--     with: INSERT INTO public.device_tokens SELECT * FROM
--     private.device_tokens_prune_backup_063h; (rows are exact copies,
--     re-insert conflicts are skipped via ON CONFLICT DO NOTHING).
--   * Devices whose rows cannot be recovered simply re-register on next app
--     open (registerPushToken runs on Customer Home / Rider Tasks mounts).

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
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;
    -- serialize registration + pruning per user (CR r4): two concurrent
    -- registrations of distinct tokens would otherwise both see nine rows,
    -- prune none, and leave eleven; different users proceed concurrently
    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
    if p_expo_push_token is null or length(trim(p_expo_push_token)) < 8 then
        raise exception 'Valid push token required';
    end if;

    insert into public.device_tokens
        (user_id, expo_push_token, platform, app_version)
    values
        (v_user_id, trim(p_expo_push_token),
         coalesce(p_platform, 'android'), p_app_version)
    on conflict (expo_push_token) do update
        set user_id = excluded.user_id,
            platform = excluded.platform,
            app_version = excluded.app_version,
            updated_at = now();

    -- enforce the 10-token per-user cap the sweep's batch bounds assume:
    -- keep the 10 newest registrations, prune the rest (CR r3)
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


-- one-time prune: existing registrations beyond 10 per user (CR r4) —
-- every pruned row is first copied to the backup table for recovery
create table if not exists private.device_tokens_prune_backup_063h (
    like public.device_tokens including defaults
);
revoke all on private.device_tokens_prune_backup_063h from public, anon, authenticated;

with ranked as (
    select id,
           row_number() over (partition by user_id order by updated_at desc, id desc) as rn
    from public.device_tokens
)
insert into private.device_tokens_prune_backup_063h
select dt.*
from public.device_tokens dt
join ranked rk on rk.id = dt.id and rk.rn > 10;

with ranked as (
    select id,
           row_number() over (partition by user_id order by updated_at desc, id desc) as rn
    from public.device_tokens
)
delete from public.device_tokens dt
using ranked rk
where rk.id = dt.id
  and rk.rn > 10;
