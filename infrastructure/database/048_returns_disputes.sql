-- 048: Returns & Disputes MVP (backlog #4) — applied live as `returns_disputes_048`
-- Customer return flow: delivered order -> return request (48h window) ->
-- merchant/admin decision. Refund EXECUTION (razorpay-refund fn / COD wallet
-- policy) lands in the next migration — this wave stores the decision truthfully.
-- E2E (live, JWT-claims as QA users): create OK · duplicate BLOCKED · 48h window
-- ENFORCED · wrong-owner BLOCKED · admin approve OK (refund_mode=manual for COD,
-- amount captured, audit logged); test row cleaned after proof.

CREATE TABLE public.return_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    reason text NOT NULL CHECK (reason = ANY (ARRAY[
        'damaged'::text, 'wrong_item'::text, 'missing_item'::text,
        'quality'::text, 'not_as_described'::text, 'late'::text, 'other'::text])),
    description text CHECK (char_length(description) <= 500),
    status text NOT NULL DEFAULT 'requested' CHECK (status = ANY (ARRAY[
        'requested'::text, 'approved'::text, 'rejected'::text,
        'refund_initiated'::text, 'completed'::text])),
    refund_mode text CHECK (refund_mode = ANY (ARRAY[
        'razorpay_refund'::text, 'wallet_credit'::text, 'manual'::text])),
    refund_amount_paise integer CHECK (refund_amount_paise >= 0),
    decided_by uuid REFERENCES auth.users(id),
    decided_at timestamptz,
    decision_note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_return_open_order
    ON public.return_requests (order_id)
    WHERE status NOT IN ('rejected'::text, 'completed'::text);
CREATE INDEX idx_return_customer ON public.return_requests (customer_id, created_at DESC);

ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY return_select_participant ON public.return_requests
    FOR SELECT TO authenticated
    USING (customer_id = auth.uid() OR is_merchant_owner_of_store(store_id) OR is_admin());

CREATE POLICY return_insert_own ON public.return_requests
    FOR INSERT TO authenticated
    WITH CHECK (customer_id = auth.uid());

CREATE POLICY return_decide_merchant_or_admin ON public.return_requests
    FOR UPDATE TO authenticated
    USING (is_admin() OR is_merchant_owner_of_store(store_id))
    WITH CHECK (is_admin() OR is_merchant_owner_of_store(store_id));

-- RPC: customer raises a return on a DELIVERED order (48h window)
CREATE OR REPLACE FUNCTION public.request_order_return(
    p_order_id uuid, p_reason text, p_description text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_user uuid := auth.uid();
    v_reason text := trim(coalesce(p_reason, ''));
    v_desc text := nullif(trim(coalesce(p_description, '')), '');
    v_order public.orders%ROWTYPE;
    v_open uuid;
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

    INSERT INTO public.return_requests (order_id, customer_id, store_id, reason, description)
    VALUES (p_order_id, v_user, v_order.store_id, v_reason, v_desc)
    RETURNING id INTO v_open;

    PERFORM public.record_audit_log(v_user, 'customer', 'return_requested', 'return_requests', v_open,
        NULL, jsonb_build_object('order_id', p_order_id, 'reason', v_reason));

    RETURN jsonb_build_object('ok', true, 'return_id', v_open, 'status', 'requested');
END;
$function$;

-- RPC: merchant owner or admin decides the return
CREATE OR REPLACE FUNCTION public.decide_return_request(
    p_return_id uuid, p_decision text, p_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_user uuid := auth.uid();
    v_row public.return_requests%ROWTYPE;
    v_order public.orders%ROWTYPE;
    v_mode text;
BEGIN
    IF v_user IS NULL THEN RAISE EXCEPTION 'Sign-in required'; END IF;
    IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Decision approve ya reject hona chahiye'; END IF;

    SELECT * INTO v_row FROM public.return_requests WHERE id = p_return_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found'; END IF;
    IF NOT (is_admin() OR is_merchant_owner_of_store(v_row.store_id)) THEN
        RAISE EXCEPTION 'Sirf merchant owner ya admin decide kar sakta hai';
    END IF;
    IF v_row.status <> 'requested' THEN RAISE EXCEPTION 'Return already decided (%)', v_row.status; END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = v_row.order_id;

    IF p_decision = 'approve' THEN
        v_mode := CASE WHEN v_order.payment_method = 'razorpay' THEN 'razorpay_refund' ELSE 'manual' END;
        UPDATE public.return_requests
        SET status = 'approved', refund_mode = v_mode, refund_amount_paise = v_order.total_paise,
            decided_by = v_user, decided_at = now(),
            decision_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now()
        WHERE id = p_return_id;
        IF v_mode = 'razorpay_refund' THEN
            UPDATE public.orders SET status = 'refund_pending', updated_at = now()
            WHERE id = v_row.order_id AND status = 'delivered';
        END IF;
    ELSE
        UPDATE public.return_requests
        SET status = 'rejected', decided_by = v_user, decided_at = now(),
            decision_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now()
        WHERE id = p_return_id;
    END IF;

    PERFORM public.record_audit_log(v_user,
        CASE WHEN is_admin() THEN 'admin' ELSE 'merchant' END,
        'return_decided', 'return_requests', p_return_id,
        jsonb_build_object('old_status', v_row.status),
        jsonb_build_object('decision', p_decision, 'note', p_note));

    RETURN jsonb_build_object('ok', true, 'return_id', p_return_id,
        'status', CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
        'refund_mode', v_mode);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.request_order_return(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_return_request(uuid, text, text) TO authenticated;
