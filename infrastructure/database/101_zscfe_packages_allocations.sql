-- ============================================================================
-- 101_zscfe_packages_allocations.sql — packages, batches, money allocation,
-- dispatch records, cancellation taxonomy
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- The multi-seller brief (docs/ZSDE-PHASE0-AUDIT.md, docs/ZSCFE-MAPPING.md) names
-- four things the schema cannot express today:
--
--   1. **A package.** `delivery_tasks` is one order → one rider → one trip. There
--      is no row that means "this parcel", so "1 of 2 packages delivered", per
--      package ETAs and partial cancellation have nothing to sit on.
--   2. **A batch.** One rider trip carrying packages from several orders was
--      unimaginable, because a trip *was* an order.
--   3. **A money split.** `payments` maps one row to one `orders` row. A parent
--      payment that must be split across seller sub-orders, fees, tax and
--      discounts has nowhere to put the split, so partial refunds cannot be
--      correct.
--   4. **A dispatch record.** The engine has to answer "why this rider, in this
--      order, at what cost" months later. Recomputing that from current state is
--      not an audit trail; it is a different answer.
--
-- ── WHAT THIS FILE DELIBERATELY DOES *NOT* CREATE ───────────────────────────
-- The brief's Phase-11 list overlaps the existing schema and creating it again
-- would fork identity or money. Every one of these is a comment, not a table:
--
--   seller_offers   → public.store_products is the seller's offer already
--   seller_orders   → public.orders with parent_order_id (indexed since 009)
--   order_events    → public.shield_order_events
--   cod_collections → public.shield_cod_collections (+ rider_cod_deposits)
--   seller_ledger   → public.settlement_ledger + seller_settlements
--   riders          → public.profiles (role) + rider_duty_state
--   seller_profiles → public.merchants + stores
--
-- A test (apps/mobile/__tests__/zscfe-p0-schema.test.ts) reads this file and fails
-- if any of those names ever appear as a `create table`.
--
-- ── WHAT IS STILL MISSING ON PURPOSE ────────────────────────────────────────
-- No behaviour change: nothing reads these tables yet. No `create_checkout_order`
-- rewrite, no cart change, no RPC that assigns a rider. Those are P1–P4, each its
-- own PR with its own tests, because a schema change and a money-path change in
-- one commit is unreviewable.
--
-- Idempotent: `if not exists` everywhere, policies and triggers guarded by
-- catalog checks, seeds `on conflict do nothing`. Safe to re-run.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Cancellation taxonomy
-- ---------------------------------------------------------------------------
-- `orders.cancellation_reason` is free text today, which means every report over
-- it is a `like` pattern and every refund decision is a human judgement. This is
-- the list of reasons, who may use them, and whether the reason is required.
CREATE TABLE IF NOT EXISTS public.cancellation_reasons (
    code           TEXT PRIMARY KEY,
    actor          TEXT NOT NULL CHECK (actor IN ('customer', 'seller', 'rider', 'system')),
    label          TEXT NOT NULL,
    label_hi       TEXT,
    -- A free-text note is mandatory for reasons where the code alone is not an
    -- explanation ("other", "quality issue"): the customer and the seller both
    -- need to know what actually happened.
    requires_note  BOOLEAN NOT NULL DEFAULT false,
    -- Whether cancelling for this reason can produce a refund. A rider marking
    -- "customer unreachable" refunds nothing; a seller marking "out of stock" does.
    affects_refund BOOLEAN NOT NULL DEFAULT true,
    sort_order     INTEGER NOT NULL DEFAULT 100,
    is_active      BOOLEAN NOT NULL DEFAULT true,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT cancellation_reasons_code_shape CHECK (code ~ '^[a-z0-9_]{3,48}$'),
    CONSTRAINT cancellation_reasons_label_shape CHECK (char_length(label) BETWEEN 2 AND 80)
);

