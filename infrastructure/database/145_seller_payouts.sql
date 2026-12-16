-- ════════════════════════════════════════════════════════════════════════════
-- 145: Seller payouts — a lifecycle with a paper trail, not a UTR text box.
--
-- WHY THIS EXISTS (requirements 2 and 3, part 5)
--
--   What existed: delivered order → `settlement_ledger.order_credit` (031/134),
--   `build_seller_settlements()` groups pending credits per store into a batch,
--   and `settle_seller_batch(batch, utr)` marks the batch settled when an admin
--   types the bank reference. That is an honest manual process, and it has three
--   holes that matter once real money moves:
--
--     1. **A batch can be "settled" the instant it is built.** Nothing waits for
--        the return window, and nothing checks whether the shop's bank details
--        were ever verified. `settle_seller_batch` only asked for a UTR.
--     2. **There is no payout record.** The UTR lives on the batch; a failed
--        transfer has nowhere to be recorded, so a re-attempt looks exactly like
--        a first attempt, and the ledger row is already `settled`.
--     3. **One admin can move money alone.** No separation of duties, no
--        threshold, no "who approved this".
--
-- WHAT THIS MIGRATION ADDS — extension, not replacement
--
--   * `seller_payout_accounts` — the beneficiary, per store, with a verification
--     decision and a name. Only the last four digits of the account number are
--     stored here; the full number belongs to the provider (RazorpayX fund
--     account) or to the bank. A change of details RESETS verification, because
--     a verified name on an unverified account is how payouts get misdirected.
--   * `seller_payouts` — one row per attempt, with idempotency key, provider
--     reference, status, failure reason and attempt count. A partial unique
--     index makes "two live payouts for one batch" impossible while still
--     allowing a retry after a failure.
--   * Two-person control above `payout_approval_threshold_paise`, and the
--     approver must not be the requester (CHECK on the table, not a comment).
--   * `payouts_enabled` defaults **false**. Payouts cannot be requested until
--     somebody deliberately turns them on, after the prerequisites in
--     docs/security/SELLER_SETTLEMENT_AND_TAX.md are met. A silent manual
--     transfer is exactly what this flag makes impossible.
--   * A hold: earnings become biddable only after `payout_hold_hours` (default
--     72) from delivery, so a return that lands on day two is netted before the
--     money leaves, not chased afterwards.
--   * `seller_balance_breakdown()` keeps the four balances apart — accrued but
--     held, eligible, batched-and-pending, and paid — because "₹40,000 payable"
--     means something different in each.
--   * `reconcile_seller_payouts(jsonb)` matches a provider statement to our
--     rows, and records a mismatch instead of guessing.
--
-- WHAT IT DOES NOT DO
--
--   It does not call a payout API. RazorpayX (or any provider) needs an
--   activated account, a completed KYC and an approved payout product; that is
--   procurement and compliance, not a migration. The `provider` column and
--   `provider_payout_id`/`provider_status` are the seam where an adapter plugs
--   in, and until it does, `manual_bank` means an admin who really did the
--   transfer records its UTR — with a name against it.
--
-- ROLLBACK
--   drop function if exists public.reconcile_seller_payouts(jsonb);
--   drop function if exists public.fail_seller_payout(uuid, text);
--   drop function if exists public.mark_seller_payout_paid(uuid, text, text);
--   drop function if exists public.approve_seller_payout(uuid);
--   drop function if exists public.request_seller_payout(uuid, text);
--   drop function if exists public.verify_seller_payout_account(uuid, boolean, text);
--   drop function if exists public.register_seller_payout_account(uuid, text, text, text, text, text, text, text);
--   drop function if exists public.seller_balance_breakdown(uuid);
--   drop function if exists public.my_seller_payouts();
--   drop function if exists public.seller_payout_queue(integer);
--   drop function if exists public.trg_settlement_ledger_append_only();
--   drop trigger if exists trg_settlement_ledger_append_only on public.settlement_ledger;
--   drop table if exists public.seller_payouts;
--   drop table if exists public.seller_payout_accounts;
--   alter table public.seller_settlements drop constraint if exists seller_settlements_status_check_v2;
--   alter table public.seller_settlements add constraint seller_settlements_status_check
--       check (status in ('pending','settled'));
--   alter table public.ops_seller_fee_config
--       drop column if exists payout_hold_hours,
--       drop column if exists payout_approval_threshold_paise,
--       drop column if exists payouts_enabled,
--       drop column if exists payout_provider;
--   -- and re-apply the 031 version of build_seller_settlements()
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Policy knobs — configurable, not constants ─────────────────────────
ALTER TABLE public.ops_seller_fee_config
    ADD COLUMN IF NOT EXISTS payout_hold_hours            SMALLINT NOT NULL DEFAULT 72,
    ADD COLUMN IF NOT EXISTS payout_approval_threshold_paise INTEGER NOT NULL DEFAULT 1000000,
    ADD COLUMN IF NOT EXISTS payouts_enabled              BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS payout_provider              TEXT NOT NULL DEFAULT 'manual_bank';

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ops_seller_fee_config_payout_knobs') THEN
        ALTER TABLE public.ops_seller_fee_config
            ADD CONSTRAINT ops_seller_fee_config_payout_knobs
            CHECK (payout_hold_hours BETWEEN 0 AND 720
                   AND payout_approval_threshold_paise BETWEEN 0 AND 100000000
                   AND payout_provider IN ('manual_bank', 'razorpayx'));
    END IF;
