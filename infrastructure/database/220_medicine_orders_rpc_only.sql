-- 220: medicine orders are created by the RPC only (row 25, 2026-12-22 scan).
--
-- 069 left a permissive INSERT policy on medicine_orders
-- (`medicine_orders_own_insert`, WITH CHECK customer_id = auth.uid() only), so
-- a signed-in customer could insert a medicine order directly with
-- total_paise = 0, payment_status = 'paid' and prescription_verified = true.
-- The app never inserts this table directly: MedicineScreen calls
-- create_medicine_order(), which prices from the rate card server-side.
-- Drop the policy and the table grant so the RPC is the only writer, exactly
-- as the 069 comment intended for UPDATE ("status moves through
-- set_medicine_status").
--
-- Also re-assert EXTAUDIT-5 from 060: 073's blanket
-- `GRANT ... ON ALL TABLES ... TO authenticated` silently restored INSERT on
-- verification_requests, letting anyone forge a verification row instead of
-- going through submit_verification_request().

drop policy if exists medicine_orders_own_insert on public.medicine_orders;
revoke insert on public.medicine_orders from authenticated;
revoke insert on public.medicine_order_items from authenticated;

revoke insert on public.verification_requests from authenticated;
