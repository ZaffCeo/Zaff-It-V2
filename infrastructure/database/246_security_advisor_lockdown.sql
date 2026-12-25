-- 246_security_advisor_lockdown.sql
--
-- Close the live database posture & Security Advisor findings without changing
-- `public.store_reliability` (which is intentionally `security_invoker = false`
-- and tested as such in `zscfe-p0-reliability.test.ts`):
--   1. Revoke default PUBLIC / anon / authenticated EXECUTE from trigger
--      functions so `security_posture().trigger_functions_exposed_to_anon` = 0.
--   2. Strip stray `anon` EXECUTE from `admin_catalogue_decide`,
--      `approve_catalog_products`, and `apply_master_catalogue`.
--   3. Pin explicit `search_path` on all 17 functions flagged for mutable
--      `search_path`.

begin;

-- 1. Trigger functions are never PostgREST RPC endpoints.
revoke all on function public.media_assets_stamp() from public, anon, authenticated;
revoke all on function public.trg_credit_note_on_refund() from public, anon, authenticated;
revoke all on function public.trg_finance_on_cod() from public, anon, authenticated;
revoke all on function public.trg_finance_on_payment() from public, anon, authenticated;
revoke all on function public.trg_finance_on_payout() from public, anon, authenticated;
revoke all on function public.trg_finance_on_refund() from public, anon, authenticated;
revoke all on function public.trg_finance_on_settlement_ledger() from public, anon, authenticated;
revoke all on function public.trg_invoice_on_placed() from public, anon, authenticated;
revoke all on function public.trg_risk_on_beneficiary_change() from public, anon, authenticated;
revoke all on function public.trg_risk_on_coupon_order() from public, anon, authenticated;
revoke all on function public.trg_risk_on_payment_failure() from public, anon, authenticated;
revoke all on function public.trg_risk_on_payout_request() from public, anon, authenticated;
revoke all on function public.trg_risk_on_refund() from public, anon, authenticated;

-- PostGIS trigger functions from 167/168 (present on Supabase prod, skipped in pglite).
do $$
begin
  if to_regprocedure('public.sync_store_geo()') is not null then
    revoke all on function public.sync_store_geo() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.sync_zone_area()') is not null then
    revoke all on function public.sync_zone_area() from public, anon, authenticated;
  end if;
end
$$;

-- 2. Admin / ops catalog functions: strip `anon` (which inherited default EXECUTE).
revoke all on function public.admin_catalogue_decide(uuid[], text) from public, anon, authenticated;
grant execute on function public.admin_catalogue_decide(uuid[], text) to authenticated;

revoke all on function public.approve_catalog_products(uuid[], text, text) from public, anon, authenticated;
grant execute on function public.approve_catalog_products(uuid[], text, text) to authenticated;

revoke all on function public.apply_master_catalogue(uuid, text[]) from public, anon, authenticated;
grant execute on function public.apply_master_catalogue(uuid, text[]) to service_role;

-- 3. Pin `search_path` on all 17 functions flagged for mutable `search_path`.
alter function public.set_updated_at_utc() set search_path = public, pg_temp;
alter function public.shield_rto_party(text) set search_path = public, pg_temp;
alter function public.shield_rto_is_reschedulable(text) set search_path = public, pg_temp;
alter function public.shield_rto_counts_against_customer(text) set search_path = public, pg_temp;
alter function public.shield_otp_hash(uuid, text) set search_path = public, extensions, pg_temp;
alter function public.shield_safe_delivered_at() set search_path = public, pg_temp;
alter function public.seller_free_sku_limit() set search_path = public, pg_temp;
alter function public.safe_uuid(text) set search_path = public, pg_temp;
alter function public.order_notification_text(text, text, integer, text) set search_path = public, pg_temp;
alter function public.reuse_notification_body(text, text, integer) set search_path = public, pg_temp;
alter function public.media_retention_expiry(text, timestamp with time zone) set search_path = public, pg_temp;
alter function public.assert_payment_allocations_balance() set search_path = public, pg_temp;
alter function public.assert_fulfillment_item_fits() set search_path = public, pg_temp;
alter function public.delivery_fee_for_cart(integer) set search_path = public, pg_temp;
alter function public.gst_line_tax_paise(integer, integer, boolean) set search_path = public, pg_temp;
alter function public.finance_fy(timestamp with time zone) set search_path = public, pg_temp;
alter function public.rider_arrival_text(text, text) set search_path = public, pg_temp;

commit;
