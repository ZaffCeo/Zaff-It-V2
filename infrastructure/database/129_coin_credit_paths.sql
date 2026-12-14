-- ============================================================================
-- 129. THE COIN ENGINE COULD NOT ISSUE A COIN
-- ============================================================================
--
-- ── WHAT WAS BROKEN ─────────────────────────────────────────────────────────
-- Two migrations disagree about what a credit row may look like, and both are
-- applied:
--
--   025  wallet_ledger_credit_chk: a positive row must have source_type in
--        ('earn','bonus','refund','topup').
--   090  zaffcoin_issue_coins()  : writes source_type = 'campaign'.
--
-- 090 taught `wallet_ledger_source_chk` a new word ('campaign') and forgot
-- `wallet_ledger_credit_chk`, so every call to `zaffcoin_issue_coins()` — the funded
-- path, the one the whole vault exists for — died on a constraint violation. And the
-- word was wrong anyway: `wallet_spendable()`, `redeem_coins()`, the expiry sweep and
-- the summary RPC all filter on the four original sources, so a 'campaign' coin would
-- have been invisible to the balance even if the insert had succeeded.
--
-- Both halves are one mistake: `source_type` is what the balance engine filters on,
-- and provenance is `campaign_id` + `funding_lot_id`. 129 fixes the writer, not the
-- reader graph — a narrower change than teaching five functions a fifth word.
--
-- ── AND A SECOND BOMB, SCHEDULED ────────────────────────────────────────────
-- 090 also added `wallet_ledger_funded_chk`: a credit must name a `funding_lot_id`,
-- unless it predates 2026-12-09. The legacy ladder (`wallet_credit()` → referral
-- 026, ratings, refunds) never names a lot, because 090 said those paths "migrate
-- to the funded path when their campaigns are built, not by breaking them here".
-- No campaign was ever built. So from 2026-12-09 every `award_coins()` call is
-- refused — referrals, review bonuses and refund credits all stop with a raw
-- constraint error nobody can act on.
--
-- ── THE FIX, AND WHY IT IS NOT A POLICY CHANGE ──────────────────────────────
-- The vault's rule is right: a coin the platform cannot point at money for is a
-- discount nobody chose. So the ladder keeps the rule and gains a funder:
--
--   platform_house_campaign()  the newest active `zaff_campaign` that has collected
--                              money behind it — the platform's own promissory pot
--   wallet_credit()            attaches that campaign and its earliest lot, and
--                              refuses with an actionable error when there is none
--
-- What is still a founder decision: the SIZE of that pot. Nothing here invents a
-- budget; until a house campaign exists, the ladder fails loudly and by name
-- instead of failing silently in a constraint.
--
-- See docs/ZAFFCOIN_FUNDING_ENGINE.md, section "The house campaign".
-- ============================================================================

-- ── 1. The engine writes a source the wallet can count ──────────────────────
/*
 * `zaffcoin_issue_coins()` wrote `source_type = 'campaign'`, which is in neither
 * `wallet_ledger_credit_chk` (so the insert failed) nor `wallet_spendable()`'s
 * filter (so even a successful insert would have been invisible to the balance the
 * customer sees). Provenance belongs in `campaign_id` + `funding_lot_id`, which the
 * row already sets; `source_type` is what the BALANCE ENGINE filters on.
 *
 * A test asserts the two lists agree, so a future source type cannot be added to the
 * constraint without teaching the balance functions about it.
 */

-- ── 2. The platform's own pot ───────────────────────────────────────────────
/*
 * The newest active platform campaign with money actually collected. "Collected",
 * not "committed": the vault runs on money received, and a house campaign is no
 * exception.
 */
CREATE OR REPLACE FUNCTION public.platform_house_campaign()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT c.id
    FROM public.coin_campaigns c
    WHERE c.funder_kind = 'zaff_campaign'
      AND c.status = 'active'
      AND c.starts_at <= now()
      AND (c.ends_at IS NULL OR c.ends_at > now())
      AND EXISTS (
          SELECT 1 FROM public.coin_funding_lots l
          WHERE l.campaign_id = c.id AND l.collected_paise > 0
      )
    ORDER BY c.created_at DESC
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.platform_house_campaign() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_house_campaign() TO service_role;

