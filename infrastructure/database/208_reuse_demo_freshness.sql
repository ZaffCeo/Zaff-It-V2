-- ============================================================================
-- 208_reuse_demo_freshness.sql — the demo shelf does not expire
-- ============================================================================
-- WHAT THIS FILE IS FOR
--   The 48-hour rule (179) exists so a real listing nobody re-confirms stops
--   being offered — the chair sold in March must not show up in November. It
--   is applied twice: `reuse_pause_stale_listings()` server-side, and a
--   `.gte('confirmed_at', …)` read filter in `ReuseRail` on the client.
--
--   Both copies treat the platform's own sample stock (192, `is_demo`) like a
--   seller who stopped answering. Nobody re-confirms demo rows — there is no
--   seller behind them — so on 19 Dec 2026, two days after the seed went in,
--   every demo listing fell outside its own window and the home rail vanished
--   under the ReUse banner with no error anywhere.
--
--   So: the pause sweep now skips `is_demo`, and the existing demo rows are
--   re-confirmed here. The client half of the fix (the JS filter that exempts
--   `is_demo`) ships with the app in the same release.
--
--   Organic listings are untouched: same 48-hour rule, same tap, same sweep.
--
-- ROLLBACK:
--   CREATE OR REPLACE the function back to 179's body (drop `and not is_demo`
--   from the WHERE clause). The confirmed_at refresh needs no rollback: it is
--   the same "still available" signal the next re-confirm would send.
-- ============================================================================

create or replace function public.reuse_pause_stale_listings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  paused integer;
begin
  update public.reuse_listings
  set status = 'paused', updated_at = now()
  where status = 'active'
    and not is_demo
    and confirmed_at < now() - interval '48 hours';
  get diagnostics paused = row_count;
  return paused;
end;
$$;

revoke all on function public.reuse_pause_stale_listings() from public, anon, authenticated;

-- Re-confirm the existing demo shelf now, so the rail is back the moment this
-- applies (the same refresh ran as a one-off on live on 2026-12-21).
update public.reuse_listings
set confirmed_at = now(), updated_at = now()
where is_demo
  and status = 'active';
