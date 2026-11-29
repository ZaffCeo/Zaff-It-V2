-- 050: Refund execution rails (Returns wave 2) — applied live as `refund_exec_050`
-- COD returns: complete_manual_refund credits wallet coins (10 coins = ₹1) and
-- closes the return. Prepaid returns: razorpay-create-refund edge fn claims a
-- pending refunds row FIRST (uq_refunds_idem unique index = double-refund guard
-- at DB level; Razorpay refunds are not natively idempotent), calls Razorpay,
-- and razorpay-webhook v12 completes the return on refund.processed.
-- E2E (live, JWT-claims): admin_list_returns admin-OK / non-admin BLOCKED ·
-- COD loop approve → complete_manual_refund OK (890 coins for ₹89.00,
-- balance_after consistent, return completed, audit logged) · prepaid path
-- real-money E2E pending device Razorpay test (fn guards deployed).

ALTER TABLE public.wallet_ledger DROP CONSTRAINT wallet_ledger_reference_type_check;
ALTER TABLE public.wallet_ledger ADD CONSTRAINT wallet_ledger_reference_type_check
    CHECK (reference_type = ANY (ARRAY[
        'order'::text, 'review'::text, 'referral'::text, 'redemption'::text,
        'admin'::text, 'expiry'::text, 'first500'::text, 'service_request'::text,
        'return_request'::text]));

CREATE UNIQUE INDEX uq_refunds_idem
    ON public.refunds (idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_list_returns(p_status text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_user uuid := auth.uid();
BEGIN
    IF v_user IS NULL OR NOT is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
    IF p_status IS NOT NULL AND p_status NOT IN
        ('requested','approved','rejected','refund_initiated','completed') THEN
        RAISE EXCEPTION 'Invalid status filter';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', r.id, 'status', r.status, 'reason', r.reason,
            'description', r.description, 'refund_mode', r.refund_mode,
            'refund_amount_paise', r.refund_amount_paise, 'decision_note', r.decision_note,
            'created_at', r.created_at, 'decided_at', r.decided_at,
            'order_id', r.order_id, 'order_number', o.order_number,
            'payment_method', o.payment_method, 'order_total_paise', o.total_paise,
            'customer_name', p.full_name, 'customer_phone', p.phone,
            'store_name', s.name) ORDER BY r.created_at DESC)
        FROM public.return_requests r
        JOIN public.orders o ON o.id = r.order_id
        LEFT JOIN public.profiles p ON p.id = r.customer_id
        LEFT JOIN public.stores s ON s.id = r.store_id
        WHERE (p_status IS NULL OR r.status = p_status)
          AND r.status NOT IN ('rejected','completed')
    ), '[]'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_manual_refund(
    p_return_id uuid, p_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_user uuid := auth.uid();
    v_row public.return_requests%ROWTYPE;
    v_order public.orders%ROWTYPE;
    v_coins integer;
    v_balance integer := 0;
BEGIN
    IF v_user IS NULL OR NOT is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
    SELECT * INTO v_row FROM public.return_requests WHERE id = p_return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found'; END IF;
    IF v_row.status <> 'approved' THEN RAISE EXCEPTION 'Return approved hona chahiye (abhi: %)', v_row.status; END IF;
    IF v_row.refund_mode <> 'manual' THEN RAISE EXCEPTION 'Ye return manual mode ka nahi hai (%)', v_row.refund_mode; END IF;
    SELECT * INTO v_order FROM public.orders WHERE id = v_row.order_id;

    v_coins := GREATEST(1, FLOOR(COALESCE(v_row.refund_amount_paise, 0) / 10.0))::integer;
    SELECT COALESCE(balance_after, 0) INTO v_balance
    FROM public.wallet_ledger WHERE user_id = v_order.customer_id
    ORDER BY created_at DESC LIMIT 1;

    INSERT INTO public.wallet_ledger (
        user_id, entry_type, source_type, coins, remaining_coins,
        reason, reference_type, reference_id, balance_after
    ) VALUES (
        v_order.customer_id, 'refund', 'refund', v_coins, v_coins,
        'COD return refund ' || v_order.order_number,
        'return_request', p_return_id, v_balance + v_coins);

    UPDATE public.return_requests
    SET status = 'completed',
        decision_note = concat_ws(' | ', decision_note,
            'wallet+' || v_coins || ' coins' ||
            CASE WHEN nullif(trim(coalesce(p_note, '')), '') IS NOT NULL
                 THEN ' — ' || trim(p_note) ELSE '' END),
        updated_at = now()
    WHERE id = p_return_id;

    PERFORM public.record_audit_log(v_user, 'admin', 'manual_refund_completed',
        'return_requests', p_return_id,
        jsonb_build_object('old_status', v_row.status),
        jsonb_build_object('coins', v_coins, 'order', v_order.order_number));

    RETURN jsonb_build_object('ok', true, 'return_id', p_return_id, 'status', 'completed',
        'coins_credited', v_coins, 'customer_id', v_order.customer_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_returns(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_manual_refund(uuid, text) TO authenticated;