-- ── 3. The ladder, now funded ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.wallet_credit(
    p_user_id UUID,
    p_coins INTEGER,
    p_source_type TEXT,
    p_reason TEXT,
    p_expiry_days INTEGER DEFAULT NULL,
    p_reference_type TEXT DEFAULT NULL,
    p_reference_id UUID DEFAULT NULL,
    p_clamp_to_cap BOOLEAN DEFAULT false
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_balance INTEGER;
    v_credit INTEGER;
    v_campaign UUID;
    v_lot UUID;
    v_collected BIGINT;
    v_issued BIGINT;
    v_cost BIGINT;
BEGIN
    IF p_coins <= 0 THEN
        RAISE EXCEPTION 'wallet_credit: coins must be positive';
    END IF;
    IF p_source_type NOT IN ('earn', 'bonus', 'refund', 'topup') THEN
        RAISE EXCEPTION 'wallet_credit: invalid source_type %', p_source_type;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::TEXT, 77));

    v_balance := public.wallet_spendable(p_user_id);
    v_credit := p_coins;

    -- R2: max balance ₹10,000 = 100,000 coins
    IF v_balance + v_credit > 100000 THEN
        IF p_clamp_to_cap THEN
            v_credit := GREATEST(0, 100000 - v_balance);
        ELSE
            RAISE EXCEPTION 'Wallet limit exceeded: max balance is 100000 coins';
        END IF;
    END IF;
    IF v_credit <= 0 THEN
        RETURN 0;
    END IF;

    /*
     * Where the money comes from. Until 129 this function wrote no funding link at
     * all, which the vault refuses from 2026-12-09 — so the ladder would have gone
     * dark with a constraint error. Now it names the platform's pot, and the budget
     * check below is the same one `zaffcoin_issue_coins()` applies: a reward the
     * funder has not paid for is not issued.
     */
    v_campaign := public.platform_house_campaign();
    IF v_campaign IS NULL THEN
        RAISE EXCEPTION 'wallet_credit: no funded platform campaign can pay for this credit'
            USING HINT = 'Create a zaff_campaign with a collected coin_funding_lot (docs/ZAFFCOIN_FUNDING_ENGINE.md).';
    END IF;

    v_cost := v_credit::BIGINT * 10; -- 10 paise per coin

    SELECT COALESCE(SUM(collected_paise), 0) INTO v_collected
    FROM public.coin_funding_lots WHERE campaign_id = v_campaign;

    SELECT COALESCE(SUM(coins), 0) INTO v_issued
    FROM public.wallet_ledger WHERE campaign_id = v_campaign AND coins > 0;

    IF v_cost > (v_collected - v_issued) THEN
        RAISE EXCEPTION 'wallet_credit: platform coin budget exhausted (need % paise, % left)',
            v_cost, (v_collected - v_issued)
            USING HINT = 'Fund the house campaign before granting more coins.';
    END IF;

    /* Earliest tranche first, exactly like `zaffcoin_issue_coins()`. */
    SELECT id INTO v_lot
    FROM public.coin_funding_lots
    WHERE campaign_id = v_campaign AND collected_paise > 0
    ORDER BY created_at ASC
    LIMIT 1;

    INSERT INTO public.wallet_ledger (
        user_id, entry_type, source_type, coins, remaining_coins, reason,
        reference_type, reference_id, balance_after, expires_at,
        campaign_id, funding_lot_id
    ) VALUES (
        p_user_id, p_source_type, p_source_type, v_credit, v_credit, p_reason,
        p_reference_type, p_reference_id, v_balance + v_credit,
        CASE WHEN p_expiry_days IS NOT NULL
             THEN now() + make_interval(days => p_expiry_days)
             ELSE NULL END,
        v_campaign, v_lot
    );

    RETURN v_credit;
END;
$function$;

REVOKE ALL ON FUNCTION public.wallet_credit(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT, UUID, BOOLEAN)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_credit(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT, UUID, BOOLEAN)
    TO service_role;

