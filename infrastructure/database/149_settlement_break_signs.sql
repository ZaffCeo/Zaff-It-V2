-- ════════════════════════════════════════════════════════════════════════════
-- 149: a refund debit is not a broken credit.
--
-- FOUND BY: the 20-case end-to-end run (`scripts/e2e-20-cases.mjs`, case 19) —
-- a delivered order was refunded in full, the seller was debited correctly, and
-- `settlement_ledger_breaks()` then reported one break:
--
--     break_type 'commission_exceeds_gross'
--     gross -119300, commission 0, net -119300
--
-- The debit is right: `net = gross - commission` holds exactly, and the seller's
-- payable fell by the refunded amount. What is wrong is the invariant:
--
--     WHEN s.commission_paise > s.gross_amount_paise THEN 'commission_exceeds_gross'
--     WHEN s.net_amount_paise < 0 THEN 'negative_net'
--
-- Both tests assume every row is a credit. A `refund_debit` row is deliberately
-- negative (093 writes it that way), so 0 > -119300 reads as "commission above
-- gross", and any credit-time sign check fires on a perfectly ordinary reversal.
--
-- WHY THIS MATTERED AND WAS NOT CAUGHT
--   Production has zero refunds (`refunds` = 0 in the 2026-11-26 money snapshot),
--   so no `refund_debit` row has ever existed there. The moment the first refund is
--   processed, the admin money report starts claiming the ledger is broken while
--   the ledger is exactly right — the worst kind of alert, because it teaches
--   operators to ignore the one that matters.
--
-- WHAT THIS CHANGES
--   The sign rules now apply to the rows they were written for:
--     * `net = gross - commission` — all rows, unchanged and unconditional.
--     * `commission > gross` — only when gross is positive (a credit).
--     * `net < 0` — only for `order_credit` (a debit is meant to be negative).
--     * status/timestamp pairing — all rows, unchanged.
--   A debit whose net is *positive*, or whose commission is negative, is a new
--   break class: `debit_sign_wrong`. Nothing silently becomes valid.
--
-- ROLLBACK
--   Re-apply `public.settlement_ledger_breaks()` from
--   `infrastructure/database/122_ledger_balance_invariants.sql` verbatim.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.settlement_ledger_breaks()
RETURNS TABLE (
    entry_id UUID,
    merchant_id UUID,
    order_id UUID,
    break_type TEXT,
    expected BIGINT,
    recorded BIGINT,
    detail TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT
        s.id AS entry_id,
        s.merchant_id,
        s.order_id,
        CASE
            /* Arithmetic first: it is the only rule that needs no sign convention. */
            WHEN s.net_amount_paise <> s.gross_amount_paise - s.commission_paise THEN 'net_math'
            /* A credit cannot pay out more commission than it earned. */
            WHEN s.gross_amount_paise > 0 AND s.commission_paise > s.gross_amount_paise
                THEN 'commission_exceeds_gross'
            /* A credit cannot be negative, and a debit cannot be positive. The
               refund direction is the debit's whole purpose (093). */
            WHEN s.entry_type = 'order_credit' AND s.net_amount_paise < 0 THEN 'negative_net'
            WHEN s.entry_type = 'refund_debit' AND s.net_amount_paise > 0 THEN 'debit_sign_wrong'
            WHEN s.commission_paise < 0 THEN 'debit_sign_wrong'
            WHEN s.status = 'settled' AND s.settled_at IS NULL THEN 'settled_without_timestamp'
            WHEN s.status <> 'settled' AND s.settled_at IS NOT NULL THEN 'timestamp_without_settled'
            ELSE 'unknown'
        END AS break_type,
        (s.gross_amount_paise - s.commission_paise)::BIGINT AS expected,
        s.net_amount_paise::BIGINT AS recorded,
        format('gross %s, commission %s, net %s, status %s, type %s',
               s.gross_amount_paise, s.commission_paise, s.net_amount_paise, s.status, s.entry_type) AS detail
    FROM public.settlement_ledger s
    WHERE s.net_amount_paise <> s.gross_amount_paise - s.commission_paise
       OR (s.gross_amount_paise > 0 AND s.commission_paise > s.gross_amount_paise)
       OR (s.entry_type = 'order_credit' AND s.net_amount_paise < 0)
       OR (s.entry_type = 'refund_debit' AND s.net_amount_paise > 0)
       OR s.commission_paise < 0
       OR (s.status = 'settled' AND s.settled_at IS NULL)
       OR (s.status <> 'settled' AND s.settled_at IS NOT NULL)
    ORDER BY s.merchant_id, s.created_at;
$$;

REVOKE ALL ON FUNCTION public.settlement_ledger_breaks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settlement_ledger_breaks() TO service_role;

COMMENT ON FUNCTION public.settlement_ledger_breaks() IS
    'Ledger invariant check. Credits and refund debits have opposite intended signs; only the arithmetic rule is sign-free.';

COMMIT;
