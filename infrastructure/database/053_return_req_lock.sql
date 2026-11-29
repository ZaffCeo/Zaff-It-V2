-- 053: request_order_return order-row FOR UPDATE (CR review 3 of PR #67)
-- applied live as `return_req_lock_053`. Locks the delivered order row BEFORE
-- the duplicate/open checks so this path serializes with complete_manual_refund
-- — a return request racing a refund completion sees the completed row after
-- acquiring the lock and is blocked.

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
    WHERE id = p_order_id AND customer_id = v_user AND status = 'delivered'
    FOR UPDATE;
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

GRANT EXECUTE ON FUNCTION public.request_order_return(uuid, text, text) TO authenticated;