-- ── 4. The funded path, rewritten ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.zaffcoin_issue_coins(
    p_user_id UUID,
    p_campaign_id UUID,
    p_reference_type TEXT DEFAULT 'order',
    p_reference_id UUID DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_campaign  RECORD;
    v_lot       RECORD;
    v_collected BIGINT;
    v_already   BIGINT;
    v_needed    BIGINT;
    v_issued    INTEGER := 0;
    v_balance   INTEGER;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: user is required';
    END IF;

    /*
     * Serialise per campaign, not per user: the resource that can be overspent
     * is the campaign budget, and two different users hitting the last rupee at
     * the same moment is the race that matters.
     */
    PERFORM pg_advisory_xact_lock(hashtextextended(p_campaign_id::TEXT, 90));

    SELECT * INTO v_campaign FROM public.coin_campaigns WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: campaign % not found', p_campaign_id;
    END IF;

    -- A paused or expired campaign issues nothing. Pausing is the admin's stop
    -- button and it has to be authoritative at the moment of issue, not at the
    -- moment the app looked at the campaign.
    IF v_campaign.status <> 'active' THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: campaign is %', v_campaign.status;
    END IF;
    IF v_campaign.starts_at > now() OR (v_campaign.ends_at IS NOT NULL AND v_campaign.ends_at <= now()) THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: campaign is outside its window';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.wallet_ledger
        WHERE user_id = p_user_id
          AND campaign_id = p_campaign_id
          AND coins > 0
          AND (p_reference_id IS NULL OR reference_id = p_reference_id)
    ) THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: this purchase has already been rewarded';
    END IF;

    v_needed := v_campaign.coins_per_reward * 10; -- paise this reward costs

    SELECT COALESCE(SUM(collected_paise), 0) INTO v_collected
    FROM public.coin_funding_lots WHERE campaign_id = p_campaign_id;

    SELECT COALESCE(SUM(w.coins), 0) INTO v_already
    FROM public.wallet_ledger w WHERE w.campaign_id = p_campaign_id AND w.coins > 0;

    /*
     * The rule the whole engine exists for: a reward that the funder has not
     * paid for is not issued. Note it is `collected`, not `committed` — running
     * on an IOU is allowed only by an admin explicitly recording that the money
     * was secured (collected_paise with a reference), never by default.
     */
    IF v_needed > (v_collected - v_already) THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: campaign budget exhausted (need % paise, % left)',
            v_needed, (v_collected - v_already);
    END IF;

    IF v_campaign.max_rewards IS NOT NULL THEN
        SELECT COUNT(*) INTO v_already
        FROM (SELECT DISTINCT user_id, id FROM public.wallet_ledger
              WHERE campaign_id = p_campaign_id AND coins > 0) t;
        IF v_already >= v_campaign.max_rewards THEN
            RAISE EXCEPTION 'zaffcoin_issue_coins: campaign reward cap reached';
        END IF;
    END IF;

    -- Attach to the lot that still has room; earliest first, so a multi-tranche
    -- campaign draws down in the order the money arrived.
    SELECT * INTO v_lot
    FROM public.coin_funding_lots
    WHERE campaign_id = p_campaign_id AND collected_paise > 0
    ORDER BY created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'zaffcoin_issue_coins: campaign has no funding lot';
    END IF;

    /*
     * 030 days, not 90. The funder's budget is reserved against a promotion
     * window; leaving the liability open for a quarter makes their next campaign
     * look worse than it was.
     */
    INSERT INTO public.wallet_ledger (
        user_id, entry_type, source_type, coins, remaining_coins, reason,
        reference_type, reference_id, balance_after,
        campaign_id, funding_lot_id, expires_at
    ) VALUES (
        /*
         * 'earn', not 'campaign'. `source_type` is what the BALANCE ENGINE filters on
         * (wallet_spendable, redeem_coins, the expiry sweep, the summary RPC), while
         * provenance is `campaign_id` + `funding_lot_id` — which this row also sets.
         * Writing a fifth source here made the coins invisible to every one of those
         * functions: the 090 engine could issue a coin that no wallet could count.
         * See migration 129.
         */
        p_user_id, 'earn', 'earn', v_campaign.coins_per_reward, v_campaign.coins_per_reward,
        format('Campaign reward: %s', v_campaign.name),
        p_reference_type, p_reference_id,
        public.wallet_spendable(p_user_id) + v_campaign.coins_per_reward,
        p_campaign_id, v_lot.id, now() + INTERVAL '30 days'
    );

    v_issued := v_campaign.coins_per_reward;
    RETURN v_issued;
END;
$function$;
REVOKE ALL ON FUNCTION public.zaffcoin_issue_coins(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zaffcoin_issue_coins(UUID, UUID, TEXT, UUID) TO service_role;
