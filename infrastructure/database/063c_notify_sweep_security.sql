-- 063c: push sweep security + correctness (CR round-1, PR #81)
--
--   M-authz (CWE-306): trigger + cron kick now send a scoped shared secret
--     (Authorization: Bearer) that notify-sweep verifies BEFORE any work;
--     function keeps verify_jwt=false (platform JWT check replaced by the
--     scoped credential — same exemption model as razorpay-webhook's HMAC).
--     The secret value is inserted LIVE only and kept OUT of git (012
--     catalog-ingest kick pattern); this mirror ships the schema + readers.
--   m-RLS: notify_sweep_state gets RLS enabled (no client policies —
--     service role bypasses RLS for the debounce claim).
--   M-ownership: register/unregister device-token RPCs — register takes
--     ownership of an existing token row (account switch), unregister
--     removes the caller's row at sign-out (CWE-613).
--   M/​m-dispatch: notification_dispatches per-token ledger + ticket-status
--     checks land in the sweep function (v3) — rows complete only when every
--     eligible token's Expo ticket is 'ok'; partial batches stay retryable.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.notify_sweep_credentials (
    id integer primary key default 1 check (id = 1),
    sweep_secret text not null
);
revoke all on private.notify_sweep_credentials from public, anon, authenticated;
-- secret value inserted via live operation only (kept out of git)

-- per-token dispatch ledger
create table if not exists public.notification_dispatches (
    notification_id uuid not null references public.notifications(id) on delete cascade,
    expo_push_token text not null,
    dispatched_at timestamptz not null default now(),
    primary key (notification_id, expo_push_token)
);

alter table public.notification_dispatches enable row level security;
-- no client policies: writes happen inside the sweep function (service role)

-- debounce row control plane
alter table public.notify_sweep_state enable row level security;
-- no client policies: service role bypasses RLS for the atomic claim

-- token registration with ownership takeover (account switch safe)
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

    return jsonb_build_object('registered', true);
end;
$$;

-- token removal at sign-out (must be called while the session is alive)
create or replace function public.unregister_device_token(
    p_expo_push_token text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_user_id uuid := auth.uid();
    v_removed integer := 0;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;
    if p_expo_push_token is null or length(trim(p_expo_push_token)) < 8 then
        raise exception 'Valid push token required';
    end if;

    delete from public.device_tokens
     where expo_push_token = trim(p_expo_push_token)
       and user_id = v_user_id;
    get diagnostics v_removed = row_count;

    return jsonb_build_object('removed', v_removed);
end;
$$;

revoke all on function public.register_device_token(text, text, text) from public, anon;
revoke all on function public.unregister_device_token(text) from public, anon;
grant execute on function public.register_device_token(text, text, text) to authenticated;
grant execute on function public.unregister_device_token(text) to authenticated;

-- trigger v2: scoped credential from the private schema (never public)
create or replace function public.trg_notify_push_sweep()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'net', 'private', 'extensions'
as $$
declare
    v_secret text;
begin
    select sweep_secret into v_secret
      from private.notify_sweep_credentials
     where id = 1;
    if v_secret is null then
        return NEW; -- credential not provisioned yet; sweep stays pending
    end if;

    begin
        perform net.http_post(
            url := 'https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/notify-sweep',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || v_secret
            ),
            body := jsonb_build_object(
                'source', 'notifications_insert',
                'notification_id', NEW.id
            ),
            timeout_milliseconds := 8000
        );
    exception when others then
        -- push dispatch is best-effort; never fail the notification insert
        null;
    end;
    return NEW;
end;
$$;

drop trigger if exists trg_notify_push_sweep on public.notifications;
create trigger trg_notify_push_sweep
    after insert on public.notifications
    for each row
execute function public.trg_notify_push_sweep();

-- cron kick (trailing sweep: drains backlog / debounce-skipped rows)
create or replace function public.notify_sweep_kick()
returns void
language plpgsql
security definer
set search_path to 'public', 'net', 'private', 'extensions'
as $$
declare
    v_secret text;
begin
    select sweep_secret into v_secret
      from private.notify_sweep_credentials
     where id = 1;
    if v_secret is null then
        return;
    end if;

    begin
        perform net.http_post(
            url := 'https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/notify-sweep',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || v_secret
            ),
            body := jsonb_build_object('source', 'cron_kick'),
            timeout_milliseconds := 8000
        );
    exception when others then
        null;
    end;
end;
$$;

do $$
begin
    if not exists (select 1 from cron.job where jobname = 'notify-sweep-kick') then
        perform cron.schedule(
            'notify-sweep-kick',
            '* * * * *',
            $cron$
            select public.notify_sweep_kick();
            $cron$
        );
    end if;
end $$;
