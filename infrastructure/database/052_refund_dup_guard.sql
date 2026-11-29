-- 052: Duplicate full-refund guards (CR review 2 of PR #67) — applied live as `refund_dup_guard_052`
-- (1) request_order_return: reject new return requests on orders that already
--     have a COMPLETED return (full refund already paid). Verified live: second
--     request on the refunded COD order → 'Is order ka refund ho chuka hai'.
-- (2) complete_manual_refund: ORDER row FOR UPDATE (per-order serialization) +
--     reject when any OTHER return of the same order is already completed —
--     check + wallet_credit + status flip in ONE transaction, so concurrent
--     completions cannot double-pay.
-- (3) Re-assert 049's write-revokes in their own migration file (049 untouched).

CREATE OR REPLACE FUNCTION public.request_order_return(p_order_id uuid, p_reason text, p_description text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_user   uuid := auth.uid();
    v_reason text := trim(coalesce(p_reason, ''));
    v_desc   text := nullif(trim(coalesce(p_description, '')), '');
    v_order  public.orders%ROWTYPE;
    v_open   uuid;
BEGIN
    IF v_user IS NULL THEN RAISE EXCEPTION 'Sign-in required'; END IF;
    IF char_length(v_desc) > 500 THEN RAISE EXCEPTION 'Description 500 characters se chhoti rakho'; END IF;
    IF v_reason NOT IN ('damaged','wrong_item','missing_item','quality','not_as_described','late','other') THEN
        RAISE EXCEPTION 'Invalid return reason';
    END IF;

    SELECT * INTO v_order FROM public.orders
    WHERE id = p_order_id AND customer_id = v_user AND status = 'delivered';
    IF NOT FOUND THEN RAISE EXCEPTION 'Return sirf apne DELIVERED orders par possible hai'; END IF;

    IF v_order.delivered_at < now() - INTERVAL '48 hours' THEN
        RAISE EXCEPTION 'Return window (48 ghante) nikal gaya — order % ko % ko deliver hua tha',
            v_order.order_number, to_char(v_order.delivered_at, 'DD Mon HH24:MI');
    END IF;

    SELECT id INTO v_open FROM public.return_requests
    WHERE order_id = p_order_id AND status NOT IN ('rejected','completed');
    IF v_open IS NOT NULL THEN RAISE EXCEPTION 'Is order ka return already open hai'; END IF;

    -- Duplicate full-refund guard: completed return = money already paid.
    IF EXISTS (SELECT 1 FROM public.return_requests
               WHERE order_id = p_order_id AND status = 'completed') THEN
        RAISE EXCEPTION 'Is order ka refund ho chuka hai — dobara return nahi';
    END IF;

    INSERT INTO public.return_requests (order_id, customer_id, store_id, reason, description)
    VALUES (p_order_id, v_user, v_order.store_id, v_reason, v_desc)
    RETURNING id INTO v_open;

    PERFORM public.record_audit_log(v_user, 'customer', 'return_requested', 'return_requests', v_open,
        NULL, jsonb_build_object('order_id', p_order_id, 'reason', v_reason));

    RETURN jsonb_build_object('ok', true, 'return_id', v_open, 'status', 'requested');
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_manual_refund(
    p_return_id uuid, p_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_user     uuid := auth.uid();
    v_row      public.return_requests%ROWTYPE;
    v_order    public.orders%ROWTYPE;
    v_coins    integer;
    v_credited integer;
BEGIN
    IF v_user IS NULL OR NOT is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

    SELECT * INTO v_row FROM public.return_requests WHERE id = p_return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found'; END IF;
    IF v_row.status <> 'approved' THEN RAISE EXCEPTION 'Return approved hona chahiye (abhi: %)', v_row.status; END IF;
    IF v_row.refund_mode <> 'manual' THEN RAISE EXCEPTION 'Ye return manual mode ka nahi hai (%)', v_row.refund_mode; END IF;

    -- Per-order serialization: two completions for one order cannot interleave.
    SELECT * INTO v_order FROM public.orders WHERE id = v_row.order_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

    -- Duplicate full-refund guard, same transaction as the credit.
    IF EXISTS (SELECT 1 FROM public.return_requests
               WHERE order_id = v_row.order_id AND status = 'completed' AND id <> p_return_id) THEN
        RAISE EXCEPTION 'Is order ka full refund pehle ho chuka hai — duplicate block';
    END IF;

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

REVOKE INSERT, UPDATE, DELETE ON public.return_requests FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.return_requests FROM anon;
GRANT SELECT ON public.return_requests TO authenticated;

GRANT EXECUTE ON FUNCTION public.request_order_return(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_manual_refund(uuid, text) TO authenticated;
