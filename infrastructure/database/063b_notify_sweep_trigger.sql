-- 063b: push sweep trigger + debounce claim (follows 063)
-- Every notifications INSERT fires notify-sweep (pg_net → edge function,
-- best-effort, non-blocking). Concurrency guard: atomic debounce claim row
-- (advisory locks are session-scoped and unreliable across PostgREST calls).

create table if not exists public.notify_sweep_state (
    id integer primary key default 1 check (id = 1),
    last_run timestamptz not null default '-infinity'::timestamptz
);

insert into public.notify_sweep_state (id) values (1)
    on conflict (id) do nothing;

revoke all on public.notify_sweep_state from public, anon, authenticated;

create or replace function public.trg_notify_push_sweep()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'net', 'extensions'
as $$
begin
    begin
        perform net.http_post(
            url := 'https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/notify-sweep',
            headers := '{"Content-Type": "application/json"}'::jsonb,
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
