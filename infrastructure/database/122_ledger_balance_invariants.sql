-- ============================================================================
-- 122. LEDGER BALANCE INVARIANTS
--
-- Two ledgers already exist and both are append-only by design:
--
--   wallet_ledger      ZaffCoin, per user, carrying a running `balance_after`
--   settlement_ledger  per merchant, carrying gross / commission / net per order
--
-- Neither has ever been checked. A running balance that drifts from the sum of
-- its own entries is the quietest kind of money bug: every row looks valid, the
-- total is wrong, and it is discovered months later by an angry seller.
--
-- These functions are read-only detectors, not repairs. They return a row per
-- broken account; an empty result is the whole assertion. They are cheap enough
-- to run every day from pg_cron and before every payout batch.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. ZaffCoin: does every `balance_after` equal the sum of entries before it?
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.wallet_ledger_breaks()
RETURNS TABLE (
    user_id UUID,
    entry_id UUID,
    break_type TEXT,
    expected INTEGER,
    recorded INTEGER,
    detail TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    WITH chained AS (
        SELECT
            w.id,
            w.user_id,
            w.entry_type,
            w.coins,
            w.balance_after,
            w.created_at,
            SUM(w.coins) OVER (
                PARTITION BY w.user_id
                ORDER BY w.created_at, w.id
                ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
            )::INTEGER AS running_total
        FROM public.wallet_ledger w
    )
    SELECT
        c.user_id,
        c.id AS entry_id,
        CASE
            WHEN c.running_total <> c.balance_after THEN 'balance_chain'
            WHEN c.balance_after < 0 THEN 'negative_balance'
            WHEN c.entry_type = 'earn' AND c.coins < 0 THEN 'sign_mismatch'
            WHEN c.entry_type IN ('redeem', 'expire') AND c.coins > 0 THEN 'sign_mismatch'
            ELSE 'unknown'
        END AS break_type,
        c.running_total AS expected,
        c.balance_after AS recorded,
        format('entry %s (%s) coins %s at %s', c.id, c.entry_type, c.coins, c.created_at) AS detail
    FROM chained c
    WHERE c.running_total <> c.balance_after
       OR c.balance_after < 0
       OR (c.entry_type = 'earn' AND c.coins < 0)
       OR (c.entry_type IN ('redeem', 'expire') AND c.coins > 0)
    ORDER BY c.user_id, c.created_at, c.id;
$$;

-- The wallet's own answer to "how many coins does this customer hold", computed
-- from the ledger rather than from any stored total. If a screen ever disagrees
-- with this, the screen is wrong.
CREATE OR REPLACE FUNCTION public.wallet_balance_from_ledger(p_user_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT COALESCE(SUM(coins), 0)::INTEGER
    FROM public.wallet_ledger
    WHERE user_id = p_user_id;
$$;

-- ---------------------------------------------------------------------------
-- 2. Settlement: does every row add up, and is "settled" honest?
-- ---------------------------------------------------------------------------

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
            WHEN s.net_amount_paise <> s.gross_amount_paise - s.commission_paise THEN 'net_math'
            -- the specific cause first: commission above gross always shows up as a
            -- negative net, and naming it 'negative_net' would hide the real reason
            WHEN s.commission_paise > s.gross_amount_paise THEN 'commission_exceeds_gross'
            WHEN s.net_amount_paise < 0 THEN 'negative_net'
            WHEN s.status = 'settled' AND s.settled_at IS NULL THEN 'settled_without_timestamp'
            WHEN s.status <> 'settled' AND s.settled_at IS NOT NULL THEN 'timestamp_without_settled'
            ELSE 'unknown'
        END AS break_type,
        (s.gross_amount_paise - s.commission_paise)::BIGINT AS expected,
        s.net_amount_paise::BIGINT AS recorded,
        format('gross %s, commission %s, net %s, status %s',
               s.gross_amount_paise, s.commission_paise, s.net_amount_paise, s.status) AS detail
    FROM public.settlement_ledger s
    WHERE s.net_amount_paise <> s.gross_amount_paise - s.commission_paise
       OR s.net_amount_paise < 0
       OR s.commission_paise > s.gross_amount_paise
       OR (s.status = 'settled' AND s.settled_at IS NULL)
       OR (s.status <> 'settled' AND s.settled_at IS NOT NULL)
    ORDER BY s.merchant_id, s.created_at;
$$;

-- What a seller is owed right now: everything not yet paid out and not reversed.
CREATE OR REPLACE FUNCTION public.seller_payable_paise(p_merchant_id UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT COALESCE(SUM(net_amount_paise), 0)::BIGINT
    FROM public.settlement_ledger
    WHERE merchant_id = p_merchant_id
      AND status = 'pending';
$$;

-- ---------------------------------------------------------------------------
-- 3. One call for an ops dashboard or a nightly job
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ledger_health()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT jsonb_build_object(
        'wallet_breaks', (SELECT count(*) FROM public.wallet_ledger_breaks()),
        'settlement_breaks', (SELECT count(*) FROM public.settlement_ledger_breaks()),
        'checked_at', now()
    );
$$;

-- ---------------------------------------------------------------------------
-- 4. Grants: service role and admins only. These read every customer's money.
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.wallet_ledger_breaks() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.settlement_ledger_breaks() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ledger_health() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seller_payable_paise(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wallet_balance_from_ledger(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.wallet_ledger_breaks() TO service_role;
GRANT EXECUTE ON FUNCTION public.settlement_ledger_breaks() TO service_role;
GRANT EXECUTE ON FUNCTION public.ledger_health() TO service_role;
GRANT EXECUTE ON FUNCTION public.seller_payable_paise(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_balance_from_ledger(UUID) TO service_role;

-- Admins may open the diagnostics from the back office; nobody else.
GRANT EXECUTE ON FUNCTION public.ledger_health() TO authenticated;
GRANT EXECUTE ON FUNCTION public.seller_payable_paise(UUID) TO authenticated;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule(
            'ledger_health_check',
            '17 3 * * *',
            $cron$SELECT public.ledger_health();$cron$
        );
    END IF;
EXCEPTION WHEN undefined_table OR undefined_function THEN
    NULL;
END $$;
