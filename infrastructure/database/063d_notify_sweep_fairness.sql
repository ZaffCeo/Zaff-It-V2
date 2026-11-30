-- 063d: sweep fairness + send exclusivity (CR round-2, PR #81)
--
--   M-fairness: notifications.push_last_attempt_at — v4 selection orders
--     never-attempted rows first, so repeatedly-rejected rows cannot
--     monopolize sweeps; failed rows fall back behind fresh ones.
--   m-exclusivity: notification_dispatches.status ('in_flight' before the
--     provider call, 'accepted' on ok ticket) — overlapping sweeps exclude
--     in-flight pairs, so a slow sweep can't double-send; stale in_flight
--     (>2 min, crashed sweep) is reclaimable.
--   m-authz: notify_sweep_kick() loses PUBLIC EXECUTE (CWE-862) — cron runs
--     it as the function owner.

alter table public.notifications
    add column if not exists push_last_attempt_at timestamptz;

alter table public.notification_dispatches
    add column if not exists status text not null default 'accepted';

revoke execute on function public.notify_sweep_kick() from public, anon, authenticated;
