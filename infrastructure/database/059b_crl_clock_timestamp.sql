-- 059b: admissions must be timestamped at lock-admission time, not txn start.
-- now() = txn start: requests queued on the advisory lock record stale
-- timestamps, letting > p_max admissions inside one window (bounded by lock
-- wait). clock_timestamp() after the lock fixes cutoff + insert.
-- 059: check_rate_limit lockdown (CR security findings on PR #72)
-- CWE-799: authenticated callers could wipe GLOBAL rate-limit history via a
-- caller-chosen p_window_sec GC (also nukes zaffid/ad_event/zaffy keys).
-- CWE-362: count+insert not serialized — concurrent calls could exceed p_max.
--
-- Fix: (1) EXECUTE revoked from authenticated — every caller is an edge fn
-- using the service key; server-side windows live in fn code. (2) GC now
-- scoped to THIS key only. (3) per-key advisory xact lock serialises count
-- + insert (same pattern as 009/025 wallet RPCs).
create or replace function public.check_rate_limit(
    p_key         text,
    p_max         integer,
    p_window_sec  integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_cnt integer;
    v_now timestamptz;
begin
    if p_key is null or p_key !~ '^[a-zA-Z0-9:_-]{1,120}$' then
        return false;
    end if;
    if p_max is null or p_max < 1 or p_max > 10000
       or p_window_sec is null or p_window_sec < 1 or p_window_sec > 86400 then
        return false;
    end if;

    -- serialize count+insert per key (CWE-362)
    perform pg_advisory_xact_lock(hashtextextended(p_key, 901));
    v_now := clock_timestamp();

    -- GC: only THIS key's rows, older than ITS window (CWE-799: no more
    -- cross-key history wipes; windows are defined in trusted edge-fn code)
    delete from public.rate_limit_events
    where key = p_key
      and window_start < v_now - make_interval(secs => p_window_sec);

    select count(*) into v_cnt
    from public.rate_limit_events
    where key = p_key;

    if v_cnt >= p_max then
        return false;
    end if;

    insert into public.rate_limit_events (key, window_start)
    values (p_key, v_now);

    return true;
end;
$function$;

revoke execute on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
