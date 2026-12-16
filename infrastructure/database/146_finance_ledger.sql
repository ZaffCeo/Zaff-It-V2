-- ════════════════════════════════════════════════════════════════════════════
-- 146: The platform's own money ledger, COD reconciliation, and the admin
--      accounting report that keeps four numbers apart.
--
-- WHY THIS EXISTS (requirements 1, 4, 7, part 5)
--
--   The seller ledger (031/134/145) answers "what do we owe this shop?".
--   It cannot answer "how much money did we actually take?" — a captured
--   payment, a refund, a gateway fee, a verified cash handover and a payout all
--   live in different tables, some of them only as a status column. Four
--   different numbers get called "revenue" in that situation, and every one of
--   them is wrong for at least one purpose.
--
--   `finance_ledger` is the append-only cash/accrual book for the platform:
--
--     * CASH rows are real movements through the platform's account —
--       `payment_captured`, `refund_paid`, `gateway_fee`, `cod_deposit_verified`,
--       `seller_payout_paid`.
--     * ACCRUAL rows are recognised amounts that are not cash movements —
--       `commission_earned`, `commission_gst`, `delivery_fee_earned`,
--       `handling_fee_earned`, `discount_seller_funded`, `discount_platform_funded`,
--       `seller_payable_accrued`, `seller_payable_reversed`.
--     * `adjustment` exists for the corrections that are not a re-run of an
--       existing trigger.
--
--   Rows are written by triggers on the tables that own the truth (payments,
--   refunds, settlement_ledger, seller_payouts, rider_cod_deposits), and the
--   unique key (source_table, source_id, entry_type) makes a duplicate
--   impossible even if a webhook arrives twice. The ledger is append-only: a
--   correction is a new `adjustment` row, never an edit.
--
--   COD is treated as cash that has to arrive, not as revenue: delivery makes
--   an order *expected* cash, only a verified deposit makes it *collected*
--   cash, and `cod_reconciliation()` names every order that was delivered but
--   never handed over.
--
--   `admin_money_report()` returns the four separate blocks — revenue, cash,
--   seller payable, payouts — plus tax and reconciliation counts, with a
--   `notes` array that says in words what each number does and does not mean.
--
-- ROLLBACK
--   drop function if exists public.admin_money_report(timestamptz, timestamptz);
--   drop function if exists public.cod_reconciliation(timestamptz, timestamptz);
--   drop function if exists public.cod_unmatched_orders(integer);
--   drop function if exists public.finance_ledger_health();
--   drop trigger if exists trg_fl_on_payment on public.payments;
--   drop trigger if exists trg_fl_on_refund on public.refunds;
--   drop trigger if exists trg_fl_on_settlement_ledger on public.settlement_ledger;
--   drop trigger if exists trg_fl_on_payout on public.seller_payouts;
--   drop trigger if exists trg_fl_on_cod on public.rider_cod_deposits;
--   drop trigger if exists trg_finance_ledger_append_only on public.finance_ledger;
--   drop table if exists public.finance_ledger;
--   drop table if exists public.ops_payment_fee_config;
--   drop function if exists public.payment_fee_paise(integer, text);
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Gateway fee policy — a rate we were told, never one we guessed ─────
CREATE TABLE IF NOT EXISTS public.ops_payment_fee_config (
    singleton          BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
    default_bps        INTEGER NOT NULL DEFAULT 0 CHECK (default_bps BETWEEN 0 AND 1000),
    /* {"card": 200, "upi": 0, ...} — read with the payment's method when known. */
    method_bps         JSONB NOT NULL DEFAULT '{}'::jsonb,
    gst_bps_on_fee     INTEGER NOT NULL DEFAULT 1800 CHECK (gst_bps_on_fee BETWEEN 0 AND 2800),
    note               TEXT,
    updated_by         UUID REFERENCES auth.users(id),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

/* Deny-all: the rate is read through `payment_fee_paise()` and the admin
   report, both SECURITY DEFINER. Nobody queries this row from a client. */
ALTER TABLE public.ops_payment_fee_config ENABLE ROW LEVEL SECURITY;

INSERT INTO public.ops_payment_fee_config (singleton, default_bps, note)
VALUES (true, 0, 'Set the contractual Razorpay rate before trusting gateway_fee rows. 0 = not configured, fee rows are 0 and the report says so.')
ON CONFLICT (singleton) DO NOTHING;

CREATE OR REPLACE FUNCTION public.payment_fee_paise(p_amount_paise INTEGER, p_method TEXT)
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = 'public'
AS $function$
    WITH cfg AS (
        SELECT default_bps, method_bps FROM public.ops_payment_fee_config WHERE singleton = true
    )
    SELECT coalesce(round(p_amount_paise::numeric *
        coalesce(
            nullif((SELECT (method_bps ->> lower(coalesce(p_method, '')))::int FROM cfg), 0),
            (SELECT default_bps FROM cfg), 0
        ) / 10000.0), 0)::INTEGER;
$function$;

-- ─── 2. The ledger ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.finance_ledger (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    occurred_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    entry_type     TEXT NOT NULL CHECK (entry_type IN (
        'payment_captured', 'refund_paid', 'gateway_fee', 'cod_deposit_verified',
        'commission_earned', 'commission_gst', 'delivery_fee_earned', 'handling_fee_earned',
        'discount_seller_funded', 'discount_platform_funded',
        'seller_payable_accrued', 'seller_payable_reversed',
        'seller_payout_paid', 'adjustment')),
    entry_class    TEXT NOT NULL CHECK (entry_class IN ('cash', 'accrual')),
    direction      TEXT NOT NULL CHECK (direction IN ('in', 'out', 'memo')),
    /* Always non-negative. Direction carries the sign, because a negative row
       in a ledger is how "did we add or subtract?" becomes ambiguous. */
    amount_paise   INTEGER NOT NULL CHECK (amount_paise >= 0),
    currency       TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    order_id       UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    payment_id     UUID REFERENCES public.payments(id) ON DELETE SET NULL,
    refund_id      UUID REFERENCES public.refunds(id) ON DELETE SET NULL,
    settlement_id  UUID REFERENCES public.seller_settlements(id) ON DELETE SET NULL,
    payout_id      UUID REFERENCES public.seller_payouts(id) ON DELETE SET NULL,
    store_id       UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    merchant_id    UUID REFERENCES public.merchants(id) ON DELETE SET NULL,
    rider_id       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    source_table   TEXT NOT NULL,
    source_id      TEXT NOT NULL,
    metadata       JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_finance_ledger_source
    ON public.finance_ledger (source_table, source_id, entry_type);
CREATE INDEX IF NOT EXISTS idx_finance_ledger_occurred ON public.finance_ledger (occurred_at, entry_type);
CREATE INDEX IF NOT EXISTS idx_finance_ledger_order ON public.finance_ledger (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_finance_ledger_store ON public.finance_ledger (store_id) WHERE store_id IS NOT NULL;

ALTER TABLE public.finance_ledger ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='finance_ledger' AND policyname='finance_ledger_admin_read') THEN
        CREATE POLICY finance_ledger_admin_read ON public.finance_ledger
            FOR SELECT TO authenticated USING (public.is_admin());
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trg_finance_ledger_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = 'public'
AS $function$
BEGIN
    RAISE EXCEPTION 'finance_ledger is append-only — insert an adjustment row instead of editing or deleting %', coalesce(OLD.id, NEW.id);
END;
$function$;

DROP TRIGGER IF EXISTS trg_finance_ledger_append_only ON public.finance_ledger;
CREATE TRIGGER trg_finance_ledger_append_only
    BEFORE UPDATE OR DELETE ON public.finance_ledger
    FOR EACH ROW EXECUTE FUNCTION public.trg_finance_ledger_append_only();

-- ─── 3. Writers: one per source of truth, idempotent by unique key ─────────
CREATE OR REPLACE FUNCTION public.trg_finance_on_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
    v_method TEXT;
    v_fee    INTEGER;
BEGIN
    IF NEW.status <> 'captured' THEN
        RETURN NEW;
    END IF;

    v_method := coalesce(NEW.webhook_payload -> 'payload' -> 'payment' -> 'entity' ->> 'method', NEW.provider);
    v_fee    := public.payment_fee_paise(NEW.amount_paise, v_method);

    INSERT INTO public.finance_ledger
        (occurred_at, entry_type, entry_class, direction, amount_paise, order_id, payment_id,
         store_id, merchant_id, source_table, source_id, metadata)
    SELECT coalesce(NEW.verified_at, now()), 'payment_captured', 'cash', 'in', NEW.amount_paise,
           NEW.order_id, NEW.id, o.store_id, s.merchant_id, 'payments', NEW.id::text,
           jsonb_build_object('provider', NEW.provider, 'method', v_method,
                              'razorpay_payment_id', NEW.razorpay_payment_id)
      FROM public.orders o
      LEFT JOIN public.stores s ON s.id = o.store_id
     WHERE o.id = NEW.order_id
    ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

    IF v_fee > 0 THEN
        INSERT INTO public.finance_ledger
            (occurred_at, entry_type, entry_class, direction, amount_paise, order_id, payment_id,
             source_table, source_id, metadata)
        VALUES (coalesce(NEW.verified_at, now()), 'gateway_fee', 'cash', 'out', v_fee,
                NEW.order_id, NEW.id, 'payments', NEW.id::text,
                jsonb_build_object('rate_source', 'ops_payment_fee_config', 'method', v_method))
        ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_fl_on_payment ON public.payments;
CREATE TRIGGER trg_fl_on_payment
    AFTER INSERT OR UPDATE OF status ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.trg_finance_on_payment();

CREATE OR REPLACE FUNCTION public.trg_finance_on_refund()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
BEGIN
    IF NEW.status <> 'processed' THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.finance_ledger
        (occurred_at, entry_type, entry_class, direction, amount_paise, order_id, payment_id,
         refund_id, source_table, source_id, metadata)
    VALUES (coalesce(NEW.processed_at, now()), 'refund_paid', 'cash', 'out', NEW.amount_paise,
            NEW.order_id, NEW.payment_id, NEW.id, 'refunds', NEW.id::text,
            jsonb_build_object('reason', NEW.reason, 'razorpay_refund_id', NEW.razorpay_refund_id))
    ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_fl_on_refund ON public.refunds;
CREATE TRIGGER trg_fl_on_refund
    AFTER INSERT OR UPDATE OF status ON public.refunds
    FOR EACH ROW EXECUTE FUNCTION public.trg_finance_on_refund();

CREATE OR REPLACE FUNCTION public.trg_finance_on_settlement_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
    v_order public.orders%ROWTYPE;
    v_item_total BIGINT;
    v_seller_discount BIGINT;
BEGIN
    IF NEW.entry_type = 'order_credit' THEN
        SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;

        /* What the seller bore: the discount line minus whatever the platform
           funded. Without a policy table saying "platform pays this", the
           conservative reading is that the seller funded it. */
        SELECT coalesce(sum(oi.line_total_paise), 0) INTO v_item_total
          FROM public.order_items oi WHERE oi.order_id = NEW.order_id;

        v_seller_discount := greatest(
            coalesce(v_order.discount_paise, 0) - coalesce(v_order.wallet_discount_paise, 0)
            - greatest(coalesce(v_order.subtotal_paise, 0) - v_item_total, 0),
            0);

        INSERT INTO public.finance_ledger
            (occurred_at, entry_type, entry_class, direction, amount_paise, order_id,
             settlement_id, store_id, merchant_id, source_table, source_id, metadata)
        VALUES
            /* A malformed source row can carry a negative net; the audit detector names
           it. Clamping keeps the platform ledger insertable and positive. */
            (NEW.created_at, 'seller_payable_accrued', 'accrual', 'memo', greatest(NEW.net_amount_paise, 0),
             NEW.order_id, NEW.settlement_id, NEW.store_id, NEW.merchant_id,
             'settlement_ledger', NEW.id::text,
             jsonb_build_object('gross', NEW.gross_amount_paise, 'commission', NEW.commission_paise)),
            (NEW.created_at, 'commission_earned', 'accrual', 'memo', greatest(NEW.commission_paise, 0),
             NEW.order_id, NEW.settlement_id, NEW.store_id, NEW.merchant_id,
             'settlement_ledger', NEW.id::text || ':commission',
             jsonb_build_object('gross', NEW.gross_amount_paise)),
            (NEW.created_at, 'commission_gst', 'accrual', 'memo',
             greatest(coalesce((SELECT round(greatest(NEW.commission_paise, 0)::numeric * gst_bps / 10000.0)
                         FROM public.seller_commission_config WHERE singleton = true), 0)::INTEGER, 0),
             NEW.order_id, NEW.settlement_id, NEW.store_id, NEW.merchant_id,
             'settlement_ledger', NEW.id::text || ':commission_gst', '{}'::jsonb),
            (NEW.created_at, 'discount_seller_funded', 'accrual', 'memo', v_seller_discount::INTEGER,
             NEW.order_id, NEW.settlement_id, NEW.store_id, NEW.merchant_id,
             'settlement_ledger', NEW.id::text || ':discount', '{}'::jsonb)
        ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

        INSERT INTO public.finance_ledger
            (occurred_at, entry_type, entry_class, direction, amount_paise, order_id,
             settlement_id, store_id, merchant_id, source_table, source_id, metadata)
        SELECT NEW.created_at, 'delivery_fee_earned', 'accrual', 'memo',
               coalesce(v_order.delivery_fee_paise, 0), NEW.order_id, NEW.settlement_id,
               NEW.store_id, NEW.merchant_id, 'settlement_ledger', NEW.id::text || ':delivery', '{}'::jsonb
         WHERE coalesce(v_order.delivery_fee_paise, 0) > 0
        ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

        INSERT INTO public.finance_ledger
            (occurred_at, entry_type, entry_class, direction, amount_paise, order_id,
             settlement_id, store_id, merchant_id, source_table, source_id, metadata)
        SELECT NEW.created_at, 'handling_fee_earned', 'accrual', 'memo',
               coalesce(v_order.handling_fee_paise, 0), NEW.order_id, NEW.settlement_id,
               NEW.store_id, NEW.merchant_id, 'settlement_ledger', NEW.id::text || ':handling', '{}'::jsonb
         WHERE coalesce(v_order.handling_fee_paise, 0) > 0
        ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

    ELSIF NEW.entry_type = 'refund_debit' THEN
        INSERT INTO public.finance_ledger
            (occurred_at, entry_type, entry_class, direction, amount_paise, order_id,
             store_id, merchant_id, source_table, source_id, metadata)
        VALUES (NEW.created_at, 'seller_payable_reversed', 'accrual', 'memo', abs(NEW.net_amount_paise),
                NEW.order_id, NEW.store_id, NEW.merchant_id, 'settlement_ledger', NEW.id::text,
                jsonb_build_object('reason', 'refund or return'))
        ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_fl_on_settlement_ledger ON public.settlement_ledger;
CREATE TRIGGER trg_fl_on_settlement_ledger
    AFTER INSERT ON public.settlement_ledger
    FOR EACH ROW EXECUTE FUNCTION public.trg_finance_on_settlement_ledger();

CREATE OR REPLACE FUNCTION public.trg_finance_on_payout()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
BEGIN
    IF NEW.status <> 'paid' OR OLD.status = 'paid' THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.finance_ledger
        (occurred_at, entry_type, entry_class, direction, amount_paise, settlement_id,
         payout_id, store_id, merchant_id, source_table, source_id, metadata)
    VALUES (coalesce(NEW.paid_at, now()), 'seller_payout_paid', 'cash', 'out', NEW.amount_paise,
            NEW.settlement_id, NEW.id, NEW.store_id, NEW.merchant_id,
            'seller_payouts', NEW.id::text,
            jsonb_build_object('utr', NEW.utr, 'provider', NEW.provider,
                               'provider_payout_id', NEW.provider_payout_id))
    ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_fl_on_payout ON public.seller_payouts;
CREATE TRIGGER trg_fl_on_payout
    AFTER UPDATE OF status ON public.seller_payouts
    FOR EACH ROW EXECUTE FUNCTION public.trg_finance_on_payout();

CREATE OR REPLACE FUNCTION public.trg_finance_on_cod()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
BEGIN
    IF NEW.status <> 'verified' THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.finance_ledger
        (occurred_at, entry_type, entry_class, direction, amount_paise, rider_id,
         source_table, source_id, metadata)
    VALUES (coalesce(NEW.verified_at, now()), 'cod_deposit_verified', 'cash', 'in', NEW.amount_paise,
            NEW.rider_id, 'rider_cod_deposits', NEW.id::text,
            jsonb_build_object('orders', NEW.order_ids, 'deposit_date', NEW.deposit_date))
    ON CONFLICT (source_table, source_id, entry_type) DO NOTHING;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_fl_on_cod ON public.rider_cod_deposits;
CREATE TRIGGER trg_fl_on_cod
    AFTER INSERT OR UPDATE OF status ON public.rider_cod_deposits
    FOR EACH ROW EXECUTE FUNCTION public.trg_finance_on_cod();

-- ─── 4. COD: expected, collected, and the gap by name ─────────────────────
CREATE OR REPLACE FUNCTION public.cod_reconciliation(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (
    rider_id UUID,
    orders_delivered BIGINT,
    expected_paise BIGINT,
    orders_deposited BIGINT,
    deposited_paise BIGINT,
    verified_paise BIGINT,
    pending_paise BIGINT,
    shortfall_paise BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $function$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    RETURN QUERY
    WITH delivered AS (
        SELECT dt.rider_id, o.id AS order_id, o.total_paise
          FROM public.delivery_tasks dt
          JOIN public.orders o ON o.id = dt.order_id
         WHERE lower(o.payment_method) = 'cod'
           AND o.status = 'delivered'
           AND dt.status = 'delivered'
           AND o.delivered_at >= p_from AND o.delivered_at < p_to
    ),
    /* One order belongs to at most one deposit — submit_cod_deposit() enforces
       that — so this scalar lookup cannot fan out. */
    matched AS (
        SELECT dl.rider_id, dl.order_id, dl.total_paise,
               (SELECT d.status
                  FROM public.rider_cod_deposits d
                 WHERE d.rider_id = dl.rider_id AND dl.order_id = ANY (d.order_ids)
                 ORDER BY d.created_at DESC
                 LIMIT 1) AS deposit_status
          FROM delivered dl
    )
    SELECT m.rider_id,
           count(*)::BIGINT,
           coalesce(sum(m.total_paise), 0)::BIGINT,
           count(*) FILTER (WHERE m.deposit_status IN ('pending', 'verified'))::BIGINT,
           coalesce(sum(m.total_paise) FILTER (WHERE m.deposit_status IN ('pending', 'verified')), 0)::BIGINT,
           coalesce(sum(m.total_paise) FILTER (WHERE m.deposit_status = 'verified'), 0)::BIGINT,
           coalesce(sum(m.total_paise) FILTER (WHERE m.deposit_status = 'pending'), 0)::BIGINT,
           greatest(coalesce(sum(m.total_paise), 0)
                    - coalesce(sum(m.total_paise) FILTER (WHERE m.deposit_status = 'verified'), 0), 0)::BIGINT
      FROM matched m
     GROUP BY m.rider_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cod_unmatched_orders(p_limit INTEGER DEFAULT 100)
RETURNS TABLE (
    order_id UUID, order_number TEXT, store_id UUID, total_paise INTEGER,
    delivered_at TIMESTAMPTZ, rider_id UUID, deposit_id UUID, deposit_status TEXT, age_hours NUMERIC
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $function$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    RETURN QUERY
    SELECT o.id, o.order_number, o.store_id, o.total_paise, o.delivered_at, dt.rider_id,
           d.id, d.status,
           round(extract(epoch FROM (now() - o.delivered_at)) / 3600.0, 1)
      FROM public.orders o
      JOIN public.delivery_tasks dt ON dt.order_id = o.id AND dt.status = 'delivered'
      LEFT JOIN public.rider_cod_deposits d
             ON d.rider_id = dt.rider_id AND o.id = ANY (d.order_ids)
     WHERE lower(o.payment_method) = 'cod'
       AND o.status = 'delivered'
       AND (d.id IS NULL OR d.status = 'rejected')
     ORDER BY o.delivered_at
     LIMIT greatest(coalesce(p_limit, 100), 1);
END;
$function$;

-- ─── 5. Drift checks between the ledger and the tables it mirrors ──────────
CREATE OR REPLACE FUNCTION public.finance_ledger_health()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $function$
    SELECT jsonb_build_object(
        'captured_payments_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.payments
          WHERE status IN ('captured', 'refund_pending', 'partially_refunded', 'refunded')),
        'ledger_payment_captured_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'payment_captured'),
        'payment_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.payments
          WHERE status IN ('captured', 'refund_pending', 'partially_refunded', 'refunded'))
                       - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'payment_captured'),
        'processed_refunds_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.refunds WHERE status = 'processed'),
        'ledger_refund_paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'refund_paid'),
        'refund_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.refunds WHERE status = 'processed')
                      - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'refund_paid'),
        'payouts_paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts WHERE status = 'paid'),
        'ledger_payout_paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'payout_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts WHERE status = 'paid')
                      - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'verified_cod_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.rider_cod_deposits WHERE status = 'verified'),
        'ledger_cod_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'cod_deposit_verified'),
        'cod_drift', (SELECT coalesce(sum(amount_paise),0) FROM public.rider_cod_deposits WHERE status = 'verified')
                   - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'cod_deposit_verified'),
        'settled_ledger_paise', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger WHERE status = 'settled'),
        'ledger_payouts_against_settled', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'settlement_payout_drift', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger WHERE status = 'settled')
                                 - (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger WHERE entry_type = 'seller_payout_paid'),
        'fee_config_bps', (SELECT default_bps FROM public.ops_payment_fee_config WHERE singleton = true),
        'checked_at', now()
    );
