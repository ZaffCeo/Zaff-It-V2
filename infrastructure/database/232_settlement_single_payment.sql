-- 232: a settlement can be paid once, through either door (row 41).
--
-- settle_seller_batch (031) and mark_seller_payout_paid (145) both settle
-- the same seller_settlements row but never looked at each other's table:
-- pay by batch with UTR-A, then mark the payout paid with UTR-B, and the
-- second call overwrote the settlement UTR — the bank was paid twice and
-- the ledger showed one payment. Each function now cross-checks the other
-- (under FOR UPDATE on the settlement row), and a same-UTR replay stays
-- deduplicated. Bodies are otherwise the 031/145 versions.

CREATE OR REPLACE FUNCTION public.settle_seller_batch(
    p_settlement_id UUID,
    p_utr           TEXT,
    p_override      BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_row       public.seller_settlements%ROWTYPE;
    v_ist_hour  SMALLINT := (extract(hour FROM (now() AT TIME ZONE 'Asia/Kolkata')))::smallint;
    v_cfg       RECORD;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admin access required';
    END IF;
    IF p_utr IS NULL OR p_utr !~ '^[A-Za-z0-9]{6,40}$' THEN
        RAISE EXCEPTION 'UTR must be 6-40 alphanumeric characters';
    END IF;

    SELECT * INTO v_row FROM public.seller_settlements WHERE id = p_settlement_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Settlement not found';
    END IF;
    IF v_row.status = 'settled' THEN
        /* Same UTR = a retry, deduplicated. A DIFFERENT UTR is a second
           payment attempt against money that already moved — refuse loudly
           (the payout door has always raised here; both doors now agree). */
        IF v_row.utr IS DISTINCT FROM p_utr THEN
            RAISE EXCEPTION 'Settlement % is already settled with UTR % — refusing payment with %', p_settlement_id, v_row.utr, p_utr;
        END IF;
        RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'utr', v_row.utr);
    END IF;
    -- Row 41: the settlement-batch door and the seller-payout door must not
    -- both pay. A paid payout already moved this money; an approved or
    -- processing payout is about to. Either way this call refuses.
    IF EXISTS (SELECT 1 FROM public.seller_payouts
                WHERE settlement_id = p_settlement_id AND status = 'paid') THEN
        RAISE EXCEPTION 'Settlement already paid through a seller payout — refusing a second payment';
    END IF;
    IF EXISTS (SELECT 1 FROM public.seller_payouts
                WHERE settlement_id = p_settlement_id AND status IN ('approved', 'processing')) THEN
        RAISE EXCEPTION 'Settlement has an approved/processing payout — pay through mark_seller_payout_paid or cancel that payout first';
    END IF;
    -- Replay of the same batch with its own UTR is the dedup path (above);
    -- a *different* settlement reusing this UTR is a hard error.
    IF EXISTS (SELECT 1 FROM public.seller_settlements WHERE utr = p_utr AND id <> p_settlement_id) THEN
        RAISE EXCEPTION 'UTR already used by another settlement';
    END IF;

    SELECT window_start_hour, window_end_hour INTO v_cfg FROM public.ops_seller_fee_config WHERE singleton = true;
    IF NOT p_override AND (v_ist_hour < v_cfg.window_start_hour OR v_ist_hour >= v_cfg.window_end_hour) THEN
        RAISE EXCEPTION 'Outside settlement window (%:00-%:00 IST) - pass p_override=true to force (audited)',
            v_cfg.window_start_hour, v_cfg.window_end_hour;
    END IF;

    UPDATE public.seller_settlements
    SET status = 'settled', utr = p_utr, settled_at = now(), settled_by = auth.uid()
    WHERE id = p_settlement_id;

    UPDATE public.settlement_ledger
    SET status = 'settled', payout_reference = p_utr, settled_at = now()
    WHERE settlement_id = p_settlement_id AND status = 'pending';

    PERFORM public.record_audit_log(
        auth.uid(), 'admin', 'seller_batch_settled', 'seller_settlements', p_settlement_id,
        jsonb_build_object('status', 'pending'),
        jsonb_build_object('utr', p_utr, 'net_paise', v_row.net_paise, 'window_override', p_override)
    );

    RETURN jsonb_build_object('ok', true, 'status', 'settled', 'utr', p_utr, 'net_paise', v_row.net_paise);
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

    -- Row 41: cross-check the batch door. If settle_seller_batch already
    -- settled this settlement under a different UTR, money already moved —
    -- refuse instead of overwriting the UTR and paying again.
    SELECT * INTO v_batch FROM public.seller_settlements WHERE id = v_row.settlement_id FOR UPDATE;
    IF FOUND AND v_batch.status = 'settled' THEN
        IF v_batch.utr = p_utr THEN
            RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'utr', v_batch.utr);
        END IF;
        RAISE EXCEPTION 'Settlement already settled with UTR % — refusing a second payment (%)', v_batch.utr, p_utr;
    END IF;
    IF EXISTS (SELECT 1 FROM public.seller_payouts
                WHERE settlement_id = v_row.settlement_id AND status = 'paid' AND id <> p_payout_id) THEN
        RAISE EXCEPTION 'Another payout for this settlement is already paid';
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

REVOKE ALL ON FUNCTION public.settle_seller_batch(UUID, TEXT, BOOLEAN) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_seller_batch(UUID, TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.mark_seller_payout_paid(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_seller_payout_paid(UUID, TEXT, TEXT) TO authenticated, service_role;