INSERT INTO public.cancellation_reasons (code, actor, label, label_hi, requires_note, affects_refund, sort_order) VALUES
    ('customer_changed_mind',  'customer', 'Changed my mind',            'मन बदल गया',              false, true,  10),
    ('customer_wrong_address', 'customer', 'Wrong or incomplete address','गलत या अधूरा पता',          false, false, 20),
    ('customer_ordered_by_mistake', 'customer', 'Ordered by mistake',    'गलती से ऑर्डर हो गया',      false, true,  30),
    ('customer_other',         'customer', 'Other reason',               'कोई और कारण',              true,  true,  40),
    ('seller_out_of_stock',    'seller',   'Out of stock',               'स्टॉक खत्म',               false, true,  50),
    ('seller_price_changed',   'seller',   'Price changed',              'दाम बदल गया',              false, true,  60),
    ('seller_cannot_deliver',  'seller',   'Cannot deliver to this area', 'इस इलाके में डिलीवरी नहीं', false, true,  70),
    ('seller_quality_issue',   'seller',   'Quality issue',              'गुणवत्ता की दिक्कत',       true,  true,  80),
    ('seller_shop_closed',     'seller',   'Shop closed unexpectedly',   'दुकान अचानक बंद',          false, true,  90),
    ('seller_other',           'seller',   'Other reason',               'कोई और कारण',              true,  true,  100),
    ('rider_customer_unreachable', 'rider', 'Customer unreachable',     'ग्राहक से संपर्क नहीं',     false, false, 110),
    ('rider_address_not_found','rider',    'Address not found',          'पता नहीं मिला',            false, false, 120),
    ('system_payment_failed',  'system',   'Payment failed',             'पेमेंट नहीं हुआ',          false, false, 130),
    ('system_no_rider',        'system',   'No rider available',         'कोई राइडर उपलब्ध नहीं',    false, true,  140),
    ('system_promise_broken',  'system',   'Delivery promise cannot be met', 'समय पर डिलीवरी संभव नहीं', false, true, 150)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Fulfilment packages — the physical parcel