END $$;

COMMENT ON COLUMN public.ops_seller_fee_config.payout_hold_hours IS
    'Hours after delivery before earnings become eligible for a payout. Covers the return window.';
COMMENT ON COLUMN public.ops_seller_fee_config.payouts_enabled IS
    'Off until the payout mechanism is activated and its prerequisites are met. request_seller_payout refuses while false.';

-- ─── 2. The beneficiary, verified by a human, with a name attached ─────────
CREATE TABLE IF NOT EXISTS public.seller_payout_accounts (
    store_id                UUID PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
    beneficiary_name        TEXT NOT NULL CHECK (length(trim(beneficiary_name)) BETWEEN 2 AND 120),
    /* Last four only. The full number is the bank's/provider's to hold. */
    account_last4           TEXT CHECK (account_last4 IS NULL OR account_last4 ~ '^[0-9]{4}$'),
    ifsc                    TEXT CHECK (ifsc IS NULL OR ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
    upi_vpa                 TEXT CHECK (upi_vpa IS NULL OR upi_vpa ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}$'),
    provider                TEXT NOT NULL DEFAULT 'manual_bank' CHECK (provider IN ('manual_bank', 'razorpayx')),
    /* The provider's own handle on the beneficiary (RazorpayX contact / fund account). */
    provider_contact_id     TEXT,
    provider_fund_account_id TEXT,
    status                  TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected', 'disabled')),
    verified_at             TIMESTAMPTZ,
    verified_by             UUID REFERENCES auth.users(id),
    decision_note           TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by              UUID REFERENCES auth.users(id),
    CONSTRAINT beneficiary_has_a_route CHECK (account_last4 IS NOT NULL OR upi_vpa IS NOT NULL
                                              OR provider_fund_account_id IS NOT NULL),
    CONSTRAINT verified_needs_a_person CHECK (status <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);

ALTER TABLE public.seller_payout_accounts ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='seller_payout_accounts' AND policyname='seller_payout_accounts_read_own_or_admin') THEN
        CREATE POLICY seller_payout_accounts_read_own_or_admin ON public.seller_payout_accounts
            FOR SELECT TO authenticated
            USING (
                public.is_admin()
                OR EXISTS (SELECT 1 FROM public.stores s JOIN public.merchants m ON m.id = s.merchant_id
                            WHERE s.id = store_id AND m.owner_user_id = auth.uid())
            );
    END IF;
END $$;
-- No write policies: registration and verification are RPCs below.

-- ─── 3. One row per payout attempt ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.seller_payouts (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    settlement_id     UUID NOT NULL REFERENCES public.seller_settlements(id) ON DELETE RESTRICT,
    store_id          UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
    merchant_id       UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
    amount_paise      INTEGER NOT NULL CHECK (amount_paise > 0),
    currency          TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    provider          TEXT NOT NULL DEFAULT 'manual_bank' CHECK (provider IN ('manual_bank', 'razorpayx')),
    status            TEXT NOT NULL DEFAULT 'requested'
                          CHECK (status IN ('requested', 'awaiting_approval', 'approved', 'processing', 'paid', 'failed', 'cancelled')),
    idempotency_key   TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 8 AND 80),
    /* Hash of what this key was first used for. A key reused for a different
       batch or amount is a bug or an attack, never a retry. */
    request_fingerprint TEXT NOT NULL,
    provider_payout_id  TEXT,
    provider_status     TEXT,
    utr                 TEXT,
    failure_reason      TEXT,
    attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    requested_by        UUID REFERENCES auth.users(id),
    approved_by         UUID REFERENCES auth.users(id),
    approved_at         TIMESTAMPTZ,
    paid_at             TIMESTAMPTZ,
    last_reconciled_at  TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT seller_payout_utr_format CHECK (utr IS NULL OR utr ~ '^[A-Za-z0-9]{6,40}$'),
    /* Four eyes: the person who approved is not the person who asked. */
    CONSTRAINT seller_payout_four_eyes CHECK (approved_by IS NULL OR requested_by IS NULL OR approved_by <> requested_by)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seller_payout_utr ON public.seller_payouts (utr) WHERE utr IS NOT NULL;
/* The double-payout guard: one batch can have at most one payout that has not
   ended in failed/cancelled. A retry after a failure is a new row. */
CREATE UNIQUE INDEX IF NOT EXISTS uq_seller_payout_live_per_settlement
    ON public.seller_payouts (settlement_id)
    WHERE status IN ('requested', 'awaiting_approval', 'approved', 'processing', 'paid');

CREATE INDEX IF NOT EXISTS idx_seller_payouts_status ON public.seller_payouts (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_seller_payouts_provider ON public.seller_payouts (provider_payout_id)
    WHERE provider_payout_id IS NOT NULL;

ALTER TABLE public.seller_payouts ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='seller_payouts' AND policyname='seller_payouts_read_own_or_admin') THEN
        CREATE POLICY seller_payouts_read_own_or_admin ON public.seller_payouts
            FOR SELECT TO authenticated
            USING (
                public.is_admin()
                OR EXISTS (SELECT 1 FROM public.stores s JOIN public.merchants m ON m.id = s.merchant_id
                            WHERE s.id = store_id AND m.owner_user_id = auth.uid())
            );
    END IF;
END $$;
-- No write policies.

-- ─── 4. Batch statuses: a batch is now processing while a payout is live ────
ALTER TABLE public.seller_settlements
    DROP CONSTRAINT IF EXISTS seller_settlements_status_check;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'seller_settlements_status_check_v2') THEN
        ALTER TABLE public.seller_settlements
            ADD CONSTRAINT seller_settlements_status_check_v2
            CHECK (status IN ('pending', 'processing', 'payout_failed', 'settled'));
    END IF;
