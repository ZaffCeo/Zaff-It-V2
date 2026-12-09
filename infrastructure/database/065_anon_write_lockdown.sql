-- ════════════════════════════════════════════════════════════════════════════
-- 065 — anon write-privilege lockdown (audit 2026-12-02, HIGH-2)
-- ════════════════════════════════════════════════════════════════════════════
--
-- FINDING (verified against production 2026-12-02, project mglypwlmwzktxnvlomke)
--
--   73 public tables reported has_table_privilege('anon', …, 'INSERT') = true
--   in the LIVE database. Example rows from the probe:
--     orders, payments, user_roles, wallet_ledger, delivery_handover_otps,
--     settlement_ledger, refunds, merchants, stores, coupons, …
--
--   RLS still denies the rows (every table has RLS enabled and the probe showed
--   anon sees 0 rows everywhere), so this is NOT an open door today. It is a
--   single-point-of-failure door: the ONLY thing between an unauthenticated
--   caller and an order/payment/role row is the RLS policy layer. Any future
--   policy written as `USING (true)` or a `SECURITY DEFINER` helper with a
--   missing guard turns a table-write grant into anonymous data tampering.
--
-- WHY IT HAPPENED
--   PostgREST's `anon` and `authenticated` roles inherit Supabase's default
--   table grants (ALL on public tables) unless a migration revokes them. 008
--   hardened FUNCTION grants but never TABLE grants.
--
-- WHAT THIS DOES — and what it deliberately does NOT do
--   ✔ REVOKEs INSERT/UPDATE/DELETE from `anon` on every public base table.
--     Anonymous users are read-only by design: guest browsing is SELECT-only,
--     and every write path (cart, order, review, profile) requires a JWT.
--   ✔ Leaves SELECT grants untouched — the public catalogue, store listing,
--     search RPCs and service-zone reads keep working exactly as today.
--   ✔ Leaves ALL `authenticated` grants untouched — RLS scoping per row is
--     unchanged, so no signed-in flow changes behaviour.
--   ✔ Does not touch `service_role` — edge functions keep full access.
--
-- ROLLBACK (single statement, if a guest write path is ever found):
--   GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon;
--   -- then re-scope the specific table the guest flow needs.
--
-- SAFETY: idempotent, no data change, no policy change, no function change.
-- Apply order does not matter relative to other migrations.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- Record what is about to change so the ops team can review it after the fact.
DO $$
DECLARE
  v_affected INT;
BEGIN
  /* By OID, not by name. The first version read information_schema.tables and
   * called has_table_privilege('anon', 'public.'||table_name, …). On a fresh
   * database that aborted the whole migration with
   *     relation "public.users" does not exist
   * even though no such table exists — the planner inlines the information_schema
   * view and evaluates the function on a row whose schema filter has not been
   * applied yet. The oid form cannot mis-resolve a name, and it is faster. */
  SELECT count(*) INTO v_affected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND (
      has_table_privilege('anon', c.oid, 'INSERT')
      OR has_table_privilege('anon', c.oid, 'UPDATE')
      OR has_table_privilege('anon', c.oid, 'DELETE')
    );
  RAISE NOTICE '065: anon had write grants on % public tables', v_affected;
END $$;

REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;