-- ---------------------------------------------------------------------------
-- A package belongs to exactly one order (which, for a marketplace checkout, is
-- one *seller* order — `orders.parent_order_id` is what makes it a child). One
-- order may produce several packages; one package never spans two orders,
-- because a parcel that contains two sellers' goods cannot be rejected by one of
-- them.
CREATE TABLE IF NOT EXISTS public.fulfillment_packages (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id       UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    package_number INTEGER NOT NULL CHECK (package_number BETWEEN 1 AND 99),
    status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
                       'pending',        -- created, seller has not started
                       'preparing',      -- seller is packing
                       'ready',          -- packed, waiting for a rider
                       'rider_assigned', -- a rider is on the way to this pickup
                       'picked_up',      -- in the rider's hands
                       'in_transit',     -- on the way to the customer
                       'delivered',
                       'failed',
                       'cancelled'
                   )),
    promised_at    TIMESTAMPTZ,
    ready_at       TIMESTAMPTZ,
    picked_up_at   TIMESTAMPTZ,
    delivered_at   TIMESTAMPTZ,
    weight_grams   INTEGER CHECK (weight_grams IS NULL OR weight_grams > 0),
    is_fragile     BOOLEAN NOT NULL DEFAULT false,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fulfillment_packages_number_unique UNIQUE (order_id, package_number),
    -- A delivered package has a delivery time; a cancelled one never has one.
    CONSTRAINT fulfillment_packages_delivered_ts
        CHECK ((status = 'delivered') = (delivered_at IS NOT NULL)),
    CONSTRAINT fulfillment_packages_cancelled_not_delivered
        CHECK (status <> 'cancelled' OR delivered_at IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_fulfillment_packages_order
    ON public.fulfillment_packages (order_id);
CREATE INDEX IF NOT EXISTS idx_fulfillment_packages_open
    ON public.fulfillment_packages (status, promised_at)
    WHERE status NOT IN ('delivered', 'cancelled', 'failed');

-- ---------------------------------------------------------------------------
-- 3. Fulfilment items — which lines are in which parcel
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fulfillment_items (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id    UUID NOT NULL REFERENCES public.fulfillment_packages(id) ON DELETE CASCADE,
    order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
    qty           INTEGER NOT NULL CHECK (qty > 0),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fulfillment_items_once_per_package UNIQUE (package_id, order_item_id)
);

CREATE INDEX IF NOT EXISTS idx_fulfillment_items_item
    ON public.fulfillment_items (order_item_id);

-- ---------------------------------------------------------------------------
-- 4. Batch and stops — one rider trip, possibly several parcels
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_batches (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_code          TEXT NOT NULL UNIQUE,
    rider_id            UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    status              TEXT NOT NULL DEFAULT 'forming' CHECK (status IN (
                            'forming',   -- candidates only, nothing reserved
                            'assigned',  -- rider reserved, not yet moving
                            'active',    -- rider is collecting / delivering
                            'completed',
                            'cancelled'
                        )),
    plan_mode           TEXT CHECK (plan_mode IN (
                            'single_rider', 'parallel', 'multi_rider', 'batched', 'scheduled'
                        )),
    planned_distance_m  INTEGER CHECK (planned_distance_m IS NULL OR planned_distance_m >= 0),
    planned_duration_s  INTEGER CHECK (planned_duration_s IS NULL OR planned_duration_s >= 0),
    cost_paise          INTEGER NOT NULL DEFAULT 0 CHECK (cost_paise >= 0),
    promised_at         TIMESTAMPTZ,
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- A trip that is moving (or finished) must name the rider who moved it.
    CONSTRAINT delivery_batches_rider_required
        CHECK (status NOT IN ('active', 'completed') OR rider_id IS NOT NULL),
    CONSTRAINT delivery_batches_completed_ts
        CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_delivery_batches_rider
    ON public.delivery_batches (rider_id, status);
CREATE INDEX IF NOT EXISTS idx_delivery_batches_open
    ON public.delivery_batches (created_at DESC)
    WHERE status IN ('forming', 'assigned', 'active');

CREATE TABLE IF NOT EXISTS public.delivery_batch_stops (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id         UUID NOT NULL REFERENCES public.delivery_batches(id) ON DELETE CASCADE,
    package_id       UUID NOT NULL REFERENCES public.fulfillment_packages(id) ON DELETE CASCADE,
    stop_kind        TEXT NOT NULL CHECK (stop_kind IN ('pickup', 'delivery')),
    sequence         INTEGER NOT NULL CHECK (sequence > 0),
    address_snapshot JSONB,
    arrived_at       TIMESTAMPTZ,
    completed_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT delivery_batch_stops_sequence_unique UNIQUE (batch_id, sequence),
    -- One parcel is picked up once and delivered once per trip: a duplicate stop
    -- is a routing bug that would double-count a pickup in the rider's payout.
    CONSTRAINT delivery_batch_stops_once_per_kind UNIQUE (batch_id, package_id, stop_kind)
);

CREATE INDEX IF NOT EXISTS idx_delivery_batch_stops_package
    ON public.delivery_batch_stops (package_id);

-- `delivery_tasks` stays what it is (one trip, one order); the package link says
-- *which* parcel a task is carrying when an order has more than one.
ALTER TABLE public.delivery_tasks
    ADD COLUMN IF NOT EXISTS package_id UUID REFERENCES public.fulfillment_packages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_tasks_package
    ON public.delivery_tasks (package_id)
    WHERE package_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 5. Payment allocations — one payment, many lines
-- ---------------------------------------------------------------------------
-- The parent payment is the only money the customer actually paid. Every rupee of
-- it has to be attributed: to the seller's items, the platform fee, the delivery
-- fee, tax, a discount (negative), a tip, or a refund (negative). Partial refunds
-- and seller settlement both read this table, so it must balance exactly.
CREATE TABLE IF NOT EXISTS public.payment_allocations (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id   UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL CHECK (kind IN (
                     'seller_item',   -- goes to a seller (store_id set)
                     'platform_fee',
                     'delivery_fee',
                     'tax',
                     'discount',      -- negative: reduces what the customer paid
                     'tip',           -- rides with the rider, not the seller
                     'refund'         -- negative: money given back
                 )),
    -- Which child order this line belongs to. NULL for lines that belong to the
    -- parent as a whole (a platform fee is not any one seller's).
    order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    store_id     UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    amount_paise INTEGER NOT NULL CHECK (amount_paise <> 0),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- A seller line must name its store, or settlement cannot find it.
    CONSTRAINT payment_allocations_seller_needs_store
        CHECK (kind <> 'seller_item' OR store_id IS NOT NULL),
    -- Discounts and refunds are the only negative kinds. A negative "delivery fee"
    -- would be a payout disguised as a charge.
    CONSTRAINT payment_allocations_sign
        CHECK ((kind IN ('discount', 'refund')) = (amount_paise < 0))
);

CREATE INDEX IF NOT EXISTS idx_payment_allocations_payment
    ON public.payment_allocations (payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_allocations_store
    ON public.payment_allocations (store_id, kind)
    WHERE store_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_allocations_order
    ON public.payment_allocations (order_id)
    WHERE order_id IS NOT NULL;

-- The balance check runs at COMMIT (deferred), because a payment is written and
-- then allocated in the same transaction: an immediate check would fire on the
-- first line and reject a perfectly valid split.
--
-- Refunds are excluded from the balance sum on purpose. The split allocates what
-- the customer paid; a partial refund then adds a negative line, and the payment
-- row keeps its original amount. Comparing the two sums directly would make a
-- refund impossible to record — so the rule is: the non-refund lines must add up
-- to the amount paid, and the refunds may never take more than that back out.
-- (P0 only creates the rule. Nothing writes allocations yet; the checkout and
-- refund functions adopt it in P2/P6.)
CREATE OR REPLACE FUNCTION public.assert_payment_allocations_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_payment_id UUID;
    v_allocated  BIGINT;
    v_net        BIGINT;
    v_paid       BIGINT;
BEGIN
    -- A DELETE trigger has no NEW record; reading it would compare a NULL row
    -- rather than fail, which is worse than an explicit branch.
    IF TG_OP = 'DELETE' THEN
        v_payment_id := OLD.payment_id;
    ELSE
        v_payment_id := NEW.payment_id;
    END IF;

    SELECT COALESCE(SUM(amount_paise), 0) INTO v_allocated
      FROM public.payment_allocations
     WHERE payment_id = v_payment_id
       AND kind <> 'refund';

    SELECT COALESCE(SUM(amount_paise), 0) INTO v_net
      FROM public.payment_allocations
     WHERE payment_id = v_payment_id;

    SELECT amount_paise INTO v_paid FROM public.payments WHERE id = v_payment_id;

    -- The payment itself is gone (cascade delete): nothing to balance.
    IF v_paid IS NULL THEN
        RETURN NULL;
    END IF;

    IF v_allocated <> v_paid THEN
        RAISE EXCEPTION
            'payment % allocations (%) do not equal the amount paid (%)',
            v_payment_id, v_allocated, v_paid
            USING ERRCODE = 'check_violation';
    END IF;

    -- Refunds are negative lines; together they may not exceed what was paid.
    IF v_net < 0 THEN
        RAISE EXCEPTION
            'payment % refunds exceed the amount paid: net %',
            v_payment_id, v_net
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_payment_allocations_balance() FROM public, anon, authenticated;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
         WHERE tgname = 'payment_allocations_balanced'
           AND tgrelid = 'public.payment_allocations'::regclass
    ) THEN
        CREATE CONSTRAINT TRIGGER payment_allocations_balanced
            AFTER INSERT OR UPDATE OR DELETE ON public.payment_allocations
            DEFERRABLE INITIALLY DEFERRED
            FOR EACH ROW EXECUTE FUNCTION public.assert_payment_allocations_balance();
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 6. A parcel can never be packed twice
-- ---------------------------------------------------------------------------
-- Two rules, both about a parcel that claims more than the order sold:
--   * the quantities across all of an order's packages cannot exceed the line's qty;
--   * a parcel cannot contain a line from a different order (that is how one
--     seller's goods end up in another seller's bag).
CREATE OR REPLACE FUNCTION public.assert_fulfillment_item_fits()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_ordered INTEGER;
    v_packed  INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM public.fulfillment_packages p
          JOIN public.order_items oi ON oi.id = NEW.order_item_id
         WHERE p.id = NEW.package_id
           AND p.order_id = oi.order_id
    ) THEN
        RAISE EXCEPTION 'order_item % does not belong to the package''s order', NEW.order_item_id
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT qty INTO v_ordered FROM public.order_items WHERE id = NEW.order_item_id;

    SELECT COALESCE(SUM(fi.qty), 0) INTO v_packed
      FROM public.fulfillment_items fi
     WHERE fi.order_item_id = NEW.order_item_id;

    IF v_packed > v_ordered THEN
        RAISE EXCEPTION
            'order_item % is for % units but % are packed across packages',
            NEW.order_item_id, v_ordered, v_packed
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_fulfillment_item_fits() FROM public, anon, authenticated;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
         WHERE tgname = 'fulfillment_items_fit_order'
           AND tgrelid = 'public.fulfillment_items'::regclass
    ) THEN
        CREATE CONSTRAINT TRIGGER fulfillment_items_fit_order
            AFTER INSERT OR UPDATE ON public.fulfillment_items
            DEFERRABLE INITIALLY DEFERRED
            FOR EACH ROW EXECUTE FUNCTION public.assert_fulfillment_item_fits();
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Dispatch plans and decisions — "why this rider"
-- ---------------------------------------------------------------------------
-- A plan is a *candidate* the engine scored. Several may exist per order; exactly
-- one becomes `chosen`. Keeping the rejected ones is the point: six months later,
-- "why did a rider cross the town for one parcel" is answerable.
CREATE TABLE IF NOT EXISTS public.dispatch_plans (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id         UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    mode             TEXT NOT NULL CHECK (mode IN (
                         'single_rider', 'parallel', 'multi_rider', 'batched', 'scheduled'
                     )),
    status           TEXT NOT NULL DEFAULT 'candidate' CHECK (status IN (
                         'candidate', 'chosen', 'rejected', 'expired'
                     )),
    rider_count      INTEGER NOT NULL CHECK (rider_count BETWEEN 1 AND 8),
    eta_minutes      INTEGER CHECK (eta_minutes IS NULL OR eta_minutes >= 0),
    cost_paise       INTEGER NOT NULL CHECK (cost_paise >= 0),
    feasible         BOOLEAN NOT NULL DEFAULT true,
    infeasible_reason TEXT,
    -- The cost that produced `cost_paise`, line by line (rider, delay, failure,
    -- detour). A single number cannot be reviewed; a breakdown can.
    score_breakdown  JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    chosen_at        TIMESTAMPTZ,
    CONSTRAINT dispatch_plans_reason_when_infeasible
        CHECK (feasible OR infeasible_reason IS NOT NULL),
    CONSTRAINT dispatch_plans_chosen_ts
        CHECK ((status = 'chosen') = (chosen_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_dispatch_plans_order
    ON public.dispatch_plans (order_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dispatch_plans_one_chosen
    ON public.dispatch_plans (order_id)
    WHERE status = 'chosen';

CREATE TABLE IF NOT EXISTS public.dispatch_decisions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id   UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    plan_id    UUID REFERENCES public.dispatch_plans(id) ON DELETE SET NULL,
    decided_by TEXT NOT NULL CHECK (decided_by IN ('engine', 'admin')),
    admin_id   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reason     TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- The brief's rule, enforced by the database rather than by a screen: an
    -- admin override names the admin and says why, in at least a sentence. An
    -- engine decision needs neither.
    CONSTRAINT dispatch_decisions_admin_override_audited
        CHECK (
            decided_by <> 'admin'
            OR (admin_id IS NOT NULL AND char_length(COALESCE(reason, '')) >= 8)
        )
);

CREATE INDEX IF NOT EXISTS idx_dispatch_decisions_order
    ON public.dispatch_decisions (order_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. Row level security
-- ---------------------------------------------------------------------------
ALTER TABLE public.cancellation_reasons   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_packages   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fulfillment_items      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_batches       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_batch_stops   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_plans         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispatch_decisions     ENABLE ROW LEVEL SECURITY;

-- The taxonomy is public reference data; only an admin may change it.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'cancellation_reasons'
                   AND policyname = 'cancellation_reasons_read_all') THEN
        CREATE POLICY cancellation_reasons_read_all
            ON public.cancellation_reasons FOR SELECT TO authenticated
            USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'cancellation_reasons'
                   AND policyname = 'cancellation_reasons_admin_write') THEN
        CREATE POLICY cancellation_reasons_admin_write
            ON public.cancellation_reasons FOR ALL TO authenticated
            USING (public.is_admin()) WITH CHECK (public.is_admin());
    END IF;
END $$;

-- A package is the customer's parcel: whoever could see the order can see it.
-- The seller who must pack it and the rider carrying it are part of that.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'fulfillment_packages'
                   AND policyname = 'fulfillment_packages_select_scoped') THEN
        CREATE POLICY fulfillment_packages_select_scoped
            ON public.fulfillment_packages FOR SELECT TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.orders o
                     WHERE o.id = fulfillment_packages.order_id
                       AND (
                           o.customer_id = auth.uid()
                           OR public.is_merchant_owner_of_store(o.store_id)
                           OR public.is_rider_for_order(o.id)
                           OR public.is_admin()
                       )
                )
            );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'fulfillment_packages'
                   AND policyname = 'fulfillment_packages_seller_or_admin_write') THEN
        CREATE POLICY fulfillment_packages_seller_or_admin_write
            ON public.fulfillment_packages FOR UPDATE TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.orders o
                     WHERE o.id = fulfillment_packages.order_id
                       AND (public.is_merchant_owner_of_store(o.store_id) OR public.is_admin())
                )
            )
            WITH CHECK (
                EXISTS (
                    SELECT 1 FROM public.orders o
                     WHERE o.id = fulfillment_packages.order_id
                       AND (public.is_merchant_owner_of_store(o.store_id) OR public.is_admin())
                )
            );
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'fulfillment_items'
                   AND policyname = 'fulfillment_items_select_scoped') THEN
        CREATE POLICY fulfillment_items_select_scoped
            ON public.fulfillment_items FOR SELECT TO authenticated
            USING (
                EXISTS (
                    SELECT 1
                      FROM public.fulfillment_packages p
                      JOIN public.orders o ON o.id = p.order_id
                     WHERE p.id = fulfillment_items.package_id
                       AND (
                           o.customer_id = auth.uid()
                           OR public.is_merchant_owner_of_store(o.store_id)
                           OR public.is_rider_for_order(o.id)
                           OR public.is_admin()
                       )
                )
            );
    END IF;
