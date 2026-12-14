-- ════════════════════════════════════════════════════════════════════════════
-- 143: Payment reconciliation — the work list, and the schedule that drains it.
--
-- WHY THIS EXISTS (requirement 7)
--
--   Webhooks are the source of truth, but a webhook that never arrived (deploy
--   window, a mis-set secret, Razorpay disabling an endpoint after 24h of
--   failures) leaves a payment in a state nobody will revisit: `created` forever
--   with an order stuck in `payment_pending`, or `authorized` with money held but
--   not captured. The customer has been charged and our books say otherwise.
--
--   There was no reconciliation job for payments at all. What existed:
--     * `expire_stale_payment_pending_orders(30)` — cancels the *order* 30 min
--       later. Correct for the abandoned cart; wrong for the customer whose
--       capture landed at minute 31 (that is exactly the late-capture flag the
--       webhook writes, with nothing scheduled to look at it).
--     * `zaff-reconcile-settlements` — seller payouts, not gateway payments.
--
-- WHAT THIS MIGRATION DOES
--
--   1. `ops_payment_reconcile_token` — one shared secret, generated in the
--      database, readable only by service_role (no RLS policies, no grants).
--      The cron job reads it, and `razorpay-reconcile` compares the header
--      against this same row, so there is one source of truth and no secret in
--      git or in the app bundle.
--
--   2. `payments_needing_reconciliation(limit)` — the work list, defined once in
--      SQL so it is testable and so the definition cannot drift between the
--      function and the ops runbook. Three classes, oldest first:
--        stale_unpaid       created > 10 min ago      (customer may have paid)
--        authorized_hold    authorized                 (money held, not captured)
--        captured_without_id captured, no provider id  (webhook wrote no id)
--
--   3. `zaff-reconcile-payments` every 30 minutes → pg_net POST to the Edge
--      Function. No new service, no paid background worker: the same pg_cron the
--      other 11 jobs use. The job is created inside a DO block because a local
--      Postgres (PGlite) has no pg_cron — same convention as 012/020.
--
-- READ-ONLY TOWARDS RAZORPAY: the Edge Function only issues GETs to
-- /v1/orders/:id/payments, and applies a state only when the provider's answer
-- is unambiguous (captured + amount + currency match). Everything else becomes
-- an `audit_logs` row for a human.
--
-- ROLLBACK
--   select cron.unschedule('zaff-reconcile-payments');
--   drop function public.payments_needing_reconciliation(integer);
--   drop table public.ops_payment_reconcile_token;
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. The shared secret ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ops_payment_reconcile_token (
    id         INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    token_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.ops_payment_reconcile_token (id, token_text)
VALUES (
    1,
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
)
ON CONFLICT (id) DO NOTHING;

-- No policies and no grants: service_role (and postgres) only. The mobile app
-- cannot read this even with a valid JWT, and neither can the anon key.
ALTER TABLE public.ops_payment_reconcile_token ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ops_payment_reconcile_token FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.ops_payment_reconcile_token IS
    'Shared secret for the payment reconciliation cron -> razorpay-reconcile. Read by the cron job and compared by the Edge Function; never leaves the database.';

-- ─── 2. The work list ───────────────────────────────────────────────────────
/*
 * `STABLE`, explicit `LIMIT` (a runaway list is a runaway API bill), oldest
 * first so a payment cannot starve behind newer ones.
 */
CREATE OR REPLACE FUNCTION public.payments_needing_reconciliation(p_limit integer DEFAULT 25)
RETURNS TABLE (
    payment_id          uuid,
    order_id            uuid,
    razorpay_order_id   text,
    status              text,
    amount_paise        integer,
    currency            text,
    created_at          timestamptz,
    reason              text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT p.id,
           p.order_id,
           p.razorpay_order_id,
           p.status,
           p.amount_paise,
           p.currency,
           p.created_at,
           CASE
               WHEN p.status = 'captured' AND p.razorpay_payment_id IS NULL
                   THEN 'captured_without_id'
               WHEN p.status = 'authorized'
                   THEN 'authorized_hold'
               ELSE 'stale_unpaid'
           END
      FROM public.payments p
     WHERE p.provider = 'razorpay'
       AND p.razorpay_order_id IS NOT NULL
       AND (
              (p.status = 'created'    AND p.created_at < now() - interval '10 minutes')
           OR (p.status = 'authorized')
           OR (p.status = 'captured'   AND p.razorpay_payment_id IS NULL)
       )
     ORDER BY p.created_at
     LIMIT GREATEST(COALESCE(p_limit, 25), 1);
$function$;

REVOKE ALL ON FUNCTION public.payments_needing_reconciliation(integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payments_needing_reconciliation(integer) TO service_role;

-- ─── 3. The schedule ────────────────────────────────────────────────────────
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'zaff-reconcile-payments') THEN
        PERFORM cron.schedule(
            'zaff-reconcile-payments',
            '*/30 * * * *',
            $cron$
            SELECT net.http_post(
                url := 'https://mglypwlmwzktxnvlomke.supabase.co/functions/v1/razorpay-reconcile',
                headers := jsonb_build_object(
                    'Content-Type', 'application/json',
                    'x-reconcile-token', (SELECT token_text FROM public.ops_payment_reconcile_token WHERE id = 1)
                ),
                body := jsonb_build_object('limit', 25)
            );
            $cron$
        );
    END IF;
EXCEPTION WHEN others THEN
    RAISE NOTICE 'zaff-reconcile-payments schedule skipped: %', sqlerrm;
END;
$$;

COMMIT;