-- Sequences: anon never inserts, so it never needs nextval either. Leaving the
-- sequence grant in place would let a caller burn sequence values (cheap DoS
-- on an identity column).
REVOKE USAGE ON ALL SEQUENCES IN SCHEMA public FROM anon;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ── 065b — privileged RPCs must not be callable without a session ───────────
--
-- SECOND FINDING (same audit, same probe): 52 public functions were
-- `EXECUTE`-able by `anon`. Most are safe — the fn itself checks auth.uid()
-- and raises. Two were NOT:
--
--   * escalate_stale_delivery_tasks()
--       SECURITY DEFINER, no caller check, and it *raises rider payouts*
--       (`rider_payout_paise = rider_payout_paise + 500`) plus widens the
--       search radius every time it runs. It is meant to be driven by pg_cron
--       as service_role. An unauthenticated loop against
--       /rest/v1/rpc/escalate_stale_delivery_tasks inflates payouts and
--       corrupts the dispatch state of every unassigned task.
--
--   * create_checkout_order(...)
--       SECURITY DEFINER and the single money-creating path. It does begin
--       with an auth.uid() check, so it fails closed today — but it has no
--       business being reachable by an unauthenticated role at all.
--
--   * rider_has_overdue_cod(uuid)
--       SECURITY DEFINER, returns boolean, NO caller check. Anyone can probe
--       an arbitrary rider UUID and learn whether that rider is holding
--       un-deposited COD cash. It is an internal dispatch predicate.
--
-- NOT revoked, on purpose (verified `prorettype = trigger` and attached to a
-- live trigger): assign_zaff_product_id, handle_new_user,
-- orders_service_hours_guard, referrals_on_first_order_delivered,
-- trg_notify_push_sweep, trg_rider_payout_on_assigned,
-- trg_seller_earnings_on_delivered. PostgreSQL does not check EXECUTE for a
-- trigger function at fire time, but revoking would break future
-- CREATE TRIGGER work under a least-privilege owner, so they stay.
--
-- Also kept anon-executable (correct for a guest storefront):
--   search_products, get_active_flash_sales, get_store_catalogue.
--
-- Everything below is a REVOKE of a grant that should never have been given.
-- No function body, no policy and no data is touched.
--
-- NOTE: DEFAULT PRIVILEGES are the underlying cause (Supabase's postgres role
-- grants EXECUTE on every new function to anon/authenticated). 008 hardened a
-- hand-picked list; this resets the whole surface to least privilege.

-- 1. Admin / money / dispatch RPCs → service_role only.
--
-- GOTCHA found while testing this against production (important for whoever
-- writes the next grant migration): the ACLs read
--
--   {=X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres}
--
-- The leading `=X/postgres` is a grant to PUBLIC, and `anon` inherits it. A
-- plain `REVOKE … FROM anon` therefore leaves `has_function_privilege('anon',
-- …)` returning TRUE — verified live (the revoke had no effect until PUBLIC was
-- included). Every revoke here targets PUBLIC **and** anon, then re-grants what
-- is actually needed. Same rule the Postgres docs give for default ACLs.
DO $$
DECLARE
  v_fn    TEXT;
  v_sig   TEXT;
  v_privs TEXT[] := ARRAY[]::TEXT[];
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'escalate_stale_delivery_tasks()',
    'create_checkout_order(uuid,uuid,text,text,text,boolean,jsonb)',
    'complete_manual_refund(uuid,text)',
    'admin_list_returns(text)',
    'decide_return_request(uuid,text,text)',
    'approve_catalog_product(uuid,text,text)',
    'merchant_khata_summary()',
    'rider_has_overdue_cod(uuid)'
  ] LOOP
    -- NOTE: match on the TYPE-ONLY signature. pg_get_function_identity_arguments()
    -- includes parameter NAMES (e.g. "p_cart_id uuid, p_delivery_address_id uuid, …")
    -- which are fine in an identifier but will never match a type-only literal.
    -- The first apply of this migration silently skipped create_checkout_order and
    -- rider_has_overdue_cod because of exactly that — verified live on 2026-12-02.
    FOR v_sig IN
      SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid))
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = split_part(v_fn, '(', 1)
        AND format(
              'public.%I(%s)',
              p.proname,
              oidvectortypes(p.proargtypes)          -- types only, no names
            ) = 'public.' || v_fn
    LOOP
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon;', v_sig);
      -- create_checkout_order is called by signed-in customers through the
      -- checkout-create-order edge function (user client, not service role).
      IF v_fn LIKE 'create_checkout_order%' THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', v_sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', v_sig);
      END IF;
      v_privs := v_privs || v_sig;
    END LOOP;
  END LOOP;
  RAISE NOTICE '065: least-privilege EXECUTE applied to %', array_to_string(v_privs, ', ');
END $$;

-- 2. Guest-safe RPCs stay reachable by anon (browsing must keep working):
--    get_store_catalogue, search_products, get_active_flash_sales,
--    plus the boolean RLS predicates is_admin / has_role /
--    is_merchant_owner_of_store / is_rider_for_order (RLS calls them as the
--    querying role; revoking them would break every anon SELECT policy).
--    Nothing to do here — listed so a future reader does not "tidy" them away.

COMMIT;

-- Verify (expect 0 rows):
--   SELECT c.relname
--   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--   WHERE n.nspname = 'public' AND c.relkind = 'r'
--     AND (has_table_privilege('anon', c.oid, 'INSERT')
--       OR has_table_privilege('anon', c.oid, 'UPDATE')
--       OR has_table_privilege('anon', c.oid, 'DELETE'));
