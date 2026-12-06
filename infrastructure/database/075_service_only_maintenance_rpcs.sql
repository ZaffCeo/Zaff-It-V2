-- ════════════════════════════════════════════════════════════════════════════
-- 075 — maintenance RPCs are callable by every signed-in user (audit 2026-12-06)
-- ════════════════════════════════════════════════════════════════════════════
--
-- FINDING
--
--   065_anon_write_lockdown locked the money/dispatch RPCs down to
--   `service_role` — but "locked down" there meant revoking ANON. Every one of
--   them still carries `authenticated=X/postgres` in its live ACL, so any
--   signed-in customer can call them straight through PostgREST:
--
--     POST /rest/v1/rpc/escalate_stale_delivery_tasks   {}
--     POST /rest/v1/rpc/build_seller_settlements        {}
--     POST /rest/v1/rpc/settle_delivered_order_inventory { "p_order_id": "…" }
--
--   All three are SECURITY DEFINER and NONE of them checks who is calling (no
--   auth.uid(), no is_admin(), no role test). They are maintenance routines
--   written to be driven by pg_cron as the service role. Measured live
--   2026-12-06 — `has_function_privilege('authenticated', …, 'EXECUTE')` was
--   TRUE for all three.
--
-- WHY IT MATTERS
--
--   * escalate_stale_delivery_tasks() — 065's own header describes it: it
--     *raises rider payouts* (`rider_payout_paise + 500`) and widens the search
--     radius every time it runs. 065 removed the anonymous path and left the
--     signed-in one, so a free account in a loop inflates payouts and corrupts
--     dispatch state for every unassigned task.
--
--   * build_seller_settlements() — builds and writes settlement batches. A
--     caller-timed run creates settlements against unfinished orders.
--
--   * settle_delivered_order_inventory(uuid) — settles ANY order id it is
--     handed, with no ownership check. This is the inventory/ledger write for a
--     delivered order; it is meant to fire from the delivery trigger.
--
--   Also revoked, same reasoning, lower stakes (read-only, no guard, expose
--   commercial data): get_dark_store_readiness_metrics and
--   rider_has_overdue_cod. Anything the app legitimately calls from a
--   signed-in session keeps its grant — see "NOT REVOKED" below.
--
-- ROOT CAUSE — and why 065 did not catch it
--
--   065's revoke loop ended with `GRANT EXECUTE … TO service_role` (plus
--   `authenticated` for create_checkout_order). That should have removed
--   `authenticated`. It did not, because the loop only matched a hand-picked
--   list of function names, and the ACL line for these three shows the grant
--   surviving a `REVOKE … FROM PUBLIC, anon`: the privilege was granted to
--   `authenticated` explicitly by a LATER migration that re-created the
--   function (see 021 for settle_delivered_order_inventory: REVOKE at line 25,
--   CREATE OR REPLACE at line 29 — the replace resets the ACL).
--
--   That is the real lesson: `CREATE OR REPLACE FUNCTION` does not preserve an
--   ACL. Every re-creation silently restores the DEFAULT privileges, which in
--   this project give EXECUTE to anon, authenticated and service_role. Revoke
--   AFTER the last replace, never before. check-db-invariants.mjs now fails a
--   migration that gets this ordering wrong.
--
-- NOT REVOKED (deliberately)
--
--   The RLS predicate functions (is_admin, has_role, is_merchant_owner_of_store,
--   is_rider_for_order), the guest catalogue RPCs (search_products,
--   get_store_catalogue, get_active_flash_sales), and the ad-read RPCs the home
--   screen calls (get_home_banner_ads, get_sponsored_search,
--   get_sponsored_stores) are read-only or self-guarding and are part of a
--   normal signed-in request.
--
-- ROLLBACK: GRANT EXECUTE ON FUNCTION public.<name> TO authenticated;
-- SAFETY: idempotent, no data change, no policy change, no body change.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE v_affected INT;
BEGIN
  SELECT count(*) INTO v_affected
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef
    AND p.prorettype <> 'trigger'::regtype
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND NOT (
      p.prosrc ILIKE '%auth.uid%' OR p.prosrc ILIKE '%auth.role%'
      OR p.prosrc ILIKE '%is_admin%' OR p.prosrc ILIKE '%has_role%'
      OR p.prosrc ILIKE '%is_merchant_owner_of_store%'
      OR p.prosrc ILIKE '%is_rider_for_order%'
      OR p.prosrc ILIKE '%service_role%'
    );
  RAISE NOTICE '075: % SECURITY DEFINER functions had unguarded authenticated EXECUTE', v_affected;
END $$;

-- 1. Dispatch / payouts. 065 called this out and then left the signed-in door.
REVOKE EXECUTE ON FUNCTION public.escalate_stale_delivery_tasks() FROM PUBLIC, anon, authenticated;

-- 2. Money: settlement batches.
REVOKE EXECUTE ON FUNCTION public.build_seller_settlements() FROM PUBLIC, anon, authenticated;

-- 3. Inventory/ledger write for an arbitrary order id.
REVOKE EXECUTE ON FUNCTION public.settle_delivered_order_inventory(uuid) FROM PUBLIC, anon, authenticated;

-- 4. Read-only but commercial / personal: no guard, not part of an app request.
REVOKE EXECUTE ON FUNCTION public.get_dark_store_readiness_metrics() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rider_has_overdue_cod(uuid) FROM PUBLIC, anon, authenticated;

-- get_ad_pricing() was in this list on the first run and had to be reverted the
-- same minute: `apps/mobile/src/screens/merchant/MerchantAdsScreen.tsx` calls it
-- from a Promise.all to render the "Today rates (admin-controlled)" card. It is
-- read-only pricing the ads screen legitimately needs, so it keeps
-- `authenticated`. Anon stays off.
-- The lesson is in check-db-invariants.mjs now: a REVOKE that names a function
-- the app calls with `.rpc()` fails the build unless it is listed there.

-- Keep the service role able to run all of them (pg_cron and edge functions).
GRANT EXECUTE ON FUNCTION public.escalate_stale_delivery_tasks() TO service_role;
GRANT EXECUTE ON FUNCTION public.build_seller_settlements() TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_delivered_order_inventory(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_dark_store_readiness_metrics() TO service_role;
GRANT EXECUTE ON FUNCTION public.rider_has_overdue_cod(uuid) TO service_role;

COMMIT;

-- Verify (expect 0 rows):
--   SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public'
--     AND p.proname IN ('escalate_stale_delivery_tasks','build_seller_settlements',
--                       'settle_delivered_order_inventory','rider_has_overdue_cod',
--                       'get_dark_store_readiness_metrics','get_ad_pricing')
--     AND (has_function_privilege('anon', p.oid, 'EXECUTE')
--       OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
--
-- Verify the cron jobs still work (they run as postgres/service_role, expect true):
--   SELECT has_function_privilege('service_role', 'public.escalate_stale_delivery_tasks()', 'EXECUTE');