$function$;

-- ─── 6. The report an accountant can read, with the caveats attached ───────
CREATE OR REPLACE FUNCTION public.admin_money_report(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
    v_cash_in    BIGINT := 0;
    v_cash_out   BIGINT := 0;
    v_cod_in     BIGINT := 0;
    v_fee        BIGINT := 0;
    v_commission BIGINT := 0;
    v_comm_gst   BIGINT := 0;
    v_delivery   BIGINT := 0;
    v_handling   BIGINT := 0;
    v_disc_seller BIGINT := 0;
    v_result     JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN
        RAISE EXCEPTION 'A valid [from, to) window is required';
    END IF;

    SELECT
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'payment_captured'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'refund_paid'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'cod_deposit_verified'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'gateway_fee'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'commission_earned'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'commission_gst'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'delivery_fee_earned'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'handling_fee_earned'), 0),
        coalesce(sum(amount_paise) FILTER (WHERE entry_type = 'discount_seller_funded'), 0)
      INTO v_cash_in, v_cash_out, v_cod_in, v_fee, v_commission, v_comm_gst, v_delivery, v_handling, v_disc_seller
      FROM public.finance_ledger
     WHERE occurred_at >= p_from AND occurred_at < p_to;

    v_result := jsonb_build_object(
        'period', jsonb_build_object('from', p_from, 'to', p_to),
        'revenue', jsonb_build_object(
            'commission_paise', v_commission,
            'commission_gst_paise', v_comm_gst,
            'delivery_fee_paise', v_delivery,
            'handling_fee_paise', v_handling,
            'gateway_fee_paise', v_fee,
            'net_revenue_paise', v_commission + v_delivery + v_handling - v_fee,
            'basis', 'recognised (accrual) — commission and platform fees earned on delivered orders, minus gateway fees; GST on commission is a liability, not revenue'
        ),
        'cash', jsonb_build_object(
            'online_collected_paise', v_cash_in,
            'cod_collected_paise', v_cod_in,
            'refunded_paise', v_cash_out,
            'gateway_fees_paise', v_fee,
            'net_cash_in_paise', v_cash_in + v_cod_in - v_cash_out - v_fee,
            'basis', 'money that moved through the platform account in the window; COD counts only once a deposit is verified'
        ),
        'seller_payable', jsonb_build_object(
            'accrued_not_batched_paise', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger
                                           WHERE entry_type = 'order_credit' AND status = 'pending' AND settlement_id IS NULL),
            'batched_pending_paise', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger sl
                                        JOIN public.seller_settlements ss ON ss.id = sl.settlement_id
                                       WHERE sl.status = 'pending' AND ss.status IN ('pending','processing','payout_failed')),
            'clawback_pending_paise', (SELECT coalesce(sum(net_amount_paise),0) FROM public.settlement_ledger
                                        WHERE entry_type = 'refund_debit' AND status = 'pending'),
            'paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts
                            WHERE status = 'paid' AND paid_at >= p_from AND paid_at < p_to),
            'basis', 'what we owe sellers — not revenue, and not cash until a payout is marked paid'
        ),
        'payouts', jsonb_build_object(
            'paid_count', (SELECT count(*) FROM public.seller_payouts WHERE status = 'paid' AND paid_at >= p_from AND paid_at < p_to),
            'paid_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts WHERE status = 'paid' AND paid_at >= p_from AND paid_at < p_to),
            'failed_count', (SELECT count(*) FROM public.seller_payouts WHERE status = 'failed' AND updated_at >= p_from AND updated_at < p_to),
            'awaiting_approval_count', (SELECT count(*) FROM public.seller_payouts WHERE status = 'awaiting_approval'),
            'awaiting_approval_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.seller_payouts WHERE status = 'awaiting_approval'),
            'payouts_enabled', (SELECT payouts_enabled FROM public.ops_seller_fee_config WHERE singleton = true),
            'basis', 'actual transfers only — a failed payout is a retry, never a second payment'
        ),
        'tax', jsonb_build_object(
            'invoices_issued', (SELECT count(*) FROM public.orders WHERE invoice_issued_at >= p_from AND invoice_issued_at < p_to),
            'output_gst_paise', (SELECT coalesce(sum(tax_paise),0) FROM public.orders WHERE invoice_issued_at >= p_from AND invoice_issued_at < p_to),
            'credit_notes_issued', (SELECT count(*) FROM public.credit_notes WHERE issued_at >= p_from AND issued_at < p_to),
            'credit_note_paise', (SELECT coalesce(sum(total_paise),0) FROM public.credit_notes WHERE issued_at >= p_from AND issued_at < p_to),
            'commission_gst_paise', v_comm_gst,
            'basis', 'invoice snapshots as issued; credit notes reverse them proportionally'
        ),
        'discounts', jsonb_build_object(
            'seller_funded_paise', v_disc_seller,
            'platform_funded_paise', (SELECT coalesce(sum(amount_paise),0) FROM public.finance_ledger
                                       WHERE entry_type = 'discount_platform_funded' AND occurred_at >= p_from AND occurred_at < p_to),
            'basis', 'platform-funded discounts are a cost to us; seller-funded discounts reduce seller payable'
        ),
        'orders', jsonb_build_object(
            'delivered', (SELECT count(*) FROM public.orders WHERE status = 'delivered' AND delivered_at >= p_from AND delivered_at < p_to),
            'cancelled', (SELECT count(*) FROM public.orders WHERE status = 'cancelled' AND cancelled_at >= p_from AND cancelled_at < p_to),
            'cod_delivered', (SELECT count(*) FROM public.orders WHERE lower(payment_method) = 'cod' AND status = 'delivered' AND delivered_at >= p_from AND delivered_at < p_to)
        ),
        'reconciliation', jsonb_build_object(
            'ledger_health', public.finance_ledger_health(),
            'cod_unmatched_orders', (SELECT count(*) FROM public.cod_unmatched_orders(1000)),
            'settlement_breaks', (SELECT count(*) FROM public.settlement_ledger_breaks()),
            'wallet_breaks', (SELECT count(*) FROM public.wallet_ledger_breaks())
        ),
        'notes', jsonb_build_array(
            'Revenue is recognised, cash is observed, seller payable is owed, paid is transferred — the four blocks are different numbers on purpose.',
            CASE WHEN (SELECT default_bps FROM public.ops_payment_fee_config WHERE singleton = true) = 0
                 THEN 'Gateway fee rate is 0 (not configured), so net_revenue is overstated by the real MDR.'
                 ELSE 'Gateway fees use ops_payment_fee_config.' END,
            'A refund reduces cash and the seller''s payable; if the seller was already paid, the next batch nets it out.'
        )
    );

    RETURN v_result;
END;
$function$;

-- ─── 7. Grants ─────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.cod_reconciliation(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cod_unmatched_orders(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_money_report(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finance_ledger_health() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_finance_ledger_append_only() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.cod_reconciliation(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cod_unmatched_orders(INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_money_report(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finance_ledger_health() TO authenticated, service_role;

/*
 * The grants Supabase's DEFAULT PRIVILEGES hand every new public table.
 *
 * `create table` in a migration leaves the ledger and its fee table writable by `anon` over
 * PostgREST until something revokes it. The rule has been in the checker since
 * 070 and this file shipped without it; found by `check-grant-hygiene` on
 * 2026-11-26, when five tables were world-writable in production.
 */
revoke all on public.ops_payment_fee_config from public, anon, authenticated;
revoke all on public.finance_ledger from public, anon, authenticated;

COMMIT;
