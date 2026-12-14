-- ════════════════════════════════════════════════════════════════════════════
-- 142: Partial refunds, the refundable-balance guard, and the seller debit
--      that follows the money instead of the order.
--
-- WHY THIS EXISTS (payment-engine review, requirements 4-5)
--
--   `refunds` has always allowed more than one row per payment
--   (unique(idempotency_key), not unique(payment_id)) and Razorpay has always
--   supported partial refunds (amount < payment amount, `refund_status:
--   'partial'` on the payment entity). What was missing is the *ledger* half:
--
--   1. `payments.status` accepted exactly
--        created | authorized | captured | failed | refund_pending | refunded
--      so a partial refund had nowhere to live. `complete_refund` (093) set
--      `payments.status='refunded'` and `orders.status='refunded'` for ANY
--      refunded amount: refund ₹40 of a ₹500 order and the books say the whole
--      payment came back (requirement 4: partially refunded is its own state).
--
--   2. Consequence of (1): `razorpay-webhook` guards re-capture with
--        .not('status','in','("captured","refunded","partially_refunded")')
--      — a filter on a value the CHECK constraint rejected, i.e. dead text.
--
--   3. There was no balance check anywhere in SQL. The Edge Function compared
--      one return's amount against the *full* captured amount, so two approved
--      returns of 60% each could refund 120% of the payment. Razorpay would
--      refuse the second one (it tracks amount_refunded), but the local claim
--      row would exist and a manual retry/dashboard refund could still move
--      real money. Requirement 5: "Never refund more than the eligible amount".
--      The limit now lives in the database, where every caller inherits it.
--
--   4. `record_seller_refund_debit` (093) wrote "one reversal per order" and
--      returned the first one for any later call. With full refunds only, that
--      was exact. With partials it silently under-debits: two 30% refunds debit
--      the seller 30%, not 60%. It is now a *target minus already debited*
--      calculation, so the seller owes exactly the refunded share however many
--      partials arrive and a replay inserts nothing.
--
-- WHAT THIS MIGRATION DOES
--
--   1. `payments.status` += 'partially_refunded'
--      `orders.payment_state` += 'partially_refunded'
--      `sync_order_payment_state()` maps it (the 139 trigger already reacts to
--      UPDATE OF status).
--
--   2. `payment_refundable_paise(payment_id)` — the single definition of
--      "how much of this payment can still be refunded":
--        captured-ish amount − SUM(pending + processed refunds)
--      `failed` refunds do not count (no money moved), `pending` claims do (the
--      money may move at any moment).
--
--   3. `trg_refund_balance_guard` on `refunds` — a BEFORE INSERT/UPDATE OF
--      (amount_paise, status) trigger that refuses any pending/processed row
--      which would push the sum over the captured amount. The invariant a
--      future caller cannot forget; it also covers manual SQL and dashboard
--      repair inserts.
--
--   4. `record_seller_refund_debit` — delta-based, takes the *cumulative*
--      refunded amount of the payment.
--
--   5. `complete_refund(id, razorpay_refund_id)` — partial-aware completion
--      (signature unchanged): sums the money that actually moved, sets
--      payments.status = 'partially_refunded' or 'refunded',
--      orders.status    = 'refunded' only when the payment is fully returned,
--      and returns `refunded_paise` / `remaining_paise` / `payment_status`
--      alongside the existing keys.
--
--   6. `claim_order_refund(order_id)` — claims the *remaining* balance, not the
--      original amount, so a cancellation after a partial return refund closes
--      the books instead of asking Razorpay for money already returned.
--
-- ROLLBACK
--   * restore claim_order_refund / complete_refund / record_seller_refund_debit
--     from 093
--   * DROP TRIGGER trg_refund_balance_guard ON public.refunds;
--     DROP FUNCTION public.refund_balance_guard();
--     DROP FUNCTION public.payment_refundable_paise(uuid);
--   * re-add the narrower CHECKs (only possible while no partially refunded row
--     exists — which is the point of the column)
--
-- SAFETY: additive vocabulary, three replaced functions, one new function, one
-- new trigger. No row is rewritten, no existing status value changes meaning,
-- and every pre-existing refund row (all of them `processed` with amount = full
-- payment) still maps to `payments.status='refunded'` exactly as before.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. Vocabulary: a partial refund is a payment state ──────────────────────
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE public.payments
    ADD CONSTRAINT payments_status_check
    CHECK (status IN (
        'created', 'authorized', 'captured', 'failed',
        'refund_pending', 'partially_refunded', 'refunded'
    ));

