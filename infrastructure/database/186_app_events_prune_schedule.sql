-- 186 — schedule the log's own retention
--
-- 185 created `app_events_prune(30)` and deliberately left the schedule to this file:
-- a table that grows and has no sweeper is a disk bill with a delay. Daily at 03:20
-- IST (21:50 UTC) so it never runs during the dinner peak.
--
-- Guarded so the migration is re-runnable, and so a project without pg_cron (local,
-- CI) does not fail on it: the table and the function still exist, only the schedule
-- is skipped.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('app_events_prune_daily')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'app_events_prune_daily');

    PERFORM cron.schedule(
      'app_events_prune_daily',
      '50 21 * * *',
      $cron$SELECT public.app_events_prune(30);$cron$
    );
  ELSE
    RAISE NOTICE '186: pg_cron not installed — app_events_prune(30) left unscheduled';
  END IF;
END
$$;
