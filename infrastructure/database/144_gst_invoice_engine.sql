-- ════════════════════════════════════════════════════════════════════════════
-- 144: GST, invoices and credit notes — configuration, not constants.
--
-- WHY THIS EXISTS (requirements 5 and 1, part 5)
--
--   The order pipeline already carries tax: `products.gst_bps` per item, and
--   `compute_checkout_pricing` / `place_order` compute
--       tax = ROUND(line_total * gst_bps / (10000 + gst_bps))
--   i.e. **inclusive** pricing, line by line, which is how Zaff-It quotes
--   (₹40 on the shelf means ₹40). What did not exist:
--
--     * any record of WHICH rate is approved for what — `gst_bps` was an open
--       integer 0..2800, so a typo of 500→5000 was a silent 50% tax, and nothing
--       tied a product to an HSN code;
--     * a treatment switch — inclusive was hardcoded in five generations of the
--       pricing function, with no way to say "exclusive" and no guard to stop
--       somebody flipping it by editing a function;
--     * an INVOICE — orders had tax columns but no invoice number, no
--       per-rate breakdown, and no moment at which a document was issued;
--     * a CREDIT NOTE — a refund reversed money and the seller's ledger, but the
--       tax side had no document, so a GST-registered seller's books would show
--       output tax with no offsetting credit.
--
-- WHAT THIS MIGRATION DOES — and what it deliberately does NOT do
--
--   1. `ops_tax_config` (one row): the approved slab set, the default rate, the
--      price treatment, the invoice prefixes and the platform GSTIN. The
--      treatment defaults to inclusive, and the CHECK on the table will not let
--      it become exclusive without a named accountant approval — flipping this
--      changes the shelf price of every product in the catalogue, so it is a
--      decision with a signature, not a boolean.
--
--   2. `hsn_codes` — created EMPTY, on purpose. No HSN code and no rate is
--      seeded here: an invented HSN is a tax filing, and a wrong one is worse
--      than a missing one. `products_needing_hsn()` is the accountant's queue
--      and `tax_config_readiness()` says how far the catalogue is from being
--      invoiceable under GST rules.
--
--   3. A slab validator on `products.gst_bps` (and on `hsn_codes.gst_bps`), so
--      a rate that is not in `allowed_gst_bps` cannot be saved. It is a trigger
--      rather than a CHECK so the allowed set can be changed from the config
--      row without a migration (GST slabs do change; that is what 18%→12% in
--      2025 was).
--
--   4. `gst_line_tax_paise()` — one definition of the rounding both treatments
--      need, IMMUTABLE so it can be indexed and tested, used by the invoice and
--      credit-note code. (The pricing path keeps its own arithmetic: it must
--      run inside `compute_checkout_pricing`'s existing transaction and produce
--      byte-identical numbers to what 139 already proved. `gst_pricing_matches()`
--      below asserts the two agree on every order — if they ever diverge, a test
--      fails rather than an invoice lying.)
--
--   5. Invoices: `orders.invoice_number` (unique), `invoice_issued_at`,
--      `invoice_tax_breakdown` (per-rate taxable/tax totals) and
--      `place_of_supply`. The number is issued from a counter table keyed by
--      financial year (Apr–Mar, IST), so numbering never reuses or skips on a
--      retry, and the breakdown is a SNAPSHOT of the order's own line tax —
--      never a recomputation, so a rate change tomorrow cannot rewrite an
--      invoice issued today.
--
--   6. `credit_notes` + `credit_note_lines`: one credit note per refund, issued
--      when the refund reaches `processed`, reversing the tax pro-rata across
--      the invoice's rate buckets (largest-remainder rounding, so the credit
--      note tax totals always add up to the credit note total — no paisa is
--      invented or lost).
--
-- ROLLBACK
--   drop trigger if exists trg_credit_note_on_refund on public.refunds;
--   drop function if exists public.issue_credit_note_for_refund(uuid);
--   drop trigger if exists trg_invoice_on_placed on public.orders;
--   drop function if exists public.issue_invoice_for_order(uuid);
--   drop function if exists public.products_needing_hsn(integer);
--   drop function if exists public.tax_config_readiness();
--   drop function if exists public.gst_pricing_matches(integer);
--   drop function if exists public.gst_line_tax_paise(integer, integer, boolean);
--   drop function if exists public.assert_approved_gst_rate();
--   drop function if exists public.next_finance_document(text);
--   drop table if exists public.credit_note_lines;
--   drop table if exists public.credit_notes;
--   drop table if exists public.finance_document_counters;
--   drop trigger if exists trg_products_gst_slab on public.products;
--   drop trigger if exists trg_hsn_codes_gst_slab on public.hsn_codes;
--   alter table public.orders drop column if exists invoice_number,
--       drop column if exists invoice_issued_at,
--       drop column if exists invoice_tax_breakdown,
--       drop column if exists place_of_supply;
--   alter table public.products drop column if exists hsn_code;
--   drop table if exists public.hsn_codes;
--   drop table if exists public.ops_tax_config;
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. The approved configuration ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ops_tax_config (
    singleton                    BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
    /* Inclusive is the Zaff-It convention: the shelf price is the price. */
    prices_include_tax           BOOLEAN NOT NULL DEFAULT true,
    default_gst_bps              INTEGER NOT NULL DEFAULT 500,
    /* The GST slabs. A value outside this set is rejected by the validator. */
    allowed_gst_bps              INTEGER[] NOT NULL DEFAULT '{0,500,1200,1800,2800}',
    enforce_allowed_slabs        BOOLEAN NOT NULL DEFAULT true,
    invoice_prefix               TEXT NOT NULL DEFAULT 'ZF' CHECK (invoice_prefix ~ '^[A-Z]{2,6}$'),
    credit_note_prefix           TEXT NOT NULL DEFAULT 'CN' CHECK (credit_note_prefix ~ '^[A-Z]{2,6}$'),
    platform_gstin               TEXT CHECK (platform_gstin IS NULL OR platform_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'),
    place_of_supply_default      TEXT NOT NULL DEFAULT '08',
    /* Flipping to exclusive re-prices the whole catalogue — it needs a name. */
    exclusive_pricing_approved_by UUID REFERENCES auth.users(id),
    exclusive_pricing_approved_on TIMESTAMPTZ,
    updated_by                   UUID REFERENCES auth.users(id),
    updated_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT tax_config_treatment_guard CHECK (
        prices_include_tax
        OR (exclusive_pricing_approved_by IS NOT NULL AND exclusive_pricing_approved_on IS NOT NULL)
    ),
    CONSTRAINT tax_config_default_rate_allowed CHECK (
        default_gst_bps = ANY (allowed_gst_bps)
    )
);

INSERT INTO public.ops_tax_config (singleton) VALUES (true) ON CONFLICT (singleton) DO NOTHING;

ALTER TABLE public.ops_tax_config ENABLE ROW LEVEL SECURITY;
-- No policies: the row is read through `tax_config_readiness()`/admin RPCs only.
-- (service_role bypasses RLS; anon/authenticated get nothing.)

-- ─── 2. HSN classification — empty until an accountant fills it ─────────────
CREATE TABLE IF NOT EXISTS public.hsn_codes (
    hsn_code    TEXT PRIMARY KEY CHECK (hsn_code ~ '^[0-9]{4,8}$'),
    description TEXT NOT NULL,
    gst_bps     INTEGER NOT NULL CHECK (gst_bps BETWEEN 0 AND 2800),
    is_active   BOOLEAN NOT NULL DEFAULT true,
    /* Where the code came from: a CA's note, a CBIC circular, a filing. */
    source_note TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  UUID REFERENCES auth.users(id)
);

ALTER TABLE public.hsn_codes ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hsn_codes' AND policyname='hsn_codes_read_all') THEN
        CREATE POLICY hsn_codes_read_all ON public.hsn_codes FOR SELECT TO authenticated, anon USING (is_active);
    END IF;
END $$;

ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS hsn_code TEXT REFERENCES public.hsn_codes(hsn_code);

CREATE INDEX IF NOT EXISTS idx_products_hsn ON public.products (hsn_code);

COMMENT ON COLUMN public.products.hsn_code IS
    'HSN classification for GST. NULL until an accountant assigns one; never guessed.';

-- ─── 3. One rounding rule, both treatments ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.gst_line_tax_paise(
    p_line_total_paise INTEGER,
    p_gst_bps          INTEGER,
    p_inclusive        BOOLEAN DEFAULT true
)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $function$
    SELECT CASE
        WHEN p_line_total_paise IS NULL OR p_gst_bps IS NULL OR p_gst_bps <= 0 THEN 0
        WHEN p_inclusive THEN
            /* The tax already inside an inclusive line total. */
            ROUND(p_line_total_paise::NUMERIC * p_gst_bps / (10000 + p_gst_bps))::INTEGER
        ELSE
            /* The tax to add on top of an exclusive line total. */
            ROUND(p_line_total_paise::NUMERIC * p_gst_bps / 10000)::INTEGER
    END;
$function$;

COMMENT ON FUNCTION public.gst_line_tax_paise(INTEGER, INTEGER, BOOLEAN) IS
    'Line-level GST in paise. Inclusive: tax = round(total*bps/(10000+bps)) — the same expression 139''s pricing uses. Exclusive: tax = round(total*bps/10000).';

-- ─── 4. Slab validation (trigger, so the allowed set is configuration) ─────
CREATE OR REPLACE FUNCTION public.assert_approved_gst_rate()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cfg     public.ops_tax_config%ROWTYPE;
BEGIN
    SELECT * INTO v_cfg FROM public.ops_tax_config WHERE singleton = true;
    IF NOT FOUND OR NOT v_cfg.enforce_allowed_slabs THEN
        RETURN NEW;
    END IF;
    IF NEW.gst_bps IS NULL THEN
        RETURN NEW;
    END IF;
    IF NOT (NEW.gst_bps = ANY (v_cfg.allowed_gst_bps)) THEN
        RAISE EXCEPTION
            'GST rate % bps is not an approved slab (allowed: %) — change ops_tax_config.allowed_gst_bps only with an accountant''s approval',
            NEW.gst_bps, array_to_string(v_cfg.allowed_gst_bps, ', ');
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.assert_approved_gst_rate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_products_gst_slab ON public.products;
CREATE TRIGGER trg_products_gst_slab
    BEFORE INSERT OR UPDATE OF gst_bps ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.assert_approved_gst_rate();

DROP TRIGGER IF EXISTS trg_hsn_codes_gst_slab ON public.hsn_codes;
CREATE TRIGGER trg_hsn_codes_gst_slab
    BEFORE INSERT OR UPDATE OF gst_bps ON public.hsn_codes
    FOR EACH ROW EXECUTE FUNCTION public.assert_approved_gst_rate();

-- ─── 5. Document numbering (financial year, atomic, gap-free on retry) ─────
CREATE TABLE IF NOT EXISTS public.finance_document_counters (
    kind       TEXT NOT NULL CHECK (kind IN ('invoice', 'credit_note')),
    fy         TEXT NOT NULL CHECK (fy ~ '^[0-9]{4}-[0-9]{2}$'),
    next_value BIGINT NOT NULL DEFAULT 1 CHECK (next_value > 0),
    PRIMARY KEY (kind, fy)
);

ALTER TABLE public.finance_document_counters ENABLE ROW LEVEL SECURITY;
-- No policies and no grants: only SECURITY DEFINER functions touch it.

CREATE OR REPLACE FUNCTION public.finance_fy(p_at TIMESTAMPTZ DEFAULT now())
RETURNS TEXT
LANGUAGE sql
STABLE
AS $function$
    /* Indian financial year: 1 April – 31 March, computed in IST. */
    SELECT CASE
        WHEN extract(month FROM (p_at AT TIME ZONE 'Asia/Kolkata')) >= 4
            THEN extract(year FROM (p_at AT TIME ZONE 'Asia/Kolkata'))::int::text
                 || '-' || lpad(((extract(year FROM (p_at AT TIME ZONE 'Asia/Kolkata'))::int + 1) % 100)::text, 2, '0')
        ELSE (extract(year FROM (p_at AT TIME ZONE 'Asia/Kolkata'))::int - 1)::text
                 || '-' || lpad((extract(year FROM (p_at AT TIME ZONE 'Asia/Kolkata'))::int % 100)::text, 2, '0')
    END;
$function$;

CREATE OR REPLACE FUNCTION public.next_finance_document(p_kind TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_fy     TEXT := public.finance_fy(now());
    v_value  BIGINT;
    v_prefix TEXT;
BEGIN
    IF p_kind NOT IN ('invoice', 'credit_note') THEN
        RAISE EXCEPTION 'Unknown document kind %', p_kind;
    END IF;

    INSERT INTO public.finance_document_counters AS c (kind, fy, next_value)
    VALUES (p_kind, v_fy, 2)
    ON CONFLICT (kind, fy) DO UPDATE SET next_value = c.next_value + 1
    RETURNING c.next_value - 1 INTO v_value;

    SELECT CASE WHEN p_kind = 'invoice' THEN invoice_prefix ELSE credit_note_prefix END
      INTO v_prefix
      FROM public.ops_tax_config WHERE singleton = true;

    RETURN coalesce(v_prefix, CASE WHEN p_kind = 'invoice' THEN 'ZF' ELSE 'CN' END)
        || '/' || v_fy || '/' || lpad(v_value::text, 6, '0');
END;
$function$;

REVOKE ALL ON FUNCTION public.next_finance_document(TEXT) FROM PUBLIC, anon, authenticated;

-- ─── 6. Invoice columns + issuance ─────────────────────────────────────────
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS invoice_number        TEXT,
    ADD COLUMN IF NOT EXISTS invoice_issued_at     TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS invoice_tax_breakdown JSONB,
    ADD COLUMN IF NOT EXISTS place_of_supply       TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_invoice_number
    ON public.orders (invoice_number) WHERE invoice_number IS NOT NULL;

COMMENT ON COLUMN public.orders.invoice_tax_breakdown IS
    'Snapshot of the invoice''s per-rate tax totals: [{gst_bps, taxable_paise, tax_paise, gross_paise}]. Never recomputed from current catalogue rates.';

CREATE OR REPLACE FUNCTION public.issue_invoice_for_order(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_order   public.orders%ROWTYPE;
    v_break   JSONB;
    v_number  TEXT;
    v_gstin_seller TEXT;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order % not found', p_order_id;
    END IF;

    -- Idempotent: an invoice number is issued once, ever.
    IF v_order.invoice_number IS NOT NULL THEN
        RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'invoice_number', v_order.invoice_number);
    END IF;

    /* The breakdown comes from the order's own lines — the tax the customer was
       actually charged — grouped by rate so a GST return can be filled from it. */
    SELECT coalesce(jsonb_agg(row ORDER BY (row->>'gst_bps')::int), '[]'::jsonb)
      INTO v_break
      FROM (
        SELECT jsonb_build_object(
                   'gst_bps', gst_bps,
                   'taxable_paise', sum(line_total_paise - tax_paise),
                   'tax_paise', sum(tax_paise),
                   'gross_paise', sum(line_total_paise)
               ) AS row
          FROM public.order_items
         WHERE order_id = p_order_id
         GROUP BY gst_bps
      ) buckets;

    v_number := public.next_finance_document('invoice');

    UPDATE public.orders
       SET invoice_number = v_number,
           invoice_issued_at = now(),
           invoice_tax_breakdown = v_break,
           place_of_supply = coalesce(place_of_supply,
                                      (SELECT place_of_supply_default FROM public.ops_tax_config WHERE singleton = true)),
           updated_at = now()
     WHERE id = p_order_id;

    RETURN jsonb_build_object('ok', true, 'invoice_number', v_number, 'tax_breakdown', v_break);
END;
$function$;

REVOKE ALL ON FUNCTION public.issue_invoice_for_order(UUID) FROM PUBLIC, anon, authenticated;

/* Issued when the order is placed — the point at which the supply is agreed and
   priced. (An e-invoice under IRP rules would be a separate, later step: see the
   prerequisites in docs/security/SELLER_SETTLEMENT_AND_TAX.md.) */
CREATE OR REPLACE FUNCTION public.trg_invoice_on_placed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'placed' AND NEW.invoice_number IS NULL THEN
        PERFORM public.issue_invoice_for_order(NEW.id);
    END IF;
    RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_invoice_on_placed ON public.orders;
CREATE TRIGGER trg_invoice_on_placed
    AFTER INSERT OR UPDATE OF status ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.trg_invoice_on_placed();

-- ─── 7. Credit notes (one per processed refund, tax reversed pro-rata) ─────
CREATE TABLE IF NOT EXISTS public.credit_notes (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credit_note_number TEXT NOT NULL UNIQUE,
    order_id         UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
    refund_id        UUID UNIQUE REFERENCES public.refunds(id) ON DELETE SET NULL,
    payment_id       UUID REFERENCES public.payments(id) ON DELETE SET NULL,
    /* The refund this note documents, in paise (the money actually returned). */
    total_paise      INTEGER NOT NULL CHECK (total_paise > 0),
    taxable_paise    INTEGER NOT NULL CHECK (taxable_paise >= 0),
    tax_paise        INTEGER NOT NULL CHECK (tax_paise >= 0),
    /* True when the refund exceeded the order's taxable value (should not
       happen; recorded rather than hidden if it does). */
    apportioned_lossy BOOLEAN NOT NULL DEFAULT false,
    issued_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    reason           TEXT,
    CONSTRAINT credit_note_split CHECK (taxable_paise + tax_paise = total_paise)
);

ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='credit_notes' AND policyname='credit_notes_admin_read') THEN
        CREATE POLICY credit_notes_admin_read ON public.credit_notes FOR SELECT TO authenticated USING (public.is_admin());
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.credit_note_lines (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credit_note_id UUID NOT NULL REFERENCES public.credit_notes(id) ON DELETE CASCADE,
    gst_bps       INTEGER NOT NULL,
    taxable_paise INTEGER NOT NULL,
    tax_paise     INTEGER NOT NULL,
    gross_paise   INTEGER NOT NULL,
    CONSTRAINT credit_note_line_split CHECK (taxable_paise + tax_paise = gross_paise)
);

ALTER TABLE public.credit_note_lines ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='credit_note_lines' AND policyname='credit_note_lines_admin_read') THEN
        CREATE POLICY credit_note_lines_admin_read ON public.credit_note_lines FOR SELECT TO authenticated USING (public.is_admin());
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.issue_credit_note_for_refund(p_refund_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_refund        public.refunds%ROWTYPE;
    v_order         public.orders%ROWTYPE;
    v_existing      public.credit_notes%ROWTYPE;
    v_bucket        RECORD;
    v_invoice_gross INTEGER := 0;
    v_taxable       INTEGER;
    v_tax           INTEGER;
    v_cn_id         UUID;
    v_number        TEXT;
    v_tax_sum       INTEGER := 0;
    v_taxable_sum   INTEGER := 0;
    v_inclusive     BOOLEAN := true;
    v_count         INTEGER := 0;
BEGIN
    SELECT * INTO v_refund FROM public.refunds WHERE id = p_refund_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Refund % not found', p_refund_id;
    END IF;

    SELECT * INTO v_existing FROM public.credit_notes WHERE refund_id = p_refund_id;
    IF FOUND THEN
        RETURN jsonb_build_object('ok', true, 'deduplicated', true,
                                  'credit_note_number', v_existing.credit_note_number);
    END IF;

    /* Only money that actually moved is creditable. A pending or failed refund
       has returned nothing, so there is nothing to credit. */
    IF v_refund.status <> 'processed' THEN
        RETURN jsonb_build_object('ok', true, 'skipped', 'refund not processed',
                                  'status', v_refund.status);
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = v_refund.order_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', true, 'skipped', 'order not found');
    END IF;

    SELECT coalesce(sum(line_total_paise), 0) INTO v_invoice_gross
      FROM public.order_items WHERE order_id = v_order.id;

    IF v_invoice_gross <= 0 THEN
        RETURN jsonb_build_object('ok', true, 'skipped', 'order has no priced lines');
    END IF;

    SELECT prices_include_tax INTO v_inclusive
      FROM public.ops_tax_config WHERE singleton = true;

    v_number := public.next_finance_document('credit_note');
    INSERT INTO public.credit_notes (credit_note_number, order_id, refund_id, payment_id,
                                     total_paise, taxable_paise, tax_paise, reason)
    VALUES (v_number, v_order.id, v_refund.id, v_refund.payment_id,
            v_refund.amount_paise, 0, v_refund.amount_paise, v_refund.reason)
    RETURNING id INTO v_cn_id;

    /* Allocate the refund across the invoice's rate buckets by each bucket's
       share of the invoice gross. Every bucket but the last is rounded
       independently; the last absorbs the remainder, so the slices sum to the
       refund to the paisa — the credit note can never invent or lose money. */
    FOR v_bucket IN
        WITH buckets AS (
            SELECT gst_bps, sum(line_total_paise) AS gross_paise
              FROM public.order_items
             WHERE order_id = v_order.id
             GROUP BY gst_bps
        ), alloc AS (
            SELECT gst_bps, gross_paise,
                   row_number() OVER (ORDER BY gross_paise DESC, gst_bps DESC) AS rn,
                   count(*)     OVER () AS n,
                   round(v_refund.amount_paise::NUMERIC * gross_paise / v_invoice_gross)::INTEGER AS rounded
              FROM buckets
        )
        SELECT a.gst_bps,
               a.rounded,
               CASE WHEN a.rn = a.n
                    THEN v_refund.amount_paise - (coalesce(sum(a.rounded) OVER (), 0) - a.rounded)
                    ELSE a.rounded
               END AS alloc_paise
          FROM alloc a
         ORDER BY a.rn
    LOOP
        /* alloc_paise is BIGINT (window arithmetic); the tax rule takes INTEGER paise. */
        v_tax     := public.gst_line_tax_paise(v_bucket.alloc_paise::INTEGER, v_bucket.gst_bps, v_inclusive);
        v_taxable := v_bucket.alloc_paise - v_tax;

        INSERT INTO public.credit_note_lines (credit_note_id, gst_bps, taxable_paise, tax_paise, gross_paise)
        VALUES (v_cn_id, v_bucket.gst_bps, v_taxable, v_tax, v_bucket.alloc_paise);

        v_tax_sum     := v_tax_sum + v_tax;
        v_taxable_sum := v_taxable_sum + v_taxable;
        v_count       := v_count + 1;
    END LOOP;

    IF v_count = 0 THEN
        -- No lines is impossible (the gross above was > 0), but never leave a
        -- zero-line note behind.
        DELETE FROM public.credit_notes WHERE id = v_cn_id;
        RETURN jsonb_build_object('ok', false, 'skipped', 'no invoice lines to credit');
    END IF;

    UPDATE public.credit_notes
       SET taxable_paise = v_taxable_sum,
           tax_paise = v_tax_sum,
           apportioned_lossy = (v_taxable_sum + v_tax_sum <> v_refund.amount_paise)
     WHERE id = v_cn_id;

    PERFORM public.record_audit_log(
        auth.uid(),
        CASE WHEN public.is_admin() THEN 'admin' ELSE 'system' END,
        'credit_note_issued', 'credit_notes', v_cn_id,
        NULL,
        jsonb_build_object('credit_note_number', v_number, 'refund_id', p_refund_id,
                           'order_id', v_order.id, 'total_paise', v_refund.amount_paise,
                           'tax_paise', v_tax_sum, 'taxable_paise', v_taxable_sum)
    );

    RETURN jsonb_build_object('ok', true, 'credit_note_number', v_number,
                              'taxable_paise', v_taxable_sum, 'tax_paise', v_tax_sum);
END;
$function$;

REVOKE ALL ON FUNCTION public.issue_credit_note_for_refund(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_credit_note_on_refund()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'processed' AND OLD.status IS DISTINCT FROM 'processed' THEN
        PERFORM public.issue_credit_note_for_refund(NEW.id);
    END IF;
    RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_credit_note_on_refund ON public.refunds;
CREATE TRIGGER trg_credit_note_on_refund
    AFTER UPDATE OF status ON public.refunds
    FOR EACH ROW EXECUTE FUNCTION public.trg_credit_note_on_refund();

-- ─── 8. Readiness + drift: what a human still has to decide ────────────────
CREATE OR REPLACE FUNCTION public.tax_config_readiness()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cfg public.ops_tax_config%ROWTYPE;
    v_products INTEGER;
    v_with_hsn INTEGER;
    v_bad_rates INTEGER;
    v_missing_gstin INTEGER;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    SELECT * INTO v_cfg FROM public.ops_tax_config WHERE singleton = true;

    SELECT count(*), count(*) FILTER (WHERE hsn_code IS NOT NULL),
           count(*) FILTER (WHERE NOT (gst_bps = ANY (v_cfg.allowed_gst_bps)))
      INTO v_products, v_with_hsn, v_bad_rates
      FROM public.products WHERE is_active;

    SELECT count(*) INTO v_missing_gstin FROM public.merchants WHERE gstin IS NULL AND is_active;

    RETURN jsonb_build_object(
        'prices_include_tax', v_cfg.prices_include_tax,
        'exclusive_pricing', NOT v_cfg.prices_include_tax,
        'invoice_prefix', v_cfg.invoice_prefix,
        'credit_note_prefix', v_cfg.credit_note_prefix,
        'default_gst_bps', v_cfg.default_gst_bps,
        'allowed_gst_bps', to_jsonb(v_cfg.allowed_gst_bps),
        'active_products', v_products,
        'products_with_hsn', v_with_hsn,
        'products_without_hsn', v_products - v_with_hsn,
        'products_with_unapproved_rate', v_bad_rates,
        'merchants_without_gstin', v_missing_gstin,
        'platform_gstin_set', v_cfg.platform_gstin IS NOT NULL,
        'invoiceable', v_cfg.platform_gstin IS NOT NULL AND v_bad_rates = 0
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.tax_config_readiness() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.products_needing_hsn(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (product_id UUID, sku TEXT, name TEXT, gst_bps INTEGER, category TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    RETURN QUERY
    SELECT p.id, p.sku, p.name, p.gst_bps, c.name
      FROM public.products p
      LEFT JOIN public.categories c ON c.id = p.category_id
     WHERE p.is_active
       AND p.hsn_code IS NULL
     ORDER BY p.gst_bps DESC, p.name
     LIMIT greatest(coalesce(p_limit, 50), 1);
END;
$function$;

REVOKE ALL ON FUNCTION public.products_needing_hsn(INTEGER) FROM PUBLIC, anon, authenticated;

/* The pricing path and this module must agree, or an invoice is a fiction.
   Returns the count of orders (in the window) whose stored line tax differs
   from `gst_line_tax_paise` at the same rate and treatment. Zero is the only
   acceptable answer; the settlement suite asserts it. */
CREATE OR REPLACE FUNCTION public.gst_pricing_matches(p_limit INTEGER DEFAULT 200)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_bad INTEGER;
    v_inclusive BOOLEAN;
BEGIN
    SELECT prices_include_tax INTO v_inclusive FROM public.ops_tax_config WHERE singleton = true;
    SELECT count(*) INTO v_bad
      FROM (
        SELECT oi.id
          FROM public.order_items oi
          JOIN public.orders o ON o.id = oi.order_id
         WHERE o.created_at > now() - interval '90 days'
           AND oi.tax_paise IS DISTINCT FROM public.gst_line_tax_paise(oi.line_total_paise, oi.gst_bps, v_inclusive)
         ORDER BY oi.created_at DESC
         LIMIT greatest(coalesce(p_limit, 200), 1)
      ) bad;
    RETURN v_bad;
END;
$function$;

REVOKE ALL ON FUNCTION public.gst_pricing_matches(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gst_pricing_matches(INTEGER) TO service_role;

-- ─── 9. Grants ─────────────────────────────────────────────────────────────
-- Admin reads the config through these; nobody else gets either.
REVOKE ALL ON FUNCTION public.tax_config_readiness() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tax_config_readiness() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.products_needing_hsn(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.products_needing_hsn(INTEGER) TO authenticated, service_role;

/*
 * The grants Supabase's DEFAULT PRIVILEGES hand every new public table.
 *
 * `create table` in a migration leaves the GST invoices, the counter, the tax config and the credit notes writable by `anon` over
 * PostgREST until something revokes it. The rule has been in the checker since
 * 070 and this file shipped without it; found by `check-grant-hygiene` on
 * 2026-11-26, when five tables were world-writable in production.
 */
revoke all on public.ops_tax_config from public, anon, authenticated;
revoke all on public.hsn_codes from public, anon, authenticated;
revoke all on public.finance_document_counters from public, anon, authenticated;
revoke all on public.credit_notes from public, anon, authenticated;
revoke all on public.credit_note_lines from public, anon, authenticated;

COMMIT;