END $$;

-- Batches are an operational object, not a customer one: the rider on them and
-- the ops team. A customer learns "Package 1 has a rider", not which trip it is
-- on, so they cannot infer another household's delivery from a batch.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'delivery_batches'
                   AND policyname = 'delivery_batches_rider_or_admin') THEN
        CREATE POLICY delivery_batches_rider_or_admin
            ON public.delivery_batches FOR SELECT TO authenticated
            USING (rider_id = auth.uid() OR public.is_admin());
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'delivery_batch_stops'
                   AND policyname = 'delivery_batch_stops_rider_or_admin') THEN
        CREATE POLICY delivery_batch_stops_rider_or_admin
            ON public.delivery_batch_stops FOR SELECT TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.delivery_batches b
                     WHERE b.id = delivery_batch_stops.batch_id
                       AND (b.rider_id = auth.uid() OR public.is_admin())
                )
            );
    END IF;
END $$;

-- Money splits are read by the customer they belong to (the invoice), by the
-- seller whose payout depends on them, and by ops. Only the service-role RPCs
-- write them, so there is no write policy at all.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'payment_allocations'
                   AND policyname = 'payment_allocations_select_scoped') THEN
        CREATE POLICY payment_allocations_select_scoped
            ON public.payment_allocations FOR SELECT TO authenticated
            USING (
                public.is_admin()
                OR (store_id IS NOT NULL AND public.is_merchant_owner_of_store(store_id))
                OR (
                    order_id IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.orders o
                         WHERE o.id = payment_allocations.order_id
                           AND o.customer_id = auth.uid()
                    )
                )
                OR EXISTS (
                    SELECT 1 FROM public.payments p
                     WHERE p.id = payment_allocations.payment_id
                       AND p.customer_id = auth.uid()
                )
            );
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'dispatch_plans'
                   AND policyname = 'dispatch_plans_admin_only') THEN
        CREATE POLICY dispatch_plans_admin_only
            ON public.dispatch_plans FOR SELECT TO authenticated
            USING (public.is_admin());
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'dispatch_decisions'
                   AND policyname = 'dispatch_decisions_admin_only') THEN
        CREATE POLICY dispatch_decisions_admin_only
            ON public.dispatch_decisions FOR SELECT TO authenticated
            USING (public.is_admin());
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 9. Grants
-- ---------------------------------------------------------------------------
-- Supabase's DEFAULT PRIVILEGES hand anon ALL on every new public table, and RLS
-- does not cover TRUNCATE. Every table above is revoked from PUBLIC and anon
-- first, then granted back only what a signed-in client legitimately reads.
REVOKE ALL ON public.cancellation_reasons  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.fulfillment_packages  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.fulfillment_items     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.delivery_batches      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.delivery_batch_stops  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.payment_allocations   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.dispatch_plans        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.dispatch_decisions    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.cancellation_reasons TO authenticated;
GRANT SELECT ON public.fulfillment_packages TO authenticated;
GRANT SELECT ON public.fulfillment_items    TO authenticated;
GRANT SELECT ON public.delivery_batches     TO authenticated;
GRANT SELECT ON public.delivery_batch_stops TO authenticated;
GRANT SELECT ON public.payment_allocations  TO authenticated;
GRANT SELECT ON public.dispatch_plans       TO authenticated;
GRANT SELECT ON public.dispatch_decisions   TO authenticated;