-- `orders.payment_state` mirrors `payments.status` (139). If the payment can be
-- partially refunded, the derived column must be able to say so.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_state_check;
ALTER TABLE public.orders
    ADD CONSTRAINT orders_payment_state_check
    CHECK (payment_state IN (
        'unpaid', 'paid', 'failed', 'refund_pending',
        'partially_refunded', 'refunded'
    ));

CREATE OR REPLACE FUNCTION public.sync_order_payment_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_state TEXT;
BEGIN
    v_state := CASE NEW.status
        WHEN 'captured' THEN 'paid'
        WHEN 'failed' THEN 'failed'
        WHEN 'refund_pending' THEN 'refund_pending'
        WHEN 'partially_refunded' THEN 'partially_refunded'
        WHEN 'refunded' THEN 'refunded'
        ELSE 'unpaid'
    END;

    UPDATE public.orders o
    SET payment_state = v_state
    WHERE o.id = NEW.order_id
      AND o.payment_state IS DISTINCT FROM v_state;

    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_order_payment_state() FROM public, anon, authenticated;

-- ─── 2. The refundable balance, defined once ─────────────────────────────────
/*
 * `pending` counts because the money may move at any moment (the Edge Function
 * claims the row before it calls Razorpay); `processed` counts because it did.
 * `failed` does not — nothing left the merchant account.
 *
 * A `created` or `failed` payment has nothing to give back: a payment that was
 * never captured cannot be refunded (Razorpay refuses it too).
 */