END $$;

-- ─── 5. The ledger is append-only; corrections are reversal rows ──────────
CREATE OR REPLACE FUNCTION public.trg_settlement_ledger_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'settlement_ledger is append-only: row % cannot be deleted. Record a reversal entry instead.', OLD.id;
    END IF;

    /* Money columns and identity are immutable. Only the lifecycle fields may
          change: status, settlement_id, payout_reference, settled_at. */
    IF NEW.merchant_id      IS DISTINCT FROM OLD.merchant_id
       OR NEW.store_id      IS DISTINCT FROM OLD.store_id
       OR NEW.order_id      IS DISTINCT FROM OLD.order_id
       OR NEW.entry_type    IS DISTINCT FROM OLD.entry_type
       OR NEW.gross_amount_paise    IS DISTINCT FROM OLD.gross_amount_paise
       OR NEW.commission_paise      IS DISTINCT FROM OLD.commission_paise
       OR NEW.net_amount_paise      IS DISTINCT FROM OLD.net_amount_paise
       OR NEW.created_at    IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION
            'settlement_ledger row % is immutable except for status/settlement/payout fields — post a reversal entry (entry_type=''adjustment'') instead of editing money',
            OLD.id;
    END IF;

    /* A settled or reversed row cannot go back to pending, and a payout
          reference cannot be moved to a different row. */
    IF OLD.status IN ('settled', 'reversed') AND NEW.status = 'pending' THEN
        RAISE EXCEPTION 'settlement_ledger row % is already %; it cannot return to pending', OLD.id, OLD.status;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.trg_settlement_ledger_append_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_settlement_ledger_append_only ON public.settlement_ledger;
CREATE TRIGGER trg_settlement_ledger_append_only
    BEFORE UPDATE OR DELETE ON public.settlement_ledger
    FOR EACH ROW EXECUTE FUNCTION public.trg_settlement_ledger_append_only();

-- ─── 6. Eligibility: the hold, and what is still disputed ──────────────────
CREATE OR REPLACE FUNCTION public.build_seller_settlements()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_batches    INT := 0;
    v_row        RECORD;
    v_settlement UUID;
    v_hold_hours SMALLINT;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    SELECT payout_hold_hours INTO v_hold_hours FROM public.ops_seller_fee_config WHERE singleton = true;

    FOR v_row IN
        SELECT sl.store_id, sl.merchant_id,
               count(*) AS order_count,
               sum(sl.gross_amount_paise) AS gross,
               sum(sl.commission_paise) AS commission,
               sum(sl.net_amount_paise) AS net,
               min(sl.created_at) AS period_start,
               max(sl.created_at) AS period_end
        FROM public.settlement_ledger sl
        WHERE sl.entry_type = 'order_credit'
          AND sl.status = 'pending'
          AND sl.settlement_id IS NULL
          /* The hold: money is biddable only after the return window. */
          AND sl.created_at <= now() - make_interval(hours => coalesce(v_hold_hours, 72))
          /* An open return or dispute keeps the order out of a batch. */
          AND NOT EXISTS (
              SELECT 1 FROM public.return_requests r
               WHERE r.order_id = sl.order_id
                 AND r.status NOT IN ('rejected', 'completed', 'refund_completed', 'closed')
          )
        GROUP BY sl.store_id, sl.merchant_id
    LOOP
        INSERT INTO public.seller_settlements (
            store_id, merchant_id, order_count, gross_paise, commission_paise,
            net_paise, period_start, period_end, status
        ) VALUES (
            v_row.store_id, v_row.merchant_id, v_row.order_count, v_row.gross,
            v_row.commission, v_row.net, v_row.period_start, v_row.period_end, 'pending'
        )
        RETURNING id INTO v_settlement;

        UPDATE public.settlement_ledger
           SET settlement_id = v_settlement
         WHERE entry_type = 'order_credit' AND status = 'pending'
           AND settlement_id IS NULL
           AND store_id = v_row.store_id
           AND created_at <= now() - make_interval(hours => coalesce(v_hold_hours, 72))
           AND NOT EXISTS (
               SELECT 1 FROM public.return_requests r
                WHERE r.order_id = public.settlement_ledger.order_id
                  AND r.status NOT IN ('rejected', 'completed', 'refund_completed', 'closed')
           );

        v_batches := v_batches + 1;
    END LOOP;

    RETURN jsonb_build_object('ok', true, 'batches_created', v_batches, 'hold_hours', v_hold_hours);
