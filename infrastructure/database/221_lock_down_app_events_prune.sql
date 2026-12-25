-- 221: app_events_prune is service-role only (row 26, 2026-12-22 scan).
--
-- 185 created the function and revoked FROM PUBLIC only. Supabase's default
-- ACL grants EXECUTE to anon and authenticated explicitly, so an
-- unauthenticated caller could still invoke it and delete every app event
-- older than a day. Revoke from both API roles; pg_cron (186) runs as the
-- owner and is unaffected, as is the service role.

revoke all on function public.app_events_prune(int) from public, anon, authenticated;
grant execute on function public.app_events_prune(int) to service_role;
