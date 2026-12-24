-- 228: ratings/tips are written by submit_delivery_feedback only (row 38).
--
-- The RPC validates that the caller owns the order and that it is delivered
-- (022). But the tables also carried permissive direct-INSERT policies
-- (WITH CHECK auth.uid() = customer_id only), so via PostgREST a customer
-- could:
--   * insert a store_ratings row for ANY shop using their own undelivered
--     order as the order_id, and
--   * insert a rider_ratings row on a STRANGER's order — UNIQUE(order_id)
--     then blocked the real customer's rating ("already_rated").
-- The app only reads these tables directly and submits through the RPC
-- (RatingTipScreen), so direct writes are revoked: INSERT on all three
-- rating tables and UPDATE on rider_ratings. The SECURITY DEFINER RPC
-- (owner postgres) is unaffected.

revoke insert on public.rider_ratings from authenticated;
revoke insert on public.rider_tips from authenticated;
revoke insert on public.store_ratings from authenticated;
revoke update on public.rider_ratings from authenticated;

drop policy if exists rr_insert_own on public.rider_ratings;
drop policy if exists rr_update_own on public.rider_ratings;
drop policy if exists rt_insert_own on public.rider_tips;
drop policy if exists sr_insert_own on public.store_ratings;