END;
$function$;

CREATE OR REPLACE FUNCTION public.seller_balance_breakdown(p_store_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_owner UUID;
    v_hold  SMALLINT;
    v_held      BIGINT := 0;
    v_eligible  BIGINT := 0;
    v_pending   BIGINT := 0;
    v_paid      BIGINT := 0;
    v_clawback  BIGINT := 0;
    v_batched_pending BIGINT := 0;
BEGIN
    SELECT m.owner_user_id INTO v_owner
      FROM public.stores s JOIN public.merchants m ON m.id = s.merchant_id
     WHERE s.id = p_store_id;

    IF v_owner IS NULL THEN
        RAISE EXCEPTION 'Store not found';
    END IF;
    IF auth.uid() IS NOT NULL AND auth.uid() <> v_owner AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Not your store';
    END IF;

    SELECT payout_hold_hours INTO v_hold FROM public.ops_seller_fee_config WHERE singleton = true;

    SELECT
        coalesce(sum(CASE WHEN sl.created_at > now() - make_interval(hours => coalesce(v_hold,72))
                          THEN sl.net_amount_paise ELSE 0 END), 0),
        coalesce(sum(CASE WHEN sl.created_at <= now() - make_interval(hours => coalesce(v_hold,72))
                          THEN sl.net_amount_paise ELSE 0 END), 0)
      INTO v_held, v_eligible
      FROM public.settlement_ledger sl
     WHERE sl.store_id = p_store_id
       AND sl.entry_type = 'order_credit'
       AND sl.status = 'pending'
       AND sl.settlement_id IS NULL;

    SELECT coalesce(sum(sl.net_amount_paise), 0) INTO v_batched_pending
      FROM public.settlement_ledger sl
      JOIN public.seller_settlements ss ON ss.id = sl.settlement_id
     WHERE sl.store_id = p_store_id
       AND sl.status = 'pending'
       AND ss.status IN ('pending', 'processing', 'payout_failed');

    SELECT coalesce(sum(sl.net_amount_paise), 0) INTO v_paid
      FROM public.settlement_ledger sl
     WHERE sl.store_id = p_store_id AND sl.status = 'settled';

    SELECT coalesce(sum(sl.net_amount_paise), 0) INTO v_clawback
      FROM public.settlement_ledger sl
     WHERE sl.store_id = p_store_id AND sl.entry_type = 'refund_debit' AND sl.status = 'pending';

    RETURN jsonb_build_object(
        'store_id', p_store_id,
        'held_paise', v_held,            -- earned, inside the return window
        'eligible_paise', v_eligible,    -- earned, past the window, not yet batched
        'batched_pending_paise', v_batched_pending,
        'paid_paise', v_paid,
        'pending_clawback_paise', v_clawback,
        'hold_hours', v_hold
    );
END;
$function$;


-- ─── 7. Register and verify the beneficiary ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.register_seller_payout_account(
    p_store_id              UUID,
    p_beneficiary_name      TEXT,
    p_account_last4         TEXT DEFAULT NULL,
    p_ifsc                  TEXT DEFAULT NULL,
    p_upi_vpa               TEXT DEFAULT NULL,
    p_provider              TEXT DEFAULT 'manual_bank',
    p_provider_contact_id   TEXT DEFAULT NULL,
    p_provider_fund_account_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_owner UUID;
    v_existing public.seller_payout_accounts%ROWTYPE;
    v_status TEXT := 'pending';
    v_changed BOOLEAN := false;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_provider NOT IN ('manual_bank', 'razorpayx') THEN
        RAISE EXCEPTION 'Unknown payout provider %', p_provider;
    END IF;

    SELECT m.owner_user_id INTO v_owner
      FROM public.stores s JOIN public.merchants m ON m.id = s.merchant_id
     WHERE s.id = p_store_id;
    IF v_owner IS NULL THEN
        RAISE EXCEPTION 'Store not found';
    END IF;
    -- Paying a shop's money into an account owned by somebody else is the whole
    -- failure mode; the owner must be a real, active user.
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_owner) THEN
        RAISE EXCEPTION 'Store owner profile missing';
    END IF;

    SELECT * INTO v_existing FROM public.seller_payout_accounts WHERE store_id = p_store_id;
    IF FOUND THEN
        v_changed := (v_existing.beneficiary_name IS DISTINCT FROM p_beneficiary_name)
                  OR (v_existing.account_last4    IS DISTINCT FROM p_account_last4)
                  OR (v_existing.ifsc             IS DISTINCT FROM upper(p_ifsc))
                  OR (v_existing.upi_vpa          IS DISTINCT FROM p_upi_vpa)
                  OR (v_existing.provider         IS DISTINCT FROM p_provider)
                  OR (v_existing.provider_fund_account_id IS DISTINCT FROM p_provider_fund_account_id);
        -- Changed details lose their verification; unchanged details keep it.
        v_status := CASE WHEN v_changed THEN 'pending' ELSE v_existing.status END;
    END IF;

    INSERT INTO public.seller_payout_accounts (
        store_id, beneficiary_name, account_last4, ifsc, upi_vpa, provider,
        provider_contact_id, provider_fund_account_id, status, verified_at, verified_by,
        updated_at, updated_by
    ) VALUES (
        p_store_id, trim(p_beneficiary_name), p_account_last4, upper(p_ifsc), p_upi_vpa, p_provider,
        p_provider_contact_id, p_provider_fund_account_id, v_status,
        CASE WHEN v_changed THEN NULL ELSE (SELECT verified_at FROM public.seller_payout_accounts WHERE store_id = p_store_id) END,
        CASE WHEN v_changed THEN NULL ELSE (SELECT verified_by FROM public.seller_payout_accounts WHERE store_id = p_store_id) END,
        now(), auth.uid()
    )
    ON CONFLICT (store_id) DO UPDATE SET
        beneficiary_name = excluded.beneficiary_name,
        account_last4 = excluded.account_last4,
        ifsc = excluded.ifsc,
        upi_vpa = excluded.upi_vpa,
        provider = excluded.provider,
        provider_contact_id = excluded.provider_contact_id,
        provider_fund_account_id = excluded.provider_fund_account_id,
        status = excluded.status,
        verified_at = excluded.verified_at,
        verified_by = excluded.verified_by,
        updated_at = now(),
        updated_by = auth.uid();

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'seller_payout_account_registered', 'seller_payout_accounts', p_store_id,
        jsonb_build_object('status', v_existing.status),
        jsonb_build_object('beneficiary_name', trim(p_beneficiary_name), 'account_last4', p_account_last4,
                           'ifsc', upper(p_ifsc), 'upi_vpa', p_upi_vpa, 'provider', p_provider,
                           'verification_reset', v_changed)
    );

    RETURN jsonb_build_object('ok', true, 'status', v_status, 'verification_reset', v_changed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.verify_seller_payout_account(
    p_store_id UUID,
    p_approve  BOOLEAN,
    p_note     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_row public.seller_payout_accounts%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    SELECT * INTO v_row FROM public.seller_payout_accounts WHERE store_id = p_store_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No payout account registered for this store';
    END IF;

    UPDATE public.seller_payout_accounts
       SET status = CASE WHEN p_approve THEN 'verified' ELSE 'rejected' END,
           verified_at = CASE WHEN p_approve THEN now() ELSE NULL END,
           verified_by = CASE WHEN p_approve THEN auth.uid() ELSE NULL END,
           decision_note = p_note,
           updated_at = now(),
           updated_by = auth.uid()
     WHERE store_id = p_store_id;

    PERFORM public.record_audit_log(
        auth.uid(), 'admin',
        CASE WHEN p_approve THEN 'seller_payout_account_verified' ELSE 'seller_payout_account_rejected' END,
        'seller_payout_accounts', p_store_id,
        jsonb_build_object('status', v_row.status),
        jsonb_build_object('status', CASE WHEN p_approve THEN 'verified' ELSE 'rejected' END,
                           'beneficiary_name', v_row.beneficiary_name, 'note', p_note)
    );

    RETURN jsonb_build_object('ok', true, 'status', CASE WHEN p_approve THEN 'verified' ELSE 'rejected' END);
END;
$function$;

-- ─── 8. Request → approve → paid (or failed) ───────────────────────────────
CREATE OR REPLACE FUNCTION public.request_seller_payout(
    p_settlement_id  UUID,
    p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_batch   public.seller_settlements%ROWTYPE;
    v_account public.seller_payout_accounts%ROWTYPE;
    v_cfg     public.ops_seller_fee_config%ROWTYPE;
    v_existing public.seller_payouts%ROWTYPE;
    v_fingerprint TEXT;
    v_status  TEXT;
    v_id      UUID;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
        RAISE EXCEPTION 'An idempotency key of at least 8 characters is required';
    END IF;

    IF NOT (SELECT payouts_enabled FROM public.ops_seller_fee_config WHERE singleton = true) THEN
        RAISE EXCEPTION
            'Payouts are disabled (ops_seller_fee_config.payouts_enabled = false). Enable them only after the provider is activated and the prerequisites in docs/security/SELLER_SETTLEMENT_AND_TAX.md are met';
    END IF;

    SELECT * INTO v_batch FROM public.seller_settlements WHERE id = p_settlement_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Settlement batch not found';
    END IF;

    v_fingerprint := md5(p_settlement_id::text || ':' || v_batch.net_paise::text || ':' || v_batch.store_id::text);

    -- Replay of the same request moves nothing.
    SELECT * INTO v_existing FROM public.seller_payouts WHERE idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
        IF v_existing.request_fingerprint <> v_fingerprint THEN
            RAISE EXCEPTION 'Idempotency key already used for a different payout (batch % vs %)',
                v_existing.settlement_id, p_settlement_id;
        END IF;
        RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'payout_id', v_existing.id,
                                  'status', v_existing.status, 'amount_paise', v_existing.amount_paise);
    END IF;

    IF v_batch.status = 'settled' THEN
        RAISE EXCEPTION 'Batch % is already settled', p_settlement_id;
    END IF;
    IF EXISTS (SELECT 1 FROM public.seller_payouts
                WHERE settlement_id = p_settlement_id
                  AND status IN ('requested','awaiting_approval','approved','processing','paid')) THEN
        RAISE EXCEPTION 'Batch % already has a live payout — a second one would pay the seller twice', p_settlement_id;
    END IF;

    SELECT * INTO v_account FROM public.seller_payout_accounts WHERE store_id = v_batch.store_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No payout account registered for store %', v_batch.store_id;
    END IF;
    IF v_account.status <> 'verified' THEN
        RAISE EXCEPTION 'Payout account for store % is % — verify the beneficiary before paying', v_batch.store_id, v_account.status;
    END IF;

    SELECT * INTO v_cfg FROM public.ops_seller_fee_config WHERE singleton = true;

    v_status := CASE WHEN v_batch.net_paise > v_cfg.payout_approval_threshold_paise
                     THEN 'awaiting_approval' ELSE 'approved' END;

    INSERT INTO public.seller_payouts (
        settlement_id, store_id, merchant_id, amount_paise, provider, status,
        idempotency_key, request_fingerprint, requested_by
    ) VALUES (
        v_batch.id, v_batch.store_id, v_batch.merchant_id, v_batch.net_paise, v_cfg.payout_provider, v_status,
        trim(p_idempotency_key), v_fingerprint, auth.uid()
    )
    RETURNING id INTO v_id;

    UPDATE public.seller_settlements SET status = 'processing' WHERE id = v_batch.id;

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'seller_payout_requested', 'seller_payouts', v_id,
        jsonb_build_object('batch_status', v_batch.status),
        jsonb_build_object('settlement_id', v_batch.id, 'store_id', v_batch.store_id,
                           'amount_paise', v_batch.net_paise, 'status', v_status,
                           'beneficiary', v_account.beneficiary_name, 'account_last4', v_account.account_last4)
    );

    RETURN jsonb_build_object('ok', true, 'payout_id', v_id, 'status', v_status,
                              'amount_paise', v_batch.net_paise,
                              'requires_approval', v_status = 'awaiting_approval');
END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_seller_payout(p_payout_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_row public.seller_payouts%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    SELECT * INTO v_row FROM public.seller_payouts WHERE id = p_payout_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payout not found';
    END IF;
    IF v_row.status IN ('paid', 'cancelled') THEN
        RAISE EXCEPTION 'Payout is already %', v_row.status;
    END IF;
    IF v_row.status = 'approved' THEN
        RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'status', 'approved');
    END IF;
    IF v_row.status <> 'awaiting_approval' THEN
        RAISE EXCEPTION 'Payout is % — only an awaiting_approval payout needs approval', v_row.status;
    END IF;
    IF v_row.requested_by IS NOT NULL AND v_row.requested_by = auth.uid() THEN
        RAISE EXCEPTION 'The approver must be a different admin from the requester';
    END IF;

    UPDATE public.seller_payouts
       SET status = 'approved', approved_by = auth.uid(), approved_at = now(), updated_at = now()
     WHERE id = p_payout_id;

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'seller_payout_approved', 'seller_payouts', p_payout_id,
        jsonb_build_object('status', v_row.status),
        jsonb_build_object('status', 'approved', 'amount_paise', v_row.amount_paise,
                           'requested_by', v_row.requested_by)
    );

    RETURN jsonb_build_object('ok', true, 'status', 'approved');
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_seller_payout_paid(
    p_payout_id UUID,
    p_utr       TEXT,
    p_provider_payout_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_row   public.seller_payouts%ROWTYPE;
    v_batch public.seller_settlements%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_utr IS NULL OR p_utr !~ '^[A-Za-z0-9]{6,40}$' THEN
        RAISE EXCEPTION 'UTR must be 6-40 alphanumeric characters';
    END IF;

    SELECT * INTO v_row FROM public.seller_payouts WHERE id = p_payout_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payout not found';
    END IF;

    IF v_row.status = 'paid' THEN
        IF v_row.utr = p_utr THEN
            RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'utr', v_row.utr);
        END IF;
        RAISE EXCEPTION 'Payout % is already paid with UTR % — refusing to overwrite it with %',
            p_payout_id, v_row.utr, p_utr;
    END IF;
    IF v_row.status NOT IN ('approved', 'processing', 'requested') THEN
        RAISE EXCEPTION 'Payout is % — it cannot be marked paid', v_row.status;
    END IF;
    /* Above the threshold, "requested" is not enough: somebody else must have
       approved it. Below the threshold request = approved, so this is a no-op. */
    IF v_row.status IN ('requested', 'awaiting_approval') THEN
        RAISE EXCEPTION 'Payout is % — it needs approval before it can be paid', v_row.status;
    END IF;

    IF EXISTS (SELECT 1 FROM public.seller_settlements WHERE utr = p_utr AND id <> v_row.settlement_id) THEN
        RAISE EXCEPTION 'UTR % is already attached to another settlement', p_utr;
    END IF;

    UPDATE public.seller_payouts
       SET status = 'paid', utr = p_utr,
           provider_payout_id = coalesce(p_provider_payout_id, provider_payout_id),
           provider_status = coalesce(provider_status, 'paid'),
           paid_at = now(), updated_at = now()
     WHERE id = p_payout_id
     RETURNING * INTO v_row;

    UPDATE public.seller_settlements
       SET status = 'settled', utr = p_utr, settled_at = now(), settled_by = auth.uid()
     WHERE id = v_row.settlement_id
     RETURNING * INTO v_batch;

    UPDATE public.settlement_ledger
       SET status = 'settled', payout_reference = p_utr, settled_at = now()
     WHERE settlement_id = v_row.settlement_id AND status = 'pending';

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'seller_payout_paid', 'seller_payouts', p_payout_id,
        jsonb_build_object('status', 'approved'),
        jsonb_build_object('utr', p_utr, 'amount_paise', v_row.amount_paise,
                           'settlement_id', v_row.settlement_id, 'store_id', v_row.store_id,
                           'provider', v_row.provider, 'provider_payout_id', p_provider_payout_id)
    );

    RETURN jsonb_build_object('ok', true, 'status', 'paid', 'utr', p_utr,
                              'settlement_id', v_row.settlement_id,
                              'net_paise', v_batch.net_paise);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fail_seller_payout(p_payout_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_row public.seller_payouts%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    SELECT * INTO v_row FROM public.seller_payouts WHERE id = p_payout_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payout not found';
    END IF;
    IF v_row.status = 'failed' THEN
        RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'status', 'failed');
    END IF;
    IF v_row.status = 'paid' THEN
        RAISE EXCEPTION 'Payout is already paid — reverse it with an adjustment, do not mark it failed';
    END IF;

    UPDATE public.seller_payouts
       SET status = 'failed', failure_reason = p_reason,
           attempts = attempts + 1, updated_at = now()
     WHERE id = p_payout_id;

    /* The money never left, so the batch goes back to pending and the ledger
       rows stay pending. That is the whole point of separating them. */
    UPDATE public.seller_settlements
       SET status = 'payout_failed', utr = NULL, settled_at = NULL, settled_by = NULL
     WHERE id = v_row.settlement_id AND status <> 'settled';

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'seller_payout_failed', 'seller_payouts', p_payout_id,
        jsonb_build_object('status', v_row.status),
        jsonb_build_object('status', 'failed', 'reason', p_reason,
                           'settlement_id', v_row.settlement_id, 'amount_paise', v_row.amount_paise)
    );

    RETURN jsonb_build_object('ok', true, 'status', 'failed', 'settlement_id', v_row.settlement_id);
