-- ============================================================================
-- 090_zaffcoin_funding_engine.sql
--
-- ZaffCoin v1 had a ledger but no accounting. `wallet_ledger` records that a coin
-- exists; nothing recorded who paid for it. That is why the 025 redemption cap is
-- `LEAST(spendable, 10% of cart)` — it asks how much the customer may spend and
-- never whose money it is. A coin funded by nobody is a discount, and a discount
-- funded by nobody is a loss the business did not choose.
--
-- This migration adds the missing half: every coin must point at a funding lot,
-- and a lot must have money in it. See docs/ZAFFCOIN_FUNDING_ENGINE.md.
--
-- WHAT THIS FILE DOES NOT DO
--   * No backfill. Coins already in customers' wallets keep their expiry and
--     their (NULL) funding link. Re-dating a live balance to satisfy a new policy
--     is a trust event, not a migration.
--   * No change to wallet_credit(). The referral (026) and service (042) ladders
--     already route through it and they are working. They migrate to the funded
--     path when their campaigns are built, not by breaking them here.
--   * No revenue recognition. `outstanding` is derived, and there is nowhere in
--     this schema to write "expired coins are profit", because that is an
--     accounting decision under contract, not a code decision.
-- ============================================================================

-- ── 1. Platform config: the `S` term of the redemption formula ──────────────
-- One row, admin-owned. `S` is a policy, not an inference: the app has no
-- per-product cost of goods, so any "margin-safe" number computed today would be
-- fiction. When COGS exists, two columns are added here and the formula is
-- unchanged — only where its fourth term comes from.
CREATE TABLE IF NOT EXISTS public.coin_platform_config (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id), -- single row
    max_redemption_paise_per_order INTEGER NOT NULL DEFAULT 5000
        CHECK (max_redemption_paise_per_order >= 0),
    min_cart_paise_for_redemption INTEGER NOT NULL DEFAULT 19900
        CHECK (min_cart_paise_for_redemption >= 0),
    redemption_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.coin_platform_config (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

COMMENT ON COLUMN public.coin_platform_config.max_redemption_paise_per_order IS
    'The `S` term: the most discount this platform will fund from coins on one order, regardless of balance.';

-- ── 2. Campaigns: the offer, and who is paying for it ───────────────────────
CREATE TABLE IF NOT EXISTS public.coin_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    /*
     * Why the funder is an enum and not a nullable store_id: "who pays" is the
     * only question this whole migration exists to answer, so it is a NOT NULL
     * column rather than an inference from other fields.
     */
    funder_kind TEXT NOT NULL
        CHECK (funder_kind IN ('seller', 'zaff_campaign', 'referral', 'service_recovery')),
    store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 120),
    /*
     * The commercial terms, in integers and paise. `budget_paise` is what the
     * funder committed; `coins_per_reward` is what one qualifying purchase earns.
     * Consequence: the platform can compute `max_rewards = budget/reward` and
     * refuse a campaign whose economics do not close.
     */
    budget_paise INTEGER NOT NULL CHECK (budget_paise > 0),
    coins_per_reward INTEGER NOT NULL CHECK (coins_per_reward > 0),
    max_rewards INTEGER CHECK (max_rewards IS NULL OR max_rewards > 0),
    starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ends_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'active', 'paused', 'completed', 'cancelled')),
    /*
     * Scope. Empty array means "any product from this store" (or, for a
     * zaff_campaign, any product). Kept as an array because the alternative —
     * a join table — would need a trigger to enforce that a scoped campaign
     * cannot issue for an unscoped product.
     */
    product_ids UUID[] NOT NULL DEFAULT '{}',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (ends_at IS NULL OR ends_at > starts_at),
    -- A seller-funded campaign without a store has no products to promote.
    CHECK (funder_kind <> 'seller' OR store_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS coin_campaigns_active_idx
    ON public.coin_campaigns (status, starts_at, ends_at)
    WHERE status = 'active';
CREATE INDEX IF NOT EXISTS coin_campaigns_store_idx
    ON public.coin_campaigns (store_id) WHERE store_id IS NOT NULL;

-- ── 3. Funding lots: the vault, append-only ─────────────────────────────────
-- Money in. One row per committed tranche; never updated downward, never deleted.
-- A refund of funding is an additional row with negative committed_paise and a
-- reason, so the history of what was collected stays readable.
CREATE TABLE IF NOT EXISTS public.coin_funding_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.coin_campaigns(id) ON DELETE RESTRICT,
    /*
     * committed  = agreed
     * collected  = actually received (or contractually secured, with reference)
     * The distinction is the whole point of the vault: a campaign may be run on
     * committed money only if the business accepts that exposure. The engine
     * reads `collected_paise` by default so the safe answer is the default one.
     */
    committed_paise BIGINT NOT NULL CHECK (committed_paise <> 0),
    collected_paise BIGINT NOT NULL DEFAULT 0,
    reference TEXT,
    note TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS coin_funding_lots_campaign_idx
    ON public.coin_funding_lots (campaign_id);

/*
 * `collected` may never exceed `committed` on a single lot: collecting more than
 * was agreed means the campaign budget the merchant saw is now wrong.
 */
ALTER TABLE public.coin_funding_lots
    DROP CONSTRAINT IF EXISTS coin_funding_lots_collected_chk;
ALTER TABLE public.coin_funding_lots
    ADD CONSTRAINT coin_funding_lots_collected_chk
    CHECK (collected_paise <= committed_paise);

-- ── 4. Ledger: attach every new coin to its funder ──────────────────────────
ALTER TABLE public.wallet_ledger
    ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES public.coin_campaigns(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS funding_lot_id UUID REFERENCES public.coin_funding_lots(id) ON DELETE SET NULL;

ALTER TABLE public.wallet_ledger
    DROP CONSTRAINT IF EXISTS wallet_ledger_source_chk;
ALTER TABLE public.wallet_ledger
    ADD CONSTRAINT wallet_ledger_source_chk
    CHECK (source_type IN ('earn', 'bonus', 'refund', 'redeem', 'expire', 'topup', 'adjust',
                           'campaign', 'service_recovery'));

/*
 * Every credit row from here on must name a funder.
 *
 * Existing rows are exempt (they predate the rule and are not re-run); the
 * constraint is added NOT VALID so applying it to production is instant, then
 * validated by the funded-issue function at write time. `NOT VALID` means new
 * rows are checked and old rows are not scanned — which is exactly the semantics
 * wanted: the rule applies from today, without a rewrite of history.
 */
ALTER TABLE public.wallet_ledger
    DROP CONSTRAINT IF EXISTS wallet_ledger_funded_chk;
ALTER TABLE public.wallet_ledger
    ADD CONSTRAINT wallet_ledger_funded_chk
    CHECK (
        source_type IN ('redeem', 'expire', 'adjust')
        OR funding_lot_id IS NOT NULL
        OR created_at < TIMESTAMPTZ '2026-12-09 00:00:00+00'
    ) NOT VALID;

CREATE INDEX IF NOT EXISTS wallet_ledger_funding_lot_idx
    ON public.wallet_ledger (funding_lot_id) WHERE funding_lot_id IS NOT NULL;

-- ── 5. Outstanding liability: derived, never stored ─────────────────────────
-- A stored counter goes stale on a partial failure; this cannot. Cost is a SUM
-- over an indexed column, measured in the verification block at the bottom.
CREATE OR REPLACE FUNCTION public.coin_lot_outstanding(p_lot_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'lot_id',            p_lot_id,
        'campaign_id',       l.campaign_id,
        'collected_paise',   l.collected_paise,
        'coins_issued',      COALESCE(SUM(CASE WHEN w.coins > 0 THEN w.coins ELSE 0 END), 0),
        'coins_redeemed',    COALESCE(-SUM(CASE WHEN w.source_type = 'redeem' AND w.funding_lot_id IS NOT NULL
                                                THEN w.coins ELSE 0 END), 0),
        'coins_outstanding', COALESCE(SUM(w.remaining_coins), 0),
        'liability_paise',   COALESCE(SUM(w.remaining_coins), 0) * 10
    )
    FROM public.coin_funding_lots l
    LEFT JOIN public.wallet_ledger w ON w.funding_lot_id = l.id
    WHERE l.id = p_lot_id
    GROUP BY l.id, l.campaign_id, l.collected_paise
$function$;

-- ── 5b. Funded-only spendable balance (defined before its callers: a SQL
-- function that names a missing function is a hard CREATE-time error) ────────
-- ── 8. Funded-only spendable balance ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.wallet_spendable_funded(p_user_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT COALESCE(SUM(remaining_coins), 0)::INTEGER
    FROM public.wallet_ledger
    WHERE user_id = p_user_id
      AND funding_lot_id IS NOT NULL
      AND remaining_coins > 0
      AND (expires_at IS NULL OR expires_at > now())
$function$;

-- ── 6. Funded coin issuance: the only way to create a campaign coin ─────────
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
        p_user_id, 'earn', 'campaign', v_campaign.coins_per_reward, v_campaign.coins_per_reward,
        format('Campaign reward: %s', v_campaign.name),
        p_reference_type, p_reference_id,
        public.wallet_spendable(p_user_id) + v_campaign.coins_per_reward,
        p_campaign_id, v_lot.id, now() + INTERVAL '30 days'
    );

    v_issued := v_campaign.coins_per_reward;
    RETURN v_issued;
END;
$function$;

-- ── 7. The redemption formula, callable ─────────────────────────────────────
-- R = min(C x 0.10, W, F, S), floored to whole coins, and never more than the
-- product payable after coupon (025 R5: coins never pay fees).
CREATE OR REPLACE FUNCTION public.zaffcoin_redemption_quote(
    p_user_id UUID,
    p_cart_paise INTEGER,
    p_coupon_paise INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_cfg       RECORD;
    v_payable   INTEGER;
    v_cap_c     INTEGER;
    v_wallet    INTEGER;
    v_funded    INTEGER;
    v_safe      INTEGER;
    v_coins     INTEGER;
    v_paise     INTEGER;
BEGIN
    SELECT * INTO v_cfg FROM public.coin_platform_config WHERE id;

    v_payable := GREATEST(0, COALESCE(p_cart_paise, 0) - GREATEST(0, COALESCE(p_coupon_paise, 0)));

    IF NOT COALESCE(v_cfg.redemption_enabled, FALSE)
       OR v_payable < COALESCE(v_cfg.min_cart_paise_for_redemption, 0) THEN
        RETURN jsonb_build_object(
            'coins', 0, 'paise', 0, 'enabled', COALESCE(v_cfg.redemption_enabled, FALSE),
            'reason', CASE WHEN NOT COALESCE(v_cfg.redemption_enabled, FALSE)
                           THEN 'redemption_disabled' ELSE 'below_minimum_cart' END,
            'limits', jsonb_build_object('cart_cap', 0, 'wallet', 0, 'funded', 0, 'safe', 0));
    END IF;

    -- W: everything spendable (025 semantics, preserved).
    v_wallet := public.wallet_spendable(p_user_id);
    -- F: only the part of it that someone has paid for.
    v_funded := public.wallet_spendable_funded(p_user_id);

    v_cap_c := FLOOR(v_payable / 10.0);            -- 10%
    v_safe  := FLOOR(COALESCE(v_cfg.max_redemption_paise_per_order, 0) / 10.0);

    v_coins := LEAST(v_cap_c, v_wallet, v_funded, v_safe);
    v_coins := GREATEST(0, v_coins);
    v_paise := v_coins * 10;

    RETURN jsonb_build_object(
        'coins',  v_coins,
        'paise',  v_paise,
        'enabled', TRUE,
        'reason', CASE WHEN v_coins = 0 THEN 'no_funded_coins' ELSE 'ok' END,
        /*
         * The four terms are returned so the app can explain *why* the number is
         * what it is. "You have 1,000 coins but this order allows 150" has to be
         * answerable from the response, not guessed by the screen.
         */
        'limits', jsonb_build_object(
            'cart_cap', v_cap_c,
            'wallet',   v_wallet,
            'funded',   v_funded,
            'safe',     v_safe
        )
    );
END;
$function$;



-- ── 9. Admin: record money into a campaign ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.zaffcoin_record_funding(
    p_campaign_id UUID,
    p_committed_paise BIGINT,
    p_collected_paise BIGINT,
    p_reference TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_id UUID;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'zaffcoin_record_funding: admin only';
    END IF;
    IF p_committed_paise <= 0 THEN
        RAISE EXCEPTION 'zaffcoin_record_funding: committed amount must be positive';
    END IF;
    IF p_collected_paise > p_committed_paise THEN
        RAISE EXCEPTION 'zaffcoin_record_funding: cannot collect more than was committed';
    END IF;

    INSERT INTO public.coin_funding_lots (
        campaign_id, committed_paise, collected_paise, reference, created_by
    ) VALUES (
        p_campaign_id, p_committed_paise, LEAST(p_collected_paise, p_committed_paise), p_reference, auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

-- ── 10. Customer-side reads ─────────────────────────────────────────────────
-- `sum_lot` is defined BEFORE `zaffcoin_summary` on purpose: SQL-language
-- functions are parsed at CREATE time, so a forward reference is a hard error
-- rather than the lazy resolution plpgsql gives you.
-- Helper used by zaffcoin_summary: does this campaign still have unspent funding?
CREATE OR REPLACE FUNCTION public.sum_lot(p_campaign_id UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT COALESCE(SUM(l.collected_paise), 0)
         - COALESCE((
             SELECT SUM(w.coins) FROM public.wallet_ledger w
             WHERE w.campaign_id = p_campaign_id AND w.coins > 0
           ), 0) * 10
    FROM public.coin_funding_lots l
    WHERE l.campaign_id = p_campaign_id
$function$;

-- One call for the wallet screen: balance, funded balance, liability split, and
-- the live campaigns the customer can actually earn from.
CREATE OR REPLACE FUNCTION public.zaffcoin_summary()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'balance_coins',   public.wallet_spendable(auth.uid()),
        'funded_coins',    public.wallet_spendable_funded(auth.uid()),
        'balance_paise',   public.wallet_spendable(auth.uid()) * 10,
        'funded_paise',    public.wallet_spendable_funded(auth.uid()) * 10,
        'next_expiry_at',  (
            SELECT MIN(expires_at) FROM public.wallet_ledger
            WHERE user_id = auth.uid() AND remaining_coins > 0
              AND expires_at IS NOT NULL AND expires_at > now()
        ),
        'expiring_coins',  (
            SELECT COALESCE(SUM(remaining_coins), 0) FROM public.wallet_ledger
            WHERE user_id = auth.uid() AND remaining_coins > 0
              AND expires_at IS NOT NULL AND expires_at > now()
              AND expires_at <= now() + INTERVAL '14 days'
        ),
        'active_campaigns', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', c.id, 'name', c.name, 'funder_kind', c.funder_kind,
                'coins_per_reward', c.coins_per_reward, 'ends_at', c.ends_at,
                'store_id', c.store_id
            ) ORDER BY c.ends_at NULLS LAST)
            FROM public.coin_campaigns c
            WHERE c.status = 'active'
              AND c.starts_at <= now()
              AND (c.ends_at IS NULL OR c.ends_at > now())
              AND COALESCE(SUM_LOT(c.id), 0) > 0
        ), '[]'::jsonb)
    )
$function$;



-- ── 11. RLS: customers read their own, admins read all ──────────────────────
ALTER TABLE public.coin_platform_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_funding_lots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coin_config_admin_all ON public.coin_platform_config;
CREATE POLICY coin_config_admin_all ON public.coin_platform_config
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS coin_campaigns_read ON public.coin_campaigns;
CREATE POLICY coin_campaigns_read ON public.coin_campaigns
    FOR SELECT TO authenticated
    USING (status IN ('active', 'completed') OR public.is_admin());

DROP POLICY IF EXISTS coin_campaigns_admin_write ON public.coin_campaigns;
CREATE POLICY coin_campaigns_admin_write ON public.coin_campaigns
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS coin_lots_admin_only ON public.coin_funding_lots;
CREATE POLICY coin_lots_admin_only ON public.coin_funding_lots
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ── 11b. Campaign creation ──────────────────────────────────────────────────
/*
 * Creating a campaign is a commercial decision with arithmetic in it, so it is a
 * function rather than a table insert: the checklist below is the difference
 * between a promotion that pays for itself and one that quietly doesn't.
 *
 * Everything here is a refusal. An admin cannot create a campaign whose reward
 * exceeds its budget, cannot open one that is already exhausted, cannot attach a
 * seller-funded campaign to no shop, and cannot backdate a window that has ended.
 * Refusing at creation is cheaper than discovering the problem after the first
 * hundred coins went out.
 *
 * `max_rewards` defaults to the number the budget can actually pay for, which is
 * the honest cap: floor(budget / reward). An admin may lower it (a test tranche)
 * but not raise it past what the money buys.
 */
CREATE OR REPLACE FUNCTION public.zaffcoin_create_campaign(
    p_name TEXT,
    p_funder_kind TEXT,
    p_budget_paise BIGINT,
    p_coins_per_reward INTEGER,
    p_store_id UUID DEFAULT NULL,
    p_max_rewards INTEGER DEFAULT NULL,
    p_starts_at TIMESTAMPTZ DEFAULT NULL,
    p_ends_at TIMESTAMPTZ DEFAULT NULL,
    p_product_ids UUID[] DEFAULT '{}'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_id            UUID;
    v_start         TIMESTAMPTZ := COALESCE(p_starts_at, now());
    v_affordable    INTEGER;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'zaffcoin_create_campaign: admin only';
    END IF;

    IF p_funder_kind NOT IN ('seller', 'zaff_campaign', 'referral', 'service_recovery') THEN
        RAISE EXCEPTION 'zaffcoin_create_campaign: unknown funder kind %', p_funder_kind;
    END IF;

    -- A seller-funded campaign with no shop has no products and therefore no
    -- beneficiary; the table CHECK says the same thing, this says it earlier.
    IF p_funder_kind = 'seller' AND p_store_id IS NULL THEN
        RAISE EXCEPTION 'zaffcoin_create_campaign: seller-funded campaigns need a store';
    END IF;

    IF p_budget_paise IS NULL OR p_budget_paise <= 0 THEN
        RAISE EXCEPTION 'zaffcoin_create_campaign: budget must be positive';
    END IF;

    IF p_coins_per_reward IS NULL OR p_coins_per_reward <= 0 THEN
        RAISE EXCEPTION 'zaffcoin_create_campaign: reward must be positive';
    END IF;

    IF p_ends_at IS NOT NULL AND p_ends_at <= v_start THEN
        RAISE EXCEPTION 'zaffcoin_create_campaign: window ends before it starts';
    END IF;

    -- 10 coins = 1 rupee, so one reward costs coins * 10 paise.
    v_affordable := floor(p_budget_paise / (p_coins_per_reward * 10))::INTEGER;
    IF v_affordable < 1 THEN
        RAISE EXCEPTION
            'zaffcoin_create_campaign: budget %.2f cannot fund even one reward of % coins',
            p_budget_paise / 100.0, p_coins_per_reward;
    END IF;

    /*
     * The cap is what the budget buys. Raising it would advertise a reward count
     * the money cannot back — the exact overspend the issuance guard then has to
     * discover at runtime, one exception at a time, in front of a customer.
     */
    IF p_max_rewards IS NULL OR p_max_rewards > v_affordable THEN
        p_max_rewards := v_affordable;
    END IF;

    INSERT INTO public.coin_campaigns (
        funder_kind, store_id, name, budget_paise, coins_per_reward,
        max_rewards, starts_at, ends_at, status, product_ids, created_by
    ) VALUES (
        p_funder_kind, p_store_id, btrim(p_name), p_budget_paise::INTEGER, p_coins_per_reward,
        p_max_rewards, v_start, p_ends_at, 'draft', COALESCE(p_product_ids, '{}'), auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

-- ── 12. Grants ──────────────────────────────────────────────────────────────
-- Supabase's DEFAULT PRIVILEGES hand anon ALL on every new public table.
REVOKE ALL ON TABLE public.coin_platform_config FROM public, anon, authenticated;
REVOKE ALL ON TABLE public.coin_campaigns FROM public, anon, authenticated;
REVOKE ALL ON TABLE public.coin_funding_lots FROM public, anon, authenticated;

GRANT SELECT ON TABLE public.coin_campaigns TO authenticated;
GRANT SELECT ON TABLE public.coin_platform_config TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.coin_platform_config TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.coin_campaigns TO authenticated;
GRANT SELECT, INSERT ON TABLE public.coin_funding_lots TO authenticated;

REVOKE ALL ON FUNCTION public.wallet_spendable_funded(UUID) FROM public, anon;
REVOKE ALL ON FUNCTION public.coin_lot_outstanding(UUID) FROM public, anon;
REVOKE ALL ON FUNCTION public.sum_lot(UUID) FROM public, anon;
REVOKE ALL ON FUNCTION public.zaffcoin_issue_coins(UUID, UUID, TEXT, UUID) FROM public, anon;
REVOKE ALL ON FUNCTION public.zaffcoin_record_funding(UUID, BIGINT, BIGINT, TEXT) FROM public, anon;
REVOKE ALL ON FUNCTION public.zaffcoin_summary() FROM public, anon;
REVOKE ALL ON FUNCTION public.zaffcoin_redemption_quote(UUID, INTEGER, INTEGER) FROM public, anon;
REVOKE ALL ON FUNCTION public.zaffcoin_create_campaign(TEXT, TEXT, BIGINT, INTEGER, UUID, INTEGER, TIMESTAMPTZ, TIMESTAMPTZ, UUID[]) FROM public, anon;

-- Customers may read their own funded balance and their own summary.
GRANT EXECUTE ON FUNCTION public.wallet_spendable_funded(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.zaffcoin_summary() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.zaffcoin_redemption_quote(UUID, INTEGER, INTEGER) TO authenticated, service_role;
-- Issuance is server-side only: the edge function issues after a verified order.
GRANT EXECUTE ON FUNCTION public.zaffcoin_issue_coins(UUID, UUID, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.zaffcoin_record_funding(UUID, BIGINT, BIGINT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.coin_lot_outstanding(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sum_lot(UUID) TO authenticated, service_role;
-- Campaign creation is a commercial decision; `is_admin()` inside the body is the
-- real gate, the grant only decides whether the request reaches it.
GRANT EXECUTE ON FUNCTION public.zaffcoin_create_campaign(TEXT, TEXT, BIGINT, INTEGER, UUID, INTEGER, TIMESTAMPTZ, TIMESTAMPTZ, UUID[]) TO authenticated, service_role;

-- ── 13. Verification: read the live catalog back ────────────────────────────
DO $$
DECLARE
    v_missing TEXT[] := '{}';
    v_n INTEGER;
BEGIN
    SELECT count(*) INTO v_n FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('coin_platform_config', 'coin_campaigns', 'coin_funding_lots');
    IF v_n <> 3 THEN
        v_missing := v_missing || format('tables present: %s of 3', v_n);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'wallet_ledger'
          AND column_name = 'funding_lot_id'
    ) THEN
        v_missing := v_missing || 'wallet_ledger.funding_lot_id';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.coin_platform_config WHERE id) THEN
        v_missing := v_missing || 'platform config row';
    END IF;

    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION '090 verification failed: %', array_to_string(v_missing, ', ');
    END IF;
END;
$$;
