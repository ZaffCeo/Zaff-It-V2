-- 235: deprecate place_order — the second, unused checkout (audit D1/S4).
--
-- place_order (124) prices by its own rules: no handling fee, no wallet, no
-- coupon, a different delivery rule, and none of create_checkout_order's
-- zone/min-order/closed-store/inactive-product guards. It stayed EXECUTE-safe
-- for every authenticated user while the live checkout moved to
-- create_checkout_order (139+) — a reachable second checkout that charges
-- differently from everything the customer was shown.
--
-- Zero-caller check before revoking (2026-12-22): no app screen imports
-- core/api/orders.placeOrder (the file and its placeOrderResult helper are
-- deleted with this migration), CartCheckoutScreen goes through
-- placeOrderFlow → checkout-create-order, and Zaffy's place_order PROPOSAL
-- executes create_checkout_order, never this RPC. The function body stays in
-- place (rollback is a re-GRANT, below) but no client role can call it.
--
-- apply with: psql "$DATABASE_URL" -f 235_deprecate_place_order.sql
-- rollback:   grant execute on function public.place_order(uuid, jsonb, jsonb, text, text) to authenticated;

revoke all on function public.place_order(uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