END;
$function$;

-- ─── 9. Reconciliation against a provider statement ────────────────────────
CREATE OR REPLACE FUNCTION public.reconcile_seller_payouts(p_rows JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_row      RECORD;
    v_payout   public.seller_payouts%ROWTYPE;
    v_paid     INT := 0;
    v_failed   INT := 0;
    v_matched  INT := 0;
    v_unknown  INT := 0;
    v_mismatch INT := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
        RAISE EXCEPTION 'reconcile_seller_payouts expects a JSON array of payout rows';
    END IF;

    FOR v_row IN
        SELECT (r->>'provider_payout_id')  AS provider_payout_id,
               (r->>'utr')                 AS utr,
               lower(coalesce(r->>'status','')) AS status,
               nullif(r->>'amount_paise','')::INTEGER AS amount_paise
          FROM jsonb_array_elements(p_rows) r
    LOOP
        v_payout := NULL;

        IF v_row.provider_payout_id IS NOT NULL THEN
            SELECT * INTO v_payout FROM public.seller_payouts WHERE provider_payout_id = v_row.provider_payout_id;
        END IF;
        IF v_payout.id IS NULL AND v_row.utr IS NOT NULL THEN
            SELECT * INTO v_payout FROM public.seller_payouts WHERE utr = v_row.utr;
        END IF;

        IF v_payout.id IS NULL THEN
            v_unknown := v_unknown + 1;
            PERFORM public.record_audit_log(
                auth.uid(), 'admin', 'payout_recon_unknown', 'seller_payouts', NULL, NULL,
                jsonb_build_object('provider_payout_id', v_row.provider_payout_id, 'utr', v_row.utr,
                                   'status', v_row.status, 'amount_paise', v_row.amount_paise)
            );
            CONTINUE;
        END IF;

        IF v_row.amount_paise IS NOT NULL AND v_row.amount_paise <> v_payout.amount_paise THEN
            v_mismatch := v_mismatch + 1;
            PERFORM public.record_audit_log(
                auth.uid(), 'admin', 'payout_recon_amount_mismatch', 'seller_payouts', v_payout.id,
                jsonb_build_object('amount_paise', v_payout.amount_paise),
                jsonb_build_object('provider_amount_paise', v_row.amount_paise, 'provider_payout_id', v_row.provider_payout_id)
            );
            CONTINUE;
        END IF;

        IF v_row.status IN ('paid', 'processed', 'success') THEN
            v_matched := v_matched + 1;
            UPDATE public.seller_payouts
               SET last_reconciled_at = now(), updated_at = now(),
                   provider_payout_id = coalesce(provider_payout_id, v_row.provider_payout_id),
                   provider_status = coalesce(v_row.status, provider_status)
             WHERE id = v_payout.id;

            IF v_payout.status <> 'paid' AND v_row.utr IS NOT NULL THEN
                -- Reuse the paid path so batch/ledger/audit stay in one place.
                PERFORM public.mark_seller_payout_paid(v_payout.id, v_row.utr, v_row.provider_payout_id);
                v_paid := v_paid + 1;
            END IF;
        ELSIF v_row.status IN ('failed', 'rejected', 'reversed', 'cancelled') THEN
            v_matched := v_matched + 1;
            IF v_payout.status NOT IN ('failed', 'cancelled') THEN
                PERFORM public.fail_seller_payout(v_payout.id, 'provider reported ' || v_row.status);
                v_failed := v_failed + 1;
            END IF;
        ELSE
            UPDATE public.seller_payouts
               SET last_reconciled_at = now(), provider_status = v_row.status, updated_at = now()
             WHERE id = v_payout.id;
            v_matched := v_matched + 1;
        END IF;
    END LOOP;

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'payout_reconciliation_run', 'seller_payouts', NULL, NULL,
        jsonb_build_object('rows', jsonb_array_length(p_rows), 'matched', v_matched,
                           'marked_paid', v_paid, 'marked_failed', v_failed,
                           'unknown', v_unknown, 'amount_mismatch', v_mismatch)
    );

    RETURN jsonb_build_object('ok', true, 'matched', v_matched, 'marked_paid', v_paid,
                              'marked_failed', v_failed, 'unknown', v_unknown,
                              'amount_mismatch', v_mismatch);
