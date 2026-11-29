-- 051: Refund execution fixes (CodeRabbit review of 050) — applied live as `refund_exec_fix_051`
-- (1) admin_list_returns: open-only exclusion (rejected/completed) now applies
--     ONLY when p_status IS NULL — explicit terminal-status filters return records.
-- (2) complete_manual_refund: delegate crediting to the hardened wallet_credit
--     helper — it takes the shared customer advisory xact lock
--     (hashtextextended(uid, 77), same as wallet_redeem/expire writers),
--     reads spendable balance COALESCE-safely (new customers = 0) and
--     enforces the 100000-coin cap. Fixes CR-found race + NULL-balance bugs.
-- E2E re-run post-051: COD ₹89.00 → 890 coins, balance chain 4917 → 5807 consistent.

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
          AND (p_status IS NOT NULL OR r.status NOT IN ('rejected','completed'))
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
    v_credited integer;
BEGIN
    IF v_user IS NULL OR NOT is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
    SELECT * INTO v_row FROM public.return_requests WHERE id = p_return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found'; END IF;
    IF v_row.status <> 'approved' THEN RAISE EXCEPTION 'Return approved hona chahiye (abhi: %)', v_row.status; END IF;
    IF v_row.refund_mode <> 'manual' THEN RAISE EXCEPTION 'Ye return manual mode ka nahi hai (%)', v_row.refund_mode; END IF;
    SELECT * INTO v_order FROM public.orders WHERE id = v_row.order_id;

    v_coins := GREATEST(1, FLOOR(COALESCE(v_row.refund_amount_paise, 0) / 10.0))::integer;

    v_credited := public.wallet_credit(
        p_user_id => v_order.customer_id,
        p_coins => v_coins,
        p_source_type => 'refund',
        p_reason => 'COD return refund ' || v_order.order_number,
        p_expiry_days => NULL,
        p_reference_type => 'return_request',
        p_reference_id => p_return_id,
        p_clamp_to_cap => false);
    IF v_credited <= 0 THEN
        RAISE EXCEPTION 'Wallet credit 0 hua (cap?) — return complete nahi kiya';
    END IF;

    UPDATE public.return_requests
    SET status = 'completed',
        decision_note = concat_ws(' | ', decision_note,
            'wallet+' || v_credited || ' coins' ||
            CASE WHEN nullif(trim(coalesce(p_note, '')), '') IS NOT NULL
                 THEN ' — ' || trim(p_note) ELSE '' END),
        updated_at = now()
    WHERE id = p_return_id;

    PERFORM public.record_audit_log(v_user, 'admin', 'manual_refund_completed',
        'return_requests', p_return_id,
        jsonb_build_object('old_status', v_row.status),
        jsonb_build_object('coins', v_credited, 'order', v_order.order_number));

    RETURN jsonb_build_object('ok', true, 'return_id', p_return_id, 'status', 'completed',
        'coins_credited', v_credited, 'customer_id', v_order.customer_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_returns(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_manual_refund(uuid, text) TO authenticated;