-- The seller must be able to move their own package (preparing → ready) from the
-- merchant app; the policy above decides *which* package. Everything else —
-- assignment, delivery, cancellation, money — is written by edge functions with
-- the service role, which is why no other write grant exists.
GRANT UPDATE (status, ready_at, weight_grams) ON public.fulfillment_packages TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Verify (run manually after applying; each returns a row only if correct)
-- ---------------------------------------------------------------------------
--   select count(*) = 8 as tables_ok from information_schema.tables
--    where table_schema='public' and table_name in ('cancellation_reasons',
--      'fulfillment_packages','fulfillment_items','delivery_batches',
--      'delivery_batch_stops','payment_allocations','dispatch_plans','dispatch_decisions');
--
--   select count(*) = 8 as rls_ok from pg_class c join pg_namespace n on n.oid=c.relnamespace
--    where n.nspname='public' and c.relrowsecurity
--      and c.relname in ('cancellation_reasons','fulfillment_packages','fulfillment_items',
--      'delivery_batches','delivery_batch_stops','payment_allocations','dispatch_plans','dispatch_decisions');
--
--   select count(*) = 0 as anon_grants from information_schema.role_table_grants
--    where table_schema='public' and grantee in ('anon','PUBLIC')
--      and table_name in ('cancellation_reasons','fulfillment_packages','fulfillment_items',
--      'delivery_batches','delivery_batch_stops','payment_allocations','dispatch_plans','dispatch_decisions');