CREATE OR REPLACE FUNCTION public.payment_refundable_paise(p_payment_id uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_payment public.payments%ROWTYPE;
    v_taken   integer;
BEGIN
    SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment % not found', p_payment_id;
    END IF;

    IF v_payment.status NOT IN
        ('captured', 'partially_refunded', 'refund_pending', 'refunded', 'authorized') THEN
        RETURN 0;
    END IF;

    SELECT COALESCE(SUM(r.amount_paise), 0) INTO v_taken
    FROM public.refunds r
    WHERE r.payment_id = p_payment_id
      AND r.status IN ('pending', 'processed');

    RETURN GREATEST(v_payment.amount_paise - v_taken, 0);
END;
$function$;

REVOKE ALL ON FUNCTION public.payment_refundable_paise(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_refundable_paise(uuid) TO service_role;

-- ─── 3. The guard every future refund caller inherits ────────────────────────
/*
 * Fires for INSERT and for UPDATE OF (amount_paise, status). The row being
 * written is excluded from the sum so raising its own amount is still checked
 * once, against the others.
 *
 * Deliberately a table trigger rather than a constraint: the invariant spans
 * rows (SUM over one payment), which a CHECK cannot see.
 */
CREATE OR REPLACE FUNCTION public.refund_balance_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_payment  public.payments%ROWTYPE;
    v_others   integer;
BEGIN
    -- A failed refund holds no money; nothing to guard.
    IF NEW.status NOT IN ('pending', 'processed') THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_payment FROM public.payments WHERE id = NEW.payment_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Refund references unknown payment %', NEW.payment_id;
    END IF;

    -- Requirement 5: verify the original payment. A payment that never captured
    -- (created) or failed has nothing to give back, whatever the caller thinks.
    IF v_payment.status IN ('created', 'failed') THEN
        RAISE EXCEPTION 'Payment % is %, not refundable', v_payment.id, v_payment.status;
    END IF;

    SELECT COALESCE(SUM(r.amount_paise), 0) INTO v_others
    FROM public.refunds r
    WHERE r.payment_id = NEW.payment_id
      AND r.id IS DISTINCT FROM NEW.id
      AND r.status IN ('pending', 'processed');

    IF v_others + NEW.amount_paise > v_payment.amount_paise THEN
        RAISE EXCEPTION
            'Refund % would exceed the captured payment: % already claimed + % requested > %',
            COALESCE(NEW.id::text, '(new)'),
            v_others, NEW.amount_paise, v_payment.amount_paise;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.refund_balance_guard() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_refund_balance_guard ON public.refunds;
CREATE TRIGGER trg_refund_balance_guard
    BEFORE INSERT OR UPDATE OF amount_paise, status ON public.refunds
    FOR EACH ROW
    EXECUTE FUNCTION public.refund_balance_guard();

-- ─── 4. `record_seller_refund_debit`: target minus already debited ───────────
/*
 * `p_refund_paise` is now the CUMULATIVE refunded amount of the payment, not
 * this one refund's amount. That makes the reversal a pure function of state:
 *   target    = credited_net × refunded / payment_amount   (full ⇒ all of it)
 *   delta     = target − already debited
 *   delta > 0 ⇒ insert one more `refund_debit` row for exactly that delta
 *   delta ≤ 0 ⇒ replay, insert nothing, return the existing row's id
 *
 * A cancelled (never delivered) order has no `order_credit` and still gets no
 * debit. `build_seller_settlements` sums every pending debit for the store, so
 * several rows per order settle correctly.
 */
CREATE OR REPLACE FUNCTION public.record_seller_refund_debit(
    p_order_id         uuid,
    p_refund_paise     integer,
    p_reversible_paise integer DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_credit    public.settlement_ledger%ROWTYPE;
    v_target    integer;
    v_debited   integer;
    v_existing  uuid;
    v_delta     integer;
    v_id        uuid;
BEGIN
    SELECT * INTO v_credit FROM public.settlement_ledger
     WHERE order_id = p_order_id AND entry_type = 'order_credit'
     ORDER BY created_at, id
     LIMIT 1;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF p_reversible_paise IS NULL OR p_reversible_paise <= 0
       OR p_refund_paise >= p_reversible_paise THEN
        v_target := v_credit.net_amount_paise;
    ELSE
        v_target := round(v_credit.net_amount_paise::numeric
                          * p_refund_paise / p_reversible_paise)::integer;
    END IF;

    SELECT COALESCE(SUM(-net_amount_paise), 0), (array_agg(id ORDER BY created_at, id))[1]
      INTO v_debited, v_existing
    FROM public.settlement_ledger
    WHERE order_id = p_order_id
      AND entry_type = 'refund_debit'
      AND status <> 'reversed';

    v_delta := v_target - v_debited;

    -- Replay or nothing new owed: the first reversal row is the receipt.
    IF v_delta <= 0 THEN
        RETURN v_existing;
    END IF;

    INSERT INTO public.settlement_ledger (
        merchant_id, store_id, order_id, entry_type,
        gross_amount_paise, commission_paise, net_amount_paise, status
    ) VALUES (
        v_credit.merchant_id, v_credit.store_id, p_order_id, 'refund_debit',
        -v_delta, 0, -v_delta, 'pending'
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_seller_refund_debit(uuid, integer, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_seller_refund_debit(uuid, integer, integer)
    TO service_role;

-- ─── 5. `complete_refund`: partial-aware, same signature ─────────────────────
/*
 * Kept compatible with 093's contract:
 *   - replay of an already-`processed` refund is still `deduplicated: true` and
 *     still re-runs the seller debit (the repair path);
 *   - a `ret_<uuid>` claim still closes its return request;
 *   - every completion writes `refund_completed` to the audit log.
 *
 * New: the payment's destination depends on the total returned, the order is
 * only marked `refunded` when the whole payment came back (a partial refund of
 * a delivered order must not rewrite the delivery history), and the seller
 * debit is computed from the cumulative refunded amount.
 */
CREATE OR REPLACE FUNCTION public.complete_refund(
    p_refund_id            uuid,
    p_razorpay_refund_id   text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_ref        public.refunds%ROWTYPE;
    v_payment    public.payments%ROWTYPE;
    v_return_id  uuid;
    v_debit      uuid;
    v_dedup      boolean := false;
    v_total      integer;
    v_remaining  integer;
    v_pay_status text;
    v_order_status text;
BEGIN
    SELECT * INTO v_ref FROM public.refunds WHERE id = p_refund_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Refund % not found', p_refund_id;
    END IF;

    SELECT * INTO v_payment FROM public.payments WHERE id = v_ref.payment_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Refund % references unknown payment', v_ref.id;
    END IF;

    IF v_ref.status = 'processed' THEN
        -- Replay. The writes below are idempotent, and running them again is
        -- the repair path for a delivery that detoured before the debit.
        v_dedup := true;
    ELSE
        UPDATE public.refunds
           SET status = 'processed',
               processed_at = COALESCE(processed_at, now()),
               razorpay_refund_id = COALESCE(razorpay_refund_id,
                                             NULLIF(btrim(p_razorpay_refund_id), '')),
               updated_at = now()
         WHERE id = v_ref.id;

        -- Money that has actually moved for this payment, including this row.
        SELECT COALESCE(SUM(r.amount_paise), 0) INTO v_total
        FROM public.refunds r
        WHERE r.payment_id = v_ref.payment_id
          AND r.status = 'processed';

        IF v_total >= v_payment.amount_paise THEN
            v_pay_status := 'refunded';
        ELSE
            v_pay_status := 'partially_refunded';
        END IF;

        UPDATE public.payments
           SET status = v_pay_status, updated_at = now()
         WHERE id = v_ref.payment_id
           AND status IN ('captured', 'refund_pending', 'authorized', 'partially_refunded');

        -- Full reversal closes the order; a partial leaves the fulfilment
        -- history alone. `refund_pending` cannot survive a partial refund
        -- (a cancellation refunds the remaining balance, so it lands on
        -- 'refunded'), so this only fires on a genuinely stuck order.
        IF v_total >= v_payment.amount_paise THEN
            UPDATE public.orders
               SET status = 'refunded', updated_at = now()
             WHERE id = v_ref.order_id
               AND status <> 'refunded';
        END IF;

        -- Return flow: 'ret_<return_id>' claims close their return request.
        IF v_ref.idempotency_key ~ '^ret_[0-9a-fA-F-]{36}$' THEN
            v_return_id := substring(v_ref.idempotency_key from 5)::uuid;
            UPDATE public.return_requests
               SET status = 'completed', updated_at = now()
             WHERE id = v_return_id
               AND status IN ('approved', 'refund_initiated');
        END IF;

        PERFORM public.record_audit_log(
            NULL, 'system', 'refund_completed', 'refunds', v_ref.id,
            jsonb_build_object('status', v_ref.status),
            jsonb_build_object('order_id', v_ref.order_id,
                               'amount_paise', v_ref.amount_paise,
                               'refunded_total_paise', v_total,
                               'payment_status', v_pay_status,
                               'razorpay_refund_id',
                               COALESCE(v_ref.razorpay_refund_id, p_razorpay_refund_id)));
    END IF;

    -- Cumulative amount, so the seller debit is a function of the books and a
    -- replay computes a delta of zero instead of double-debiting.
    SELECT COALESCE(SUM(r.amount_paise), 0) INTO v_total
    FROM public.refunds r
    WHERE r.payment_id = v_ref.payment_id
      AND r.status = 'processed';

    v_debit := public.record_seller_refund_debit(
        v_ref.order_id, v_total, v_payment.amount_paise);

    -- Read the post-write truth instead of assuming it: a replay must report
    -- the same numbers as the first delivery.
    v_remaining := public.payment_refundable_paise(v_ref.payment_id);
    SELECT status INTO v_pay_status FROM public.payments WHERE id = v_ref.payment_id;
    SELECT status INTO v_order_status FROM public.orders WHERE id = v_ref.order_id;

    RETURN jsonb_build_object(
        'ok', true, 'deduplicated', v_dedup,
        'refund_id', v_ref.id, 'order_id', v_ref.order_id,
        'amount_paise', v_ref.amount_paise,
        'refunded_paise', GREATEST(v_payment.amount_paise - v_remaining, 0),
        'remaining_paise', v_remaining,
        'payment_status', v_pay_status,
        'order_status', v_order_status,
        'seller_debit_id', v_debit);
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_refund(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_refund(uuid, text) TO service_role;

-- ─── 6. `claim_order_refund`: claim what is left, not what was charged ───────
CREATE OR REPLACE FUNCTION public.claim_order_refund(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_order    public.orders%ROWTYPE;
    v_payment  public.payments%ROWTYPE;
    v_ref      public.refunds%ROWTYPE;
    v_key      text := 'ord_' || p_order_id::text;
    v_balance  integer;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    -- Already claimed (by the cancellation, or by an earlier call): return it.
    SELECT * INTO v_ref FROM public.refunds WHERE idempotency_key = v_key;
    IF FOUND THEN
        SELECT * INTO v_payment FROM public.payments WHERE id = v_ref.payment_id;
        RETURN jsonb_build_object(
            'ok', true, 'deduplicated', true,
            'refund_id', v_ref.id, 'order_id', p_order_id,
            'payment_id', v_ref.payment_id,
            'amount_paise', v_ref.amount_paise, 'status', v_ref.status,
            'razorpay_payment_id', v_payment.razorpay_payment_id);
    END IF;

    IF v_order.status <> 'refund_pending' THEN
        RAISE EXCEPTION 'Order % is %, not refund_pending — nothing to refund',
            v_order.order_number, v_order.status;
    END IF;

    SELECT * INTO v_payment FROM public.payments
     WHERE order_id = p_order_id
       AND provider = 'razorpay'
       AND status IN ('captured', 'refund_pending', 'partially_refunded')
     ORDER BY created_at DESC
     LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order % has no captured razorpay payment to refund', v_order.order_number;
    END IF;
    IF v_payment.razorpay_payment_id IS NULL THEN
        RAISE EXCEPTION 'Payment % has no Razorpay payment id — refund not possible', v_payment.id;
    END IF;

    /*
     * 142: a return may already have refunded part of this payment. Refunding
     * the original amount would ask Razorpay for money that is not there and
     * trip the balance guard; the remaining balance is the amount that closes
     * the books.
     */
    v_balance := public.payment_refundable_paise(v_payment.id);
    IF v_balance <= 0 THEN
        RAISE EXCEPTION 'Payment % is already fully refunded — nothing to refund', v_payment.id;
    END IF;

    INSERT INTO public.refunds (
        payment_id, order_id, amount_paise, reason, status, idempotency_key
    ) VALUES (
        v_payment.id, p_order_id, v_balance,
        'Order ' || v_order.order_number || ' cancelled — refund', 'pending', v_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING * INTO v_ref;

    IF v_ref.id IS NULL THEN
        -- Lost the insert race: another session holds the claim.
        SELECT * INTO v_ref FROM public.refunds WHERE idempotency_key = v_key;
        RETURN jsonb_build_object(
            'ok', true, 'deduplicated', true,
            'refund_id', v_ref.id, 'order_id', p_order_id,
            'payment_id', v_ref.payment_id,
            'amount_paise', v_ref.amount_paise, 'status', v_ref.status,
            'razorpay_payment_id', v_payment.razorpay_payment_id);
    END IF;

    RETURN jsonb_build_object(
        'ok', true, 'deduplicated', false,
        'refund_id', v_ref.id, 'order_id', p_order_id,
        'payment_id', v_ref.payment_id,
        'amount_paise', v_ref.amount_paise, 'status', v_ref.status,
        'razorpay_payment_id', v_payment.razorpay_payment_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_order_refund(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_order_refund(uuid) TO service_role;

-- ─── 7. Invariant: no live payment is over-refunded ─────────────────────────
DO $$
DECLARE
    v_bad integer;
BEGIN
    SELECT count(*) INTO v_bad
    FROM (
        SELECT r.payment_id
        FROM public.refunds r
        WHERE r.status IN ('pending', 'processed')
        GROUP BY r.payment_id
        HAVING SUM(r.amount_paise) > (
            SELECT p.amount_paise FROM public.payments p WHERE p.id = r.payment_id
        )
    ) over_refunded;

    IF v_bad > 0 THEN
        RAISE EXCEPTION
            '142 pre-flight: % payment(s) already have pending+processed refunds above the captured amount. Resolve them before applying this migration.',
            v_bad;
    END IF;
END $$;

COMMIT;
