-- 063: push notification infrastructure (backlog #10, Wave 26)
-- device_tokens: per-user Expo push token registry (Expo push service delivers
-- via FCM/APNs transport; no Firebase project/keys of our own). RLS: own rows
-- only. notifications.push_dispatched_at: idempotent push-dispatch marker.

create table if not exists public.device_tokens (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    expo_push_token text not null unique,
    platform text not null default 'android' check (platform in ('android', 'ios', 'web')),
    app_version text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_device_tokens_user on public.device_tokens (user_id);

alter table public.device_tokens enable row level security;

drop policy if exists device_tokens_select_own on public.device_tokens;
create policy device_tokens_select_own on public.device_tokens
    for select to authenticated
    using (user_id = auth.uid() or public.is_admin());

drop policy if exists device_tokens_insert_own on public.device_tokens;
create policy device_tokens_insert_own on public.device_tokens
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists device_tokens_update_own on public.device_tokens;
create policy device_tokens_update_own on public.device_tokens
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists device_tokens_delete_own on public.device_tokens;
create policy device_tokens_delete_own on public.device_tokens
    for delete to authenticated
    using (user_id = auth.uid());

-- push dispatch idempotency marker on notifications
alter table public.notifications
    add column if not exists push_dispatched_at timestamptz;

create index if not exists idx_notifications_user_created
    on public.notifications (user_id, created_at desc);
