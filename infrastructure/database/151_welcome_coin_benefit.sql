-- ════════════════════════════════════════════════════════════════════════════
-- 151: the welcome offer pays in ZAFF coins — 10% of the cart, first order,
--      once in a lifetime.
--
-- THE RULE, IN THE FOUNDER'S WORDS
--   "Welcome coupon ka benefit Z-coins mein milega, 10% of cart, aur ek person
--    first order pe ek hi baar life mein use kar sakta hai."
--
-- WHAT ALREADY EXISTED (reused, not rebuilt)
--   067 gave us the campaign (`promo_campaigns`), the code list
--   (`promo_campaign_codes`), the redemption ledger (`promo_redemptions`) with a
--   PARTIAL UNIQUE index on (campaign, customer), and `welcome_offer_eligible()`.
--   068 gave us `enforce_welcome_campaign()`, which refuses a welcome code that
--   is not on the customer's first order and refuses a second welcome redemption
--   for life. That is rule 3 of the brief, already enforced at the table.
--   025 gave us `wallet_credit()`, cap-aware (₹10,000 = 100,000 coins), with
--   90-day expiry and an append-only ledger.
--
-- WHAT WAS MISSING
--   The three seeded codes (WELCOME30 / WELCOME50 / WELCOMEFREE) are instant
--   discounts — money off the bill. The brief changed the offer: the benefit is
--   not a discount at all, it is 10% of the cart credited as ZAFF coins, so the
--   customer pays the real price and earns credit for the next order. A discount
--   code cannot express that, and `promo_campaign_codes` had nowhere to say
--   "this code pays coins at this rate".
--
-- WHAT THIS MIGRATION DOES
--   1. A code now declares its benefit: `benefit_kind` ('discount' | 'coins'),
--      `coin_bps` (1000 = 10%) and an optional `coin_cap_paise`, plus `is_active`.
--   2. The three discount codes are *deactivated*, not deleted: their redemption
--      history stays readable, and re-activating one is a flag, not a code change.
--   3. `WELCOME10` is seeded as the single welcome offer: coins, 10%, no cap
--      (the wallet cap of 100,000 coins already bounds it), active.
--   4. `promo_redemptions` remembers what was actually paid: `coins_awarded`,
--      `coins_awarded_at`.
--   5. `award_welcome_coins(order)` credits once, at delivery — not at checkout,
--      because a cancelled first order must not pay a welcome bonus. It is
--      idempotent (the claim is an UPDATE … WHERE coins_awarded = 0), it clamps
--      at the wallet cap instead of failing, and its trigger swallows errors so
--      delivering an order never fails because a coin award did.
--
-- WHY THE BENEFIT IS NOT ALSO A DISCOUNT
--   WELCOME10 is deliberately NOT in `coupons` and NOT in `promotions`. The live
--   pricing path reads those two tables, so this code prices at ₹0 off — which is
--   the point: the customer pays the real price and gets 10% back in coins. If it
--   ever appears in `coupons`, 147's guard would start enforcing it as a discount
--   and the customer would get both.
--
-- ROLLBACK
--   drop trigger if exists trg_welcome_coins_on_delivery on public.orders;
--   drop function if exists public.trg_welcome_coins_on_delivery();
--   drop function if exists public.award_welcome_coins(uuid);
--   drop function if exists public.welcome_coin_preview(integer);
--   drop function if exists public.welcome_coin_readiness();
--   drop function if exists public.welcome_coin_offer();
--   -- and re-apply enforce_welcome_campaign() from 068 verbatim
--   delete from public.promo_campaign_codes where code = 'WELCOME10';
--   update public.promo_campaign_codes set is_active = true
--    where code in ('WELCOME30','WELCOME50','WELCOMEFREE');
--   alter table public.promo_redemptions
--     drop column if exists coins_awarded, drop column if exists coins_awarded_at;
--   alter table public.promo_campaign_codes
--     drop column if exists benefit_kind, drop column if exists coin_bps,
--     drop column if exists coin_cap_paise, drop column if exists is_active;
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. A code can carry a coin benefit instead of a discount ──────────────
ALTER TABLE public.promo_campaign_codes
    ADD COLUMN IF NOT EXISTS benefit_kind   TEXT NOT NULL DEFAULT 'discount',
    ADD COLUMN IF NOT EXISTS coin_bps       INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coin_cap_paise INTEGER,
    ADD COLUMN IF NOT EXISTS is_active      BOOLEAN NOT NULL DEFAULT true;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_campaign_codes_kind_chk') THEN
        ALTER TABLE public.promo_campaign_codes
            ADD CONSTRAINT promo_campaign_codes_kind_chk
            CHECK (benefit_kind IN ('discount', 'coins'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_campaign_codes_bps_chk') THEN
        ALTER TABLE public.promo_campaign_codes
            ADD CONSTRAINT promo_campaign_codes_bps_chk
            CHECK (coin_bps BETWEEN 0 AND 10000);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_campaign_codes_cap_chk') THEN
        ALTER TABLE public.promo_campaign_codes
            ADD CONSTRAINT promo_campaign_codes_cap_chk
            CHECK (coin_cap_paise IS NULL OR coin_cap_paise > 0);
    END IF;
END $$;

COMMENT ON COLUMN public.promo_campaign_codes.benefit_kind IS
    'discount = money off the bill; coins = credit earned after delivery. WELCOME10 is coins.';
COMMENT ON COLUMN public.promo_campaign_codes.coin_bps IS
    'Share of the cart paid in ZAFF coins, in basis points. 1000 = 10%.';

-- ─── 2. One welcome offer: the discount codes step aside ───────────────────
UPDATE public.promo_campaign_codes
   SET is_active = false
 WHERE campaign_id = 'WELCOME_FIRST_ORDER'
   AND code IN ('WELCOME30', 'WELCOME50', 'WELCOMEFREE');

INSERT INTO public.promo_campaign_codes (campaign_id, code, benefit_kind, coin_bps, coin_cap_paise, is_active)
VALUES ('WELCOME_FIRST_ORDER', 'WELCOME10', 'coins', 1000, NULL, true)
ON CONFLICT (campaign_id, code) DO UPDATE SET
    benefit_kind   = excluded.benefit_kind,
    coin_bps       = excluded.coin_bps,
    coin_cap_paise = excluded.coin_cap_paise,
    is_active      = excluded.is_active;

-- ─── 3. The ledger remembers what was paid in coins ────────────────────────
ALTER TABLE public.promo_redemptions
    ADD COLUMN IF NOT EXISTS coins_awarded    INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coins_awarded_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_redemptions_coins_chk') THEN
        ALTER TABLE public.promo_redemptions
            ADD CONSTRAINT promo_redemptions_coins_chk CHECK (coins_awarded >= 0);
    END IF;
END $$;

COMMENT ON COLUMN public.promo_redemptions.coins_awarded IS
    'ZAFF coins actually credited for this redemption. 0 until the order is delivered.';

-- ─── 4. The offer, as data ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.welcome_coin_offer()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'campaign_id', c.campaign_id,
        'code', c.code,
        'coin_bps', c.coin_bps,
        'percent', c.coin_bps / 100.0,
        'coin_cap_paise', c.coin_cap_paise,
        'is_active', c.is_active AND p.is_active
    )
    FROM public.promo_campaign_codes c
    JOIN public.promo_campaigns p ON p.id = c.campaign_id
    WHERE c.benefit_kind = 'coins' AND c.is_active
    ORDER BY c.coin_bps DESC, c.code
    LIMIT 1;
$function$;

-- 10% of the cart in coins. One coin is 10 paise (₹10,000 = 100,000 coins, the
-- wallet cap), so the paise value is divided by ten, and the cap is applied to
-- the paise value before that division so the cap is a rupee figure, not a coin
-- figure that rounds into a different rupee figure.
CREATE OR REPLACE FUNCTION public.welcome_coin_preview(p_subtotal_paise INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_offer  JSONB := public.welcome_coin_offer();
    v_bps    INTEGER;
    v_cap    INTEGER;
    v_value  INTEGER;
    v_coins  INTEGER;
BEGIN
    IF v_offer IS NULL THEN
        RETURN jsonb_build_object('available', false, 'reason', 'no_coin_offer');
    END IF;
    IF p_subtotal_paise IS NULL OR p_subtotal_paise <= 0 THEN
        RETURN jsonb_build_object('available', false, 'reason', 'empty_cart');
    END IF;

    v_bps   := (v_offer ->> 'coin_bps')::INTEGER;
    v_cap   := nullif(v_offer ->> 'coin_cap_paise', '')::INTEGER;
    v_value := floor(p_subtotal_paise::NUMERIC * v_bps / 10000)::INTEGER;
    IF v_cap IS NOT NULL THEN
        v_value := least(v_value, v_cap);
    END IF;
    v_coins := floor(v_value::NUMERIC / 10)::INTEGER;

    RETURN jsonb_build_object(
        'available', true,
        'code', v_offer ->> 'code',
        'percent', (v_offer ->> 'percent')::NUMERIC,
        'value_paise', v_value,
        'coins', v_coins,
        'expiry_days', 90
    );
END;
$function$;


-- ─── 4b. A deactivated code stops working at the table, not only in the UI ──
-- 068 enforced "first order" and "once in a lifetime" but never looked at the
-- campaign's own flags, so deactivating WELCOME30 here would have been cosmetic.
-- This is the same function with the two flags checked first.
CREATE OR REPLACE FUNCTION public.enforce_welcome_campaign()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_campaign_id TEXT;
    v_code        public.promo_campaign_codes%ROWTYPE;
    v_campaign    public.promo_campaigns%ROWTYPE;
    v_prior_orders INTEGER;
    v_prior_redemptions INTEGER;
BEGIN
    IF NEW.coupon_code IS NULL OR length(trim(NEW.coupon_code)) = 0 THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_code
      FROM public.promo_campaign_codes
     WHERE code = upper(trim(NEW.coupon_code));

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;
    v_campaign_id := v_code.campaign_id;

    SELECT * INTO v_campaign FROM public.promo_campaigns WHERE id = v_campaign_id;
    IF NOT v_code.is_active OR NOT coalesce(v_campaign.is_active, false)
       OR (v_campaign.ends_at IS NOT NULL AND v_campaign.ends_at <= now()) THEN
        RAISE EXCEPTION 'WELCOME_INACTIVE: % is not an active welcome offer', upper(trim(NEW.coupon_code))
            USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_prior_orders
      FROM public.orders
     WHERE customer_id = NEW.customer_id AND id <> NEW.id;
    IF v_prior_orders > 0 THEN
        RAISE EXCEPTION 'WELCOME_NOT_FIRST_ORDER: welcome offers are only for a customer''s first order'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT count(*) INTO v_prior_redemptions
      FROM public.promo_redemptions
     WHERE campaign_id = v_campaign_id AND customer_id = NEW.customer_id;
    IF v_prior_redemptions > 0 THEN
        RAISE EXCEPTION 'WELCOME_ALREADY_USED: this customer has already used a welcome offer'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.promo_redemptions (campaign_id, code, customer_id, order_id, discount_paise)
    VALUES (v_campaign_id, upper(trim(NEW.coupon_code)), NEW.customer_id, NEW.id,
            greatest(coalesce(NEW.discount_paise, 0), 0))
    ON CONFLICT (campaign_id, customer_id) WHERE campaign_id IS NOT NULL DO NOTHING;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_welcome_campaign() FROM PUBLIC, anon, authenticated;


-- ─── 4c. Who pays for the welcome bonus, and how many it can pay ───────────
-- Two shapes of `wallet_credit` exist in this repo: the 025 original, which
-- writes a ledger row and nothing else, and the 129 addition, which refuses any
-- credit not covered by money collected in `coin_funding_lots`. Production runs
-- the first (090/129 are not applied there), the test harness runs the second.
-- The offer has to work in both without lying about which one it is on, so the
-- readiness call the award consults branches on whether the vault exists.
-- Coins are not free money (090): every credit is paid out of a `coin_campaigns`
-- pot with `coin_funding_lots` money actually collected, at 10 paise per coin.
-- The welcome offer is funded by the platform's own pot — `platform_house_campaign()`
-- from 129, which is what `wallet_credit()` already draws on. This function makes
-- that visible instead of letting a delivery fail into a warning nobody reads.
CREATE OR REPLACE FUNCTION public.welcome_coin_readiness()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_offer     JSONB := public.welcome_coin_offer();
    v_campaign  UUID;
    v_collected BIGINT;
    v_issued    BIGINT;
BEGIN
    IF to_regprocedure('public.platform_house_campaign()') IS NULL THEN
        RETURN jsonb_build_object(
            'ready', true,
            'funding_engine', 'absent',
            'reason', 'unfunded_wallet_credit',
            'note', 'This database runs the 025 wallet_credit: coins are credited without a funding lot, so 090/129 funding is not enforced here.',
            'offer', v_offer
        );
    END IF;

    EXECUTE 'SELECT public.platform_house_campaign()' INTO v_campaign;

    IF v_campaign IS NULL THEN
        RETURN jsonb_build_object(
            'ready', false,
            'funding_engine', 'enforced',
            'reason', 'no_funded_platform_pot',
            'offer', v_offer,
            'hint', 'Create an active zaff_campaign coin campaign and record a collected coin_funding_lot. Coins are issued only against money actually collected (docs/ZAFFCOIN_FUNDING_ENGINE.md).'
        );
    END IF;

    SELECT COALESCE(SUM(collected_paise), 0) INTO v_collected
      FROM public.coin_funding_lots WHERE campaign_id = v_campaign;
    SELECT COALESCE(SUM(coins), 0) INTO v_issued
      FROM public.wallet_ledger WHERE campaign_id = v_campaign AND coins > 0;

    RETURN jsonb_build_object(
        'ready', (v_collected - v_issued) > 0,
        'funding_engine', 'enforced',
        'campaign_id', v_campaign,
        'collected_paise', v_collected,
        'issued_coins', v_issued,
        'remaining_paise', (v_collected - v_issued),
        'bonuses_affordable_at_500', floor(GREATEST(v_collected - v_issued, 0) / 5000)::INTEGER,
        'offer', v_offer
    );
END;
$function$;

-- ─── 5. Award once, at delivery ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.award_welcome_coins(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_order      public.orders%ROWTYPE;
    v_redemption public.promo_redemptions%ROWTYPE;
    v_code       public.promo_campaign_codes%ROWTYPE;
    v_prior      INTEGER;
    v_preview    JSONB;
    v_coins      INTEGER;
    v_credited   INTEGER;
    v_claim      UUID;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'order_not_found');
    END IF;
    IF v_order.status <> 'delivered' THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_delivered');
    END IF;

    SELECT r.* INTO v_redemption
      FROM public.promo_redemptions r
     WHERE r.order_id = p_order_id
     ORDER BY r.redeemed_at
     LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_a_welcome_order');
    END IF;

    SELECT * INTO v_code
      FROM public.promo_campaign_codes
     WHERE campaign_id = v_redemption.campaign_id AND code = v_redemption.code;
    IF NOT FOUND OR v_code.benefit_kind <> 'coins' THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_a_coin_benefit');
    END IF;
    IF NOT v_code.is_active THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'offer_inactive');
    END IF;
    IF v_redemption.coins_awarded > 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'already_awarded',
                                  'coins', v_redemption.coins_awarded);
    END IF;

    /* Belt and braces: 068 already refused a welcome code on anything but the
       first order, but the award happens later, and a repair call must not pay a
       bonus on an order that was not the first. */
    SELECT count(*) INTO v_prior
      FROM public.orders o
     WHERE o.customer_id = v_order.customer_id
       AND o.id <> v_order.id
       AND o.created_at < v_order.created_at;
    IF v_prior > 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_first_order');
    END IF;

    /* Paid by the platform pot, not invented. Refuse before claiming anything if
       there is no funded pot, so the redemption row stays clean for a later run. */
    IF jsonb_typeof(public.welcome_coin_readiness()) IS NOT NULL
       AND (public.welcome_coin_readiness() ->> 'ready')::BOOLEAN IS NOT TRUE THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'no_funded_pot',
                                  'readiness', public.welcome_coin_readiness());
    END IF;

    v_preview := public.welcome_coin_preview(coalesce(v_order.subtotal_paise, 0));
    v_coins := coalesce((v_preview ->> 'coins')::INTEGER, 0);
    IF v_coins <= 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'nothing_to_award');
    END IF;

    /* Claim first. The UPDATE is the lock: a second call, or a retried delivery
       webhook, finds coins_awarded <> 0 and gets nothing. */
    UPDATE public.promo_redemptions
       SET coins_awarded = v_coins, coins_awarded_at = now()
     WHERE id = v_redemption.id AND coins_awarded = 0
    RETURNING id INTO v_claim;
    IF v_claim IS NULL THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'already_awarded');
    END IF;

    BEGIN
        v_credited := public.wallet_credit(
            v_order.customer_id,
            v_coins,
            'bonus',
            'Welcome offer — ' || (v_code.coin_bps / 100.0)::TEXT || '% of your first order in ZAFF coins',
            90,
            'order',
            p_order_id,
            true);
    EXCEPTION WHEN OTHERS THEN
        /* The customer's order must not be stranded over a coin award; release
           the claim so a later call can retry. */
        UPDATE public.promo_redemptions
           SET coins_awarded = 0, coins_awarded_at = NULL
         WHERE id = v_redemption.id;
        RAISE WARNING 'welcome coins: credit failed for order %: %', p_order_id, SQLERRM;
        RETURN jsonb_build_object('awarded', false, 'reason', 'credit_failed');
    END;

    /* Clamped at the wallet cap: record what the customer actually received. */
    IF v_credited <> v_coins THEN
        UPDATE public.promo_redemptions
           SET coins_awarded = v_credited
         WHERE id = v_redemption.id;
    END IF;

    RETURN jsonb_build_object('awarded', v_credited > 0, 'coins', v_credited,
                              'code', v_redemption.code,
                              'value_paise', v_credited * 10,
                              'expiry_days', 90);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_welcome_coins_on_delivery()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    PERFORM public.award_welcome_coins(NEW.id);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'welcome coins: award on delivery failed for order %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_welcome_coins_on_delivery ON public.orders;
CREATE TRIGGER trg_welcome_coins_on_delivery
    AFTER UPDATE OF status ON public.orders
    FOR EACH ROW
    WHEN (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered')
    EXECUTE FUNCTION public.trg_welcome_coins_on_delivery();

-- ─── 6. Grants ────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.welcome_coin_offer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.welcome_coin_preview(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.welcome_coin_readiness() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.award_welcome_coins(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_welcome_coins_on_delivery() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.welcome_coin_offer() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.welcome_coin_preview(INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.welcome_coin_readiness() TO service_role;
GRANT EXECUTE ON FUNCTION public.award_welcome_coins(UUID) TO service_role;

COMMIT;