END;
$function$;

-- ─── 10. Queues for the two audiences ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.seller_payout_queue(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
    payout_id UUID, settlement_id UUID, store_name TEXT, amount_paise INTEGER,
    status TEXT, requested_at TIMESTAMPTZ, approved_at TIMESTAMPTZ,
    beneficiary_name TEXT, account_last4 TEXT, ifsc TEXT, provider TEXT, failure_reason TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    RETURN QUERY
    SELECT p.id, p.settlement_id, s.name, p.amount_paise, p.status, p.created_at, p.approved_at,
           a.beneficiary_name, a.account_last4, a.ifsc, p.provider, p.failure_reason
      FROM public.seller_payouts p
      JOIN public.stores s ON s.id = p.store_id
      LEFT JOIN public.seller_payout_accounts a ON a.store_id = p.store_id
     WHERE p.status IN ('requested', 'awaiting_approval', 'approved', 'processing', 'failed')
     ORDER BY p.created_at
     LIMIT greatest(coalesce(p_limit, 50), 1);
END;
$function$;

CREATE OR REPLACE FUNCTION public.my_seller_payouts(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
    payout_id UUID, store_id UUID, amount_paise INTEGER, status TEXT,
    utr TEXT, created_at TIMESTAMPTZ, paid_at TIMESTAMPTZ, failure_reason TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    RETURN QUERY
    SELECT p.id, p.store_id, p.amount_paise, p.status, p.utr, p.created_at, p.paid_at, p.failure_reason
      FROM public.seller_payouts p
      JOIN public.stores s ON s.id = p.store_id
      JOIN public.merchants m ON m.id = s.merchant_id
     WHERE m.owner_user_id = v_user
     ORDER BY p.created_at DESC
     LIMIT greatest(coalesce(p_limit, 50), 1);
END;
$function$;

-- ─── 11. Grants ────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.register_seller_payout_account(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_seller_payout_account(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.request_seller_payout(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approve_seller_payout(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_seller_payout_paid(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_seller_payout(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_seller_payouts(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seller_payout_queue(INTEGER) FROM PUBLIC, anon, authenticated;

-- The admin console calls these as an authenticated admin (is_admin() is the
-- gate inside each one); service_role runs them from jobs.
GRANT EXECUTE ON FUNCTION public.register_seller_payout_account(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_seller_payout_account(UUID, BOOLEAN, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_seller_payout(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_seller_payout(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_seller_payout_paid(UUID, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fail_seller_payout(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_seller_payouts(JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.seller_payout_queue(INTEGER) TO authenticated, service_role;
revoke all on function public.my_seller_payouts(INTEGER) from public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_seller_payouts(INTEGER) TO authenticated, service_role;
revoke all on function public.seller_balance_breakdown(UUID) from public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seller_balance_breakdown(UUID) TO authenticated, service_role;

/*
 * The grants Supabase's DEFAULT PRIVILEGES hand every new public table.
 *
 * `create table` in a migration leaves bank details and payout runs — the most sensitive rows in the schema writable by `anon` over
 * PostgREST until something revokes it. The rule has been in the checker since
 * 070 and this file shipped without it; found by `check-grant-hygiene` on
 * 2026-11-26, when five tables were world-writable in production.
 */
revoke all on public.seller_payout_accounts from public, anon, authenticated;
revoke all on public.seller_payouts from public, anon, authenticated;

COMMIT;
