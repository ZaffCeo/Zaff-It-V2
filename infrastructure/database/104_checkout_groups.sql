-- ============================================================================
-- 104 — A checkout can be several orders: the group that joins them
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- The product rule changed: a customer may put the godown's produce, the
-- kirana's milk and the electronics shop's charger in one basket, and the app
-- must not answer with "one store per order". The platform decides how the
-- basket is fulfilled — one rider sweeping the pickups, or a delivery per shop —
-- and the customer sees one checkout, one payment, one group of orders to track.
--
-- `orders` already carries exactly one `store_id` (001_initial_schema.sql), and
-- that is correct: an order is what one shop packs and one rider carries. What
-- was missing is the row above it that says "these three orders are one
-- purchase". That is `checkout_groups`.
--
-- WHAT THIS MIGRATION DOES NOT DO
-- -------------------------------
--   * No change to `orders` beyond one nullable column and an index, so every
--     existing order stays valid and reads exactly as it does today.
--   * No money logic. Prices, fees and totals still come from `cart-preview`
--     and `checkout-create-order` per order; the group only adds the link and
--     the plan the platform chose.
--   * No backfill. Historic orders pre-date the concept and are their own group
--     of one (NULL means "single-order checkout").
--
-- The plan itself (mode, pickup order, caveats) is produced by
-- `apps/mobile/src/features/cart/multiStorePlan.ts` today and moves into
-- `cart-preview` next; `mode` here records which one the platform executed, so a
-- support conversation has an answer.

CREATE TABLE IF NOT EXISTS public.checkout_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    /*
     * 'single_rider_route' — one rider collects from every shop in the group.
     * 'split_delivery'     — each shop's order gets its own rider.
     * 'single_store'       — the ordinary case, kept explicit so reports do not
     *                        have to infer it from a NULL.
     */
    mode TEXT NOT NULL CHECK (mode IN ('single_rider_route', 'split_delivery', 'single_store')),
    store_count INTEGER NOT NULL DEFAULT 1 CHECK (store_count >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.checkout_groups IS
  'One customer purchase that may span several stores; each store''s pack is a row in public.orders.';

ALTER TABLE public.checkout_groups ENABLE ROW LEVEL SECURITY;

/* A customer may read their own checkouts; the group is a receipt-shaped object,
   never a negotiation. Writes come from the service role inside checkout, which
   bypasses RLS. */
CREATE POLICY checkout_groups_select_own ON public.checkout_groups
    FOR SELECT USING (customer_id = auth.uid());

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS checkout_group_id UUID
        REFERENCES public.checkout_groups(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.orders.checkout_group_id IS
  'Set when the order is part of a multi-store checkout; NULL for a single-store order.';

CREATE INDEX IF NOT EXISTS orders_checkout_group_id_idx
    ON public.orders (checkout_group_id)
    WHERE checkout_group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS checkout_groups_customer_id_idx
    ON public.checkout_groups (customer_id, created_at DESC);

/* Supabase's default privileges hand anon and authenticated ALL on every new
   table in `public`. Take it back, then grant exactly what the policy above
   allows: a customer reading their own checkout. Writes stay with the service
   role inside checkout. */
REVOKE ALL ON public.checkout_groups FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.checkout_groups TO authenticated;
