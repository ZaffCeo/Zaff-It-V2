-- ════════════════════════════════════════════════════════════════════════════
-- 148: risk rules for the money paths, the review queue, and the one call a
--      dashboard needs.
--
-- WHAT 082/084 ALREADY DID (reused, not rebuilt)
--   `shield_risk_profiles`, `shield_fraud_events` (append-only, deduplicated,
--   180-day decay), `shield_signal_weights` (configurable, capped per signal),
--   `shield_risk_decisions` (component breakdown, admin-overridable),
--   `compute_cod_risk()`, `shield_band_for_score()`, COD restriction, and
--   triggers that score RTOs and rider cash shortfalls.
--
-- WHAT WAS STILL MISSING for Part 6
--   1. Only customers were scored. A merchant whose payout account changed
--      yesterday and a rider who shorted cash twice had profiles that never moved
--      (the shortfall trigger only touches the COD counters).
--   2. No signal existed for the three abuses Part 5 made possible: coupon reuse
--      across accounts, refund-heavy behaviour, and a payout request that is
--      suddenly several times the usual amount.
--   3. A signal could only be written by a bespoke trigger. There was no
--      `record_signal()` an admin RPC or a future job could call.
--   4. Nothing listed what a human should look at, and nothing recorded that a
--      human had looked.
--   5. A dashboard would need a dozen round trips to answer "is anything wrong
--      right now?".
--
-- ── THE RULE THAT MATTERS MOST ──────────────────────────────────────────────
--   Risk is **advisory**. Every trigger added here is wrapped so a failure can
--   never block the business write it observes: a coupon order that cannot be
--   scored still gets placed. The one thing risk may block is COD, and only
--   through the existing `compute_cod_risk` decision path — never from a trigger.
--
--   A signal that is not verified is recorded with weight 0 (084's principle).
--   `record_signal` defaults `p_verified` to false for exactly that reason: the
--   caller must assert the fact, not let it in by omission.
--
-- ROLLBACK
--   drop trigger if exists trg_risk_on_refund on public.refunds;
--   drop trigger if exists trg_risk_on_payment_failure on public.payments;
--   drop trigger if exists trg_risk_on_coupon_order on public.orders;
--   drop trigger if exists trg_risk_on_payout_request on public.seller_payouts;
--   drop trigger if exists trg_risk_on_beneficiary_change on public.seller_payout_accounts;
--   drop trigger if exists trg_shield_fraud_events_append_only on public.shield_fraud_events;
--   drop function if exists public.admin_ops_snapshot();
--   drop function if exists public.admin_resolve_risk(uuid, text, text);
--   drop function if exists public.shield_review_queue(integer);
--   drop function if exists public.shield_recompute_subject(text, uuid);
--   drop function if exists public.shield_record_signal(text, uuid, text, uuid, jsonb, boolean);
--   delete from public.shield_signal_weights where signal in
--     ('coupon_use_burst','refund_heavy','beneficiary_change_recent','payout_amount_anomaly','payment_failure_burst');
--   alter table public.shield_config
--     drop column if exists coupon_uses_per_day_review,
--     drop column if exists refund_ratio_bps_review,
--     drop column if exists payout_anomaly_multiplier,
--     drop column if exists payout_anomaly_min_history;
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Thresholds belong next to the other Shield thresholds ──────────────
ALTER TABLE public.shield_config
    ADD COLUMN IF NOT EXISTS coupon_uses_per_day_review INTEGER NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS refund_ratio_bps_review     INTEGER NOT NULL DEFAULT 4000,
    ADD COLUMN IF NOT EXISTS payout_anomaly_multiplier   INTEGER NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS payout_anomaly_min_history  INTEGER NOT NULL DEFAULT 2;

COMMENT ON COLUMN public.shield_config.coupon_uses_per_day_review IS
    'Coupon-bearing orders by one customer in 24h that raise a signal. Not a limit — the limit is coupons.per_user_limit.';
COMMENT ON COLUMN public.shield_config.refund_ratio_bps_review IS
    'Refunded value as a share of captured value (bps) above which a customer is flagged for review.';
COMMENT ON COLUMN public.shield_config.payout_anomaly_multiplier IS
    'A payout request this many times the seller''s recent average is flagged.';

-- ─── 2. The new signals, with their weights ────────────────────────────────
INSERT INTO public.shield_signal_weights (signal, weight, applies_to, max_count, description) VALUES
    ('coupon_use_burst',        10, 'customer', 2,
     'Several coupon-bearing orders in a day. Signals coupon farming; not proof of it.'),
    ('refund_heavy',            15, 'customer', 2,
     'Refunded value is a large share of what this customer ever paid for.'),
    ('beneficiary_change_recent', 20, 'merchant', 1,
     'Bank/UPI details were changed. Highest-value account-takeover signal there is for a seller.'),
    ('payout_amount_anomaly',   20, 'merchant', 1,
     'A payout request several times the seller''s own recent average.'),
    ('payment_failure_burst',   10, 'customer', 2,
     'Several failed payment attempts in a day — usually a card problem, sometimes card testing.')
ON CONFLICT (signal) DO NOTHING;

-- ─── 3. The event log becomes append-only in fact, not only in convention ──
CREATE OR REPLACE FUNCTION public.trg_shield_fraud_events_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
    RAISE EXCEPTION 'shield_fraud_events is append-only — a signal is a fact about a moment, never edited (row %)',
        coalesce(NEW.id, OLD.id);
END;
$function$;

DROP TRIGGER IF EXISTS trg_shield_fraud_events_append_only ON public.shield_fraud_events;
CREATE TRIGGER trg_shield_fraud_events_append_only
    BEFORE UPDATE OR DELETE ON public.shield_fraud_events
    FOR EACH ROW EXECUTE FUNCTION public.trg_shield_fraud_events_append_only();

-- ─── 4. One place to write a signal ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.shield_record_signal(
    p_subject_type TEXT,
    p_subject_id   UUID,
    p_signal       TEXT,
    p_order_id     UUID DEFAULT NULL,
    p_metadata     JSONB DEFAULT '{}'::jsonb,
    p_verified     BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_weight public.shield_signal_weights%ROWTYPE;
    v_actor  UUID := auth.uid();
    v_effective INTEGER;
    v_id     UUID;
    v_score  JSONB;
BEGIN
    IF v_actor IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_subject_type NOT IN ('customer', 'merchant', 'rider') THEN
        RAISE EXCEPTION 'subject_type must be customer, merchant or rider';
    END IF;

    SELECT * INTO v_weight FROM public.shield_signal_weights WHERE signal = p_signal;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown risk signal %', p_signal;
    END IF;
    IF v_weight.applies_to <> p_subject_type THEN
        RAISE EXCEPTION 'Signal % applies to %, not %', p_signal, v_weight.applies_to, p_subject_type;
    END IF;

    -- Unverified evidence is recorded, never scored (084 §principle 3).
    v_effective := CASE WHEN p_verified THEN v_weight.weight ELSE 0 END;

    INSERT INTO public.shield_fraud_events
        (subject_type, subject_id, signal, weight, verified, order_id, metadata)
    VALUES
        (p_subject_type, p_subject_id, p_signal, v_effective, p_verified, p_order_id, coalesce(p_metadata, '{}'::jsonb))
    ON CONFLICT (subject_type, subject_id, signal, order_id) WHERE order_id IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
        RETURN jsonb_build_object('ok', true, 'recorded', false, 'deduplicated', true);
    END IF;

    v_score := public.shield_recompute_subject(p_subject_type, p_subject_id);

    RETURN jsonb_build_object('ok', true, 'recorded', true, 'event_id', v_id,
                              'weight', v_effective, 'verified', p_verified,
                              'score', v_score->'score', 'band', v_score->'band');
END;
$function$;

-- ─── 5. Recompute a subject's score from its own active signals ────────────
CREATE OR REPLACE FUNCTION public.shield_recompute_subject(
    p_subject_type TEXT,
    p_subject_id   UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_score      INTEGER := 0;
    v_components JSONB := '[]'::jsonb;
    v_row        RECORD;
    v_count      INTEGER;
    v_contrib    INTEGER;
    v_band       TEXT;
BEGIN
    FOR v_row IN
        /* The event's own stored weight is the one that counts: an unverified
           signal is stored with weight 0 and must stay weight 0 even though the
           weight table says 10. Recalibration affects new signals, not history. */
        SELECT e.signal, w.max_count,
               coalesce(max(e.weight), 0) AS weight,
               count(*) FILTER (WHERE e.weight <> 0)::INTEGER AS seen
          FROM public.shield_fraud_events e
          JOIN public.shield_signal_weights w
            ON w.signal = e.signal AND w.applies_to = e.subject_type
         WHERE e.subject_type = p_subject_type
           AND e.subject_id = p_subject_id
           AND e.counts_until > now()
         GROUP BY e.signal, w.max_count
    LOOP
        v_count := least(v_row.seen, v_row.max_count);
        v_contrib := v_row.weight * v_count;
        v_score := v_score + v_contrib;
        v_components := v_components || jsonb_build_array(jsonb_build_object(
            'signal', v_row.signal, 'weight', v_row.weight,
            'count', v_count, 'contribution', v_contrib));
    END LOOP;

    v_score := greatest(0, least(100, v_score));
    v_band := public.shield_band_for_score(v_score);

    INSERT INTO public.shield_risk_profiles (subject_type, subject_id, score, band, last_scored_at, updated_at)
    VALUES (p_subject_type, p_subject_id, v_score, v_band, now(), now())
    ON CONFLICT (subject_type, subject_id) DO UPDATE SET
        score = excluded.score,
        band = excluded.band,
        last_scored_at = now(),
        updated_at = now();

    RETURN jsonb_build_object('ok', true, 'subject_type', p_subject_type,
                              'subject_id', p_subject_id, 'score', v_score,
                              'band', v_band, 'components', v_components);
END;
$function$;

-- ─── 6. Signals from the money paths ──────────────────────────────────────
/* Every function below is a trigger, and every trigger body swallows its own
   errors: scoring must never be the reason a payment, refund or order fails. */

CREATE OR REPLACE FUNCTION public.trg_risk_on_beneficiary_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.beneficiary_name IS DISTINCT FROM OLD.beneficiary_name
       OR NEW.account_last4  IS DISTINCT FROM OLD.account_last4
       OR NEW.ifsc           IS DISTINCT FROM OLD.ifsc
       OR NEW.upi_vpa        IS DISTINCT FROM OLD.upi_vpa
       OR NEW.provider_fund_account_id IS DISTINCT FROM OLD.provider_fund_account_id THEN
        PERFORM public.shield_record_signal(
            'merchant', NEW.store_id, 'beneficiary_change_recent', NULL,
            jsonb_build_object('from_status', OLD.status, 'to_status', NEW.status,
                               'account_last4', NEW.account_last4),
            true);
    END IF;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'risk: beneficiary signal failed: %', SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_risk_on_beneficiary_change ON public.seller_payout_accounts;
CREATE TRIGGER trg_risk_on_beneficiary_change
    AFTER UPDATE ON public.seller_payout_accounts
    FOR EACH ROW EXECUTE FUNCTION public.trg_risk_on_beneficiary_change();

CREATE OR REPLACE FUNCTION public.trg_risk_on_payout_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cfg   public.shield_config%ROWTYPE;
    v_avg   NUMERIC;
    v_n     INTEGER;
BEGIN
    SELECT * INTO v_cfg FROM public.shield_config WHERE singleton = true;

    SELECT avg(amount_paise), count(*) INTO v_avg, v_n
      FROM public.seller_payouts
     WHERE store_id = NEW.store_id
       AND status = 'paid'
       AND id <> NEW.id;

    IF v_n >= coalesce(v_cfg.payout_anomaly_min_history, 2)
       AND v_avg > 0
       AND NEW.amount_paise > v_avg * coalesce(v_cfg.payout_anomaly_multiplier, 3) THEN
        PERFORM public.shield_record_signal(
            'merchant', NEW.store_id, 'payout_amount_anomaly', NULL,
            jsonb_build_object('amount_paise', NEW.amount_paise,
                               'average_paise', round(v_avg)::INTEGER,
                               'multiplier', coalesce(v_cfg.payout_anomaly_multiplier, 3),
                               'history', v_n),
            true);
    END IF;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'risk: payout anomaly signal failed: %', SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_risk_on_payout_request ON public.seller_payouts;
CREATE TRIGGER trg_risk_on_payout_request
    AFTER INSERT ON public.seller_payouts
    FOR EACH ROW EXECUTE FUNCTION public.trg_risk_on_payout_request();

CREATE OR REPLACE FUNCTION public.trg_risk_on_coupon_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cfg  public.shield_config%ROWTYPE;
    v_used INTEGER;
BEGIN
    IF nullif(trim(coalesce(NEW.coupon_code, '')), '') IS NULL OR NEW.customer_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_cfg FROM public.shield_config WHERE singleton = true;

    SELECT count(*) INTO v_used
      FROM public.orders o
     WHERE o.customer_id = NEW.customer_id
       AND nullif(trim(coalesce(o.coupon_code, '')), '') IS NOT NULL
       AND o.created_at >= now() - interval '24 hours';

    IF v_used >= coalesce(v_cfg.coupon_uses_per_day_review, 3) THEN
        PERFORM public.shield_record_signal(
            'customer', NEW.customer_id, 'coupon_use_burst', NEW.id,
            jsonb_build_object('coupon_code', NEW.coupon_code, 'uses_24h', v_used),
            true);
    END IF;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'risk: coupon signal failed: %', SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_risk_on_coupon_order ON public.orders;
CREATE TRIGGER trg_risk_on_coupon_order
    AFTER INSERT ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.trg_risk_on_coupon_order();

CREATE OR REPLACE FUNCTION public.trg_risk_on_payment_failure()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_failed INTEGER;
BEGIN
    IF NEW.status <> 'failed' OR (OLD.status IS NOT DISTINCT FROM 'failed') THEN
        RETURN NEW;
    END IF;
    IF NEW.customer_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT count(*) INTO v_failed
      FROM public.payments p
     WHERE p.customer_id = NEW.customer_id
       AND p.status = 'failed'
       AND p.updated_at >= now() - interval '24 hours';

    IF v_failed >= 3 THEN
        PERFORM public.shield_record_signal(
            'customer', NEW.customer_id, 'payment_failure_burst', NULL,
            jsonb_build_object('failed_24h', v_failed), true);
    END IF;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'risk: payment failure signal failed: %', SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_risk_on_payment_failure ON public.payments;
CREATE TRIGGER trg_risk_on_payment_failure
    AFTER UPDATE OF status ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.trg_risk_on_payment_failure();

CREATE OR REPLACE FUNCTION public.trg_risk_on_refund()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
    v_cfg      public.shield_config%ROWTYPE;
    v_customer UUID;
    v_paid     BIGINT;
    v_refunded BIGINT;
    v_count    INTEGER;
BEGIN
    IF NEW.status <> 'processed' OR NEW.order_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_cfg FROM public.shield_config WHERE singleton = true;
    SELECT o.customer_id INTO v_customer FROM public.orders o WHERE o.id = NEW.order_id;
    IF v_customer IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT coalesce(sum(p.amount_paise), 0) INTO v_paid
      FROM public.payments p
     WHERE p.customer_id = v_customer
       AND p.status IN ('captured', 'refund_pending', 'partially_refunded', 'refunded');

    SELECT coalesce(sum(r.amount_paise), 0), count(*) INTO v_refunded, v_count
      FROM public.refunds r
      JOIN public.orders o ON o.id = r.order_id
     WHERE o.customer_id = v_customer AND r.status = 'processed';

    IF v_count >= 2 AND v_paid > 0
       AND (v_refunded::NUMERIC / v_paid) * 10000 >= coalesce(v_cfg.refund_ratio_bps_review, 4000) THEN
        PERFORM public.shield_record_signal(
            'customer', v_customer, 'refund_heavy', NEW.order_id,
            jsonb_build_object('paid_paise', v_paid, 'refunded_paise', v_refunded,
                               'ratio_bps', round((v_refunded::NUMERIC / v_paid) * 10000)),
            true);
    END IF;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'risk: refund signal failed: %', SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_risk_on_refund ON public.refunds;
CREATE TRIGGER trg_risk_on_refund
    AFTER UPDATE OF status ON public.refunds
    FOR EACH ROW EXECUTE FUNCTION public.trg_risk_on_refund();

-- ─── 7. What a human should look at ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.shield_review_queue(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
    order_id UUID,
    order_number TEXT,
    customer_id UUID,
    score INTEGER,
    band TEXT,
    decision TEXT,
    reasons TEXT[],
    age_hours NUMERIC
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    RETURN QUERY
    SELECT d.order_id, o.order_number, d.subject_id, d.score, d.band, d.decision, d.reasons,
           round(extract(epoch FROM (now() - d.created_at)) / 3600.0, 1)
      FROM public.shield_risk_decisions d
      LEFT JOIN public.orders o ON o.id = d.order_id
     /* Only what the engine flagged, and only until a human has ruled on it.
        Comparing timestamps is not enough: the engine row and the admin row can
        share a transaction timestamp, so the test is "an admin decision exists",
        not "a later one exists". Found by test. */
     WHERE d.decided_by <> 'admin'
       AND d.decision IN ('manual_review', 'restrict_cod', 'confirm_required')
       AND d.created_at >= now() - interval '14 days'
       AND NOT EXISTS (
           SELECT 1 FROM public.shield_risk_decisions a
            WHERE a.order_id = d.order_id
              AND a.decided_by = 'admin'
       )
     ORDER BY d.score DESC, d.created_at
     LIMIT greatest(coalesce(p_limit, 50), 1);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_resolve_risk(
    p_order_id UUID,
    p_decision TEXT,
    p_note     TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_order public.orders%ROWTYPE;
    v_prof  public.shield_risk_profiles%ROWTYPE;
    v_cfg   public.shield_config%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_decision NOT IN ('allow', 'confirm_required', 'manual_review', 'restrict_cod') THEN
        RAISE EXCEPTION 'decision must be allow, confirm_required, manual_review or restrict_cod';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    SELECT * INTO v_prof FROM public.shield_risk_profiles
     WHERE subject_type = 'customer' AND subject_id = v_order.customer_id;
    SELECT * INTO v_cfg FROM public.shield_config WHERE singleton = true;

    INSERT INTO public.shield_risk_decisions
        (order_id, subject_type, subject_id, score, band, decision, components, reasons, decided_by)
    VALUES (
        p_order_id, 'customer', v_order.customer_id,
        coalesce(v_prof.score, 0), coalesce(v_prof.band, 'low'), p_decision,
        '[]'::jsonb,
        array_remove(array[p_note], NULL),
        'admin'
    );

    IF p_decision = 'restrict_cod' THEN
        PERFORM public.set_cod_restriction(
            v_order.customer_id,
            coalesce(v_cfg.restriction_days, 7),
            coalesce(p_note, 'admin risk decision'));
    END IF;

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'risk_decision', 'orders', p_order_id,
        jsonb_build_object('band', v_prof.band, 'score', v_prof.score),
        jsonb_build_object('decision', p_decision, 'note', p_note,
                           'customer_id', v_order.customer_id));

    RETURN jsonb_build_object('ok', true, 'order_id', p_order_id, 'decision', p_decision,
                              'customer_id', v_order.customer_id);
END;
$function$;

-- ─── 8. The dashboard, in one round trip ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_ops_snapshot()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;

    RETURN jsonb_build_object(
        'generated_at', now(),
        'money', jsonb_build_object(
            'net_cash_7d_paise', (public.admin_money_report(now() - interval '7 days', now()) -> 'cash' ->> 'net_cash_in_paise')::BIGINT,
            'revenue_7d_paise', (public.admin_money_report(now() - interval '7 days', now()) -> 'revenue' ->> 'net_revenue_paise')::BIGINT,
            'seller_payable_paise', (public.admin_money_report(now() - interval '7 days', now()) -> 'seller_payable' ->> 'accrued_not_batched_paise')::BIGINT,
            'payouts_awaiting_approval', (SELECT count(*) FROM public.seller_payouts WHERE status = 'awaiting_approval'),
            'payouts_enabled', (SELECT payouts_enabled FROM public.ops_seller_fee_config WHERE singleton)
        ),
        'risk', jsonb_build_object(
            'high_profiles', (SELECT count(*) FROM public.shield_risk_profiles WHERE band IN ('high', 'critical')),
            'open_reviews', (SELECT count(*) FROM public.shield_review_queue(500)),
            'cod_restricted', (SELECT count(*) FROM public.shield_risk_profiles
                                WHERE cod_restricted_until IS NOT NULL AND cod_restricted_until > now()),
            'signals_24h', (SELECT count(*) FROM public.shield_fraud_events WHERE created_at >= now() - interval '24 hours')
        ),
        'cod', jsonb_build_object(
            'unmatched_orders', (SELECT count(*) FROM public.cod_unmatched_orders(1000)),
            'pending_deposits', (SELECT count(*) FROM public.rider_cod_deposits WHERE status = 'pending')
        ),
        'integrity', jsonb_build_object(
            'finance_ledger', public.finance_ledger_health(),
            'settlement_breaks', (SELECT count(*) FROM public.settlement_ledger_breaks()),
            'wallet_breaks', (SELECT count(*) FROM public.wallet_ledger_breaks())
        ),
        'tax', jsonb_build_object(
            'invoiceable', (public.tax_config_readiness() ->> 'invoiceable')::BOOLEAN,
            'products_without_hsn', (public.tax_config_readiness() ->> 'products_without_hsn')::INTEGER
        )
    );
END;
$function$;

-- ─── 9. Grants ────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.shield_recompute_subject(TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shield_record_signal(TEXT, UUID, TEXT, UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shield_review_queue(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_resolve_risk(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_ops_snapshot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_shield_fraud_events_append_only() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.shield_recompute_subject(TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.shield_record_signal(TEXT, UUID, TEXT, UUID, JSONB, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.shield_review_queue(INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_resolve_risk(UUID, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_ops_snapshot() TO authenticated, service_role;

COMMIT;
