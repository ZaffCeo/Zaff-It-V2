-- 236: trigger functions are not endpoints (row 49 follow-up).
--
-- catalogue_master_barcode_source (196) was created with the default PUBLIC
-- EXECUTE. A trigger function does nothing useful when called directly, but
-- the security-hardening suite (correctly) requires zero trigger functions
-- executable by anon — an exposed function is an endpoint waiting for a
-- creative caller. Revoke from public/anon/authenticated; triggers invoke
-- the function as the table owner regardless of the caller's EXECUTE grant.

revoke all on function public.catalogue_master_barcode_source() from public, anon, authenticated;
