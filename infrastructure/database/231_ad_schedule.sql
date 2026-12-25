-- 231: planned ads actually start (row 40, 2026-12-22 scan).
--
-- Two breaks kept a paid campaign with a planned future start in
-- 'scheduled' forever:
--   1. activate_ad_campaign_payment left starts_at/ends_at untouched for
--      planned campaigns (NULL when approval preceded payment), so the
--      sweep's `starts_at <= now()` could never match. It now stamps
--      planned_start .. planned_start + days.
--   2. zaff_ads_schedule_sweep existed (030 §13) but nothing ever scheduled
--      or called it. A guarded pg_cron entry now runs it every 5 minutes,
--      the same pattern as 186.

CREATE OR REPLACE FUNCTION public.activate_ad_campaign_payment(
    p_transaction_id UUID,
    p_rzp_order_id   TEXT,
    p_rzp_payment_id TEXT,
    p_amount_paise   INTEGER,
    p_paid           BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_tx    public.ad_transactions%ROWTYPE;
    v_new   TEXT;
BEGIN
    SELECT * INTO v_tx FROM public.ad_transactions WHERE id = p_transaction_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction not found';
    END IF;

    -- Idempotent: already paid -> report deduplicated.
    IF v_tx.status = 'paid' THEN
        RETURN jsonb_build_object('ok', true, 'deduplicated', true);
    END IF;

    IF NOT p_paid THEN
        UPDATE public.ad_transactions SET status = 'failed' WHERE id = p_transaction_id;
        RETURN jsonb_build_object('ok', true, 'status', 'failed');
    END IF;

    IF v_tx.rzp_order_id IS NOT NULL AND v_tx.rzp_order_id <> p_rzp_order_id THEN
        RAISE EXCEPTION 'Order id mismatch';
    END IF;
    IF p_amount_paise <> v_tx.amount_paise THEN
        RAISE EXCEPTION 'Amount mismatch: expected %, got %', v_tx.amount_paise, p_amount_paise;
    END IF;

    UPDATE public.ad_transactions
    SET status = 'paid', rzp_order_id = p_rzp_order_id,
        rzp_payment_id = p_rzp_payment_id, paid_at = now()
    WHERE id = p_transaction_id;

    -- Campaign: approved-waiting-payment -> scheduled/active (planned start aware)
    SELECT planned_start, days INTO v_new FROM public.ad_campaigns WHERE id = v_tx.campaign_id;
    UPDATE public.ad_campaigns
    SET payment_status = 'paid', updated_at = now()
    WHERE id = v_tx.campaign_id AND payment_status = 'pending';

    UPDATE public.ad_campaigns
    SET status = CASE
            WHEN planned_start IS NOT NULL AND planned_start > now() THEN 'scheduled'
            ELSE 'active'
        END,
        -- Row 40: a planned campaign must carry its planned window. Keeping
        -- the old starts_at/ends_at left them NULL for paid-after-approval
        -- campaigns, and the sweep (starts_at <= now()) could never fire.
        starts_at = CASE
            WHEN planned_start IS NULL THEN now() ELSE planned_start
        END,
        ends_at = CASE
            WHEN planned_start IS NULL
                THEN now() + make_interval(days => days)
            ELSE planned_start + make_interval(days => days)
        END,
        updated_at = now()
    WHERE id = v_tx.campaign_id AND status = 'approved';

    PERFORM public.record_audit_log(
        NULL, 'system', 'ad_payment_verified', 'ad_transactions', p_transaction_id,
        jsonb_build_object('status', 'created'),
        jsonb_build_object('rzp_order_id', p_rzp_order_id, 'rzp_payment_id', p_rzp_payment_id, 'amount_paise', p_amount_paise)
    );

    RETURN jsonb_build_object('ok', true, 'deduplicated', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.activate_ad_campaign_payment(UUID, TEXT, TEXT, INTEGER, BOOLEAN)
    FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_ad_campaign_payment(UUID, TEXT, TEXT, INTEGER, BOOLEAN)
    TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('zaff_ads_schedule_sweep_5min')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'zaff_ads_schedule_sweep_5min');
    PERFORM cron.schedule(
      'zaff_ads_schedule_sweep_5min',
      '*/5 * * * *',
      $cron$SELECT public.zaff_ads_schedule_sweep();$cron$
    );
  ELSE
    RAISE NOTICE '231: pg_cron not installed — ad sweep left unscheduled';
  END IF;
END $$;
