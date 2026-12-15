-- ════════════════════════════════════════════════════════════════════════════
-- 153: the welcome offers are the old three — 30, 50, free delivery — paid in
--      ZAFF coins instead of taken off the bill.
--
-- WHAT THE FOUNDER ACTUALLY MEANT
--   "Offer wahi purane rahenge WELCOME30 / WELCOME50 / WELCOMEFREE, lekin bill
--    amount pe minus nahi hoga — 30 / 50 rupees wallet mein milege as Zcoin, jo
--    wo agli shopping mein use kar sakta hai. Rule wahi rahega ki coin use
--    karega to maximum 10% of the cart size ka. Instant discount nahi denge."
--
-- WHAT 151 GOT WRONG (and this file corrects)
--   151 read the rule as "10% of the cart, paid in coins" and invented a
--   `WELCOME10` code for it. That is a different offer. The real rule keeps the
--   three existing welcome offers and their rupee values, and changes only the
--   *form* of the benefit: ₹30 and ₹50 are credited as 300 and 500 coins after
--   delivery, and WELCOMEFREE pays the delivery fee back in coins instead of
--   zeroing it. `WELCOME10` is deactivated, not deleted.
--
--   The 10% is a SPENDING cap, not an earning rate: a customer may pay at most
--   10% of a cart with coins. That rule already exists and is untouched —
--   025 `create_order` does `v_wallet_coins := LEAST(spendable, subtotal/100)`,
--   and 090 `zaffcoin_redemption_quote` does `min(C × 0.10, W, F, S)`.
--
-- WHAT THIS MIGRATION DOES
--   1. A coin-benefit code now says how much it is worth: `coin_reward`
--      ('flat' | 'delivery_fee' | 'percent_of_cart') plus `coin_flat_paise`.
--   2. The three original codes are re-activated as coin benefits:
--        WELCOME30   → flat ₹30  → 300 coins
--        WELCOME50   → flat ₹50  → 500 coins
--        WELCOMEFREE → the delivery fee of that order → coins
--   3. Each gets its ₹0 `promotions` row (type 'coins', value 0) so both order
--      paths accept the code — the mechanism 152 built, now carrying three codes
--      instead of a made-up fourth.
--   4. `welcome_coin_preview` takes a code (and the delivery fee), so the app
--      can show "₹50 back in coins" per offer.
--   5. `award_welcome_coins` pays the code's value at delivery. Everything 151
--      built around it — first order only, once in a lifetime, paid on delivery,
--      claim-once, clamp at the wallet cap, never block a delivery — is kept.
--
-- ROLLBACK
--   update public.promo_campaign_codes set is_active = false
--    where code in ('WELCOME30','WELCOME50','WELCOMEFREE');
--   update public.promo_campaign_codes set is_active = true where code = 'WELCOME10';
--   delete from public.promotions
--    where upper(code) in ('WELCOME30','WELCOME50','WELCOMEFREE')
--      and not exists (select 1 from public.orders o where upper(o.coupon_code) = upper(promotions.code));
--   -- and re-apply welcome_coin_offer/preview + award_welcome_coins + validate_coupon from 151/152
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. What a coin-benefit code is worth ─────────────────────────────────
ALTER TABLE public.promo_campaign_codes
    ADD COLUMN IF NOT EXISTS coin_reward     TEXT NOT NULL DEFAULT 'percent_of_cart',
    ADD COLUMN IF NOT EXISTS coin_flat_paise INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_campaign_codes_reward_chk') THEN
        ALTER TABLE public.promo_campaign_codes
            ADD CONSTRAINT promo_campaign_codes_reward_chk
            CHECK (coin_reward IN ('flat', 'delivery_fee', 'percent_of_cart'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_campaign_codes_flat_chk') THEN
        ALTER TABLE public.promo_campaign_codes
            ADD CONSTRAINT promo_campaign_codes_flat_chk
            CHECK (
                (coin_reward = 'flat' AND coin_flat_paise IS NOT NULL AND coin_flat_paise > 0)
                OR (coin_reward <> 'flat' AND coin_flat_paise IS NULL)
            );
    END IF;
END $$;

COMMENT ON COLUMN public.promo_campaign_codes.coin_reward IS
    'How a coins-benefit code is valued: flat paise, the order''s delivery fee, or a share of the cart.';
COMMENT ON COLUMN public.promo_campaign_codes.coin_flat_paise IS
    'Rupee value paid as coins for coin_reward = ''flat''. ₹30 = 3000.';

-- ─── 2. The three original offers, now paid in coins ──────────────────────
-- WELCOME10 was 151's invented offer. It is switched off, with its history kept.
UPDATE public.promo_campaign_codes
   SET is_active = false
 WHERE code = 'WELCOME10';

-- Its ₹0 checkout carrier goes too, but only if no order ever used the code —
-- a carrier row that priced a real order must not be deleted out from under it.
DELETE FROM public.promotions p
 WHERE upper(p.code) = 'WELCOME10'
   AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE upper(o.coupon_code) = 'WELCOME10');

UPDATE public.promo_campaign_codes
   SET benefit_kind = 'coins', coin_reward = 'flat', coin_flat_paise = 3000,
       coin_bps = 0, coin_cap_paise = NULL, is_active = true
 WHERE code = 'WELCOME30';

UPDATE public.promo_campaign_codes
   SET benefit_kind = 'coins', coin_reward = 'flat', coin_flat_paise = 5000,
       coin_bps = 0, coin_cap_paise = NULL, is_active = true
 WHERE code = 'WELCOME50';

UPDATE public.promo_campaign_codes
   SET benefit_kind = 'coins', coin_reward = 'delivery_fee', coin_flat_paise = NULL,
       coin_bps = 0, coin_cap_paise = NULL, is_active = true
 WHERE code = 'WELCOMEFREE';

-- Safety net: if a deployment never seeded a code, seed it here rather than
-- leaving the offer half-present.
INSERT INTO public.promo_campaign_codes (campaign_id, code, benefit_kind, coin_reward, coin_flat_paise, coin_bps, is_active)
SELECT 'WELCOME_FIRST_ORDER', v.code, 'coins', v.reward, v.flat_paise, 0, true
FROM (VALUES
        ('WELCOME30',   'flat',         3000),
        ('WELCOME50',   'flat',         5000),
        ('WELCOMEFREE', 'delivery_fee', NULL)
     ) AS v(code, reward, flat_paise)
WHERE NOT EXISTS (SELECT 1 FROM public.promo_campaign_codes c WHERE c.code = v.code);

-- ─── 3. ₹0 carrier rows so checkout accepts the codes ─────────────────────
INSERT INTO public.promotions (
    code, title, description, discount_type, discount_value,
    max_discount_paise, min_order_paise, service_zone_id, store_id,
    usage_limit, starts_at, ends_at, is_active
)
SELECT v.code, v.title, v.description, 'coins', 0, NULL, 0, NULL, NULL, NULL,
       now(), '2099-12-31 23:59:59+00', true
FROM (VALUES
        ('WELCOME30',   'Welcome — ₹30 back in ZAFF coins',
         'First order only, once per customer. ₹30 is credited as 300 ZAFF coins after delivery, not taken off this bill.'),
        ('WELCOME50',   'Welcome — ₹50 back in ZAFF coins',
         'First order only, once per customer. ₹50 is credited as 500 ZAFF coins after delivery, not taken off this bill.'),
        ('WELCOMEFREE', 'Welcome — delivery fee back in ZAFF coins',
         'First order only, once per customer. The delivery fee is credited as ZAFF coins after delivery, not waived on this bill.')
     ) AS v(code, title, description)
WHERE NOT EXISTS (SELECT 1 FROM public.promotions p WHERE upper(p.code) = v.code);

-- ─── 4. The offer, per code ───────────────────────────────────────────────
-- 151's one-argument preview assumed a single, cart-percentage offer. It is dead
-- once the offer is chosen by code, and leaving it behind would be a function
-- that silently answers 0 coins.
DROP FUNCTION IF EXISTS public.welcome_coin_preview(INTEGER);

CREATE OR REPLACE FUNCTION public.welcome_coin_offer()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'campaign_id', c.campaign_id,
        'code', c.code,
        'coin_reward', c.coin_reward,
        'coin_flat_paise', c.coin_flat_paise,
        'coin_bps', c.coin_bps,
        'coin_cap_paise', c.coin_cap_paise,
        'is_active', c.is_active AND p.is_active
    ) ORDER BY c.code), '[]'::jsonb)
    FROM public.promo_campaign_codes c
    JOIN public.promo_campaigns p ON p.id = c.campaign_id
    WHERE c.benefit_kind = 'coins' AND c.is_active;
$function$;

-- The value of one code for one order. `p_delivery_fee_paise` is only used by
-- WELCOMEFREE, and is NULL at preview time (the fee is known at checkout).
CREATE OR REPLACE FUNCTION public.welcome_coin_preview(
    p_code TEXT,
    p_subtotal_paise INTEGER,
    p_delivery_fee_paise INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_code  public.promo_campaign_codes%ROWTYPE;
    v_value INTEGER;
    v_coins INTEGER;
BEGIN
    SELECT c.* INTO v_code
      FROM public.promo_campaign_codes c
      JOIN public.promo_campaigns p ON p.id = c.campaign_id
     WHERE c.code = upper(trim(p_code))
       AND c.benefit_kind = 'coins'
       AND c.is_active AND p.is_active
       AND (p.ends_at IS NULL OR p.ends_at > now());

    IF NOT FOUND THEN
        RETURN jsonb_build_object('available', false, 'reason', 'no_coin_offer');
    END IF;

    IF v_code.coin_reward = 'flat' THEN
        v_value := v_code.coin_flat_paise;
    ELSIF v_code.coin_reward = 'delivery_fee' THEN
        IF p_delivery_fee_paise IS NULL THEN
            RETURN jsonb_build_object(
                'available', true,
                'code', v_code.code,
                'coin_reward', v_code.coin_reward,
                'value_paise', NULL,
                'coins', NULL,
                'note', 'delivery fee is known at checkout',
                'expiry_days', 90
            );
        END IF;
        v_value := p_delivery_fee_paise;
    ELSE
        v_value := floor(coalesce(p_subtotal_paise, 0)::NUMERIC * v_code.coin_bps / 10000)::INTEGER;
    END IF;

    IF v_code.coin_cap_paise IS NOT NULL THEN
        v_value := least(v_value, v_code.coin_cap_paise);
    END IF;
    v_coins := floor(greatest(v_value, 0)::NUMERIC / 10)::INTEGER;

    RETURN jsonb_build_object(
        'available', v_coins > 0,
        'code', v_code.code,
        'coin_reward', v_code.coin_reward,
        'value_paise', v_value,
        'coins', v_coins,
        'expiry_days', 90
    );
END;
$function$;

-- ─── 5. Award the code's value, once, at delivery ─────────────────────────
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

    SELECT count(*) INTO v_prior
      FROM public.orders o
     WHERE o.customer_id = v_order.customer_id
       AND o.id <> v_order.id
       AND o.created_at < v_order.created_at;
    IF v_prior > 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'not_first_order');
    END IF;

    IF (public.welcome_coin_readiness() ->> 'ready')::BOOLEAN IS NOT TRUE THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'no_funded_pot',
                                  'readiness', public.welcome_coin_readiness());
    END IF;

    v_preview := public.welcome_coin_preview(v_redemption.code,
                                             coalesce(v_order.subtotal_paise, 0),
                                             coalesce(v_order.delivery_fee_paise, 0));
    v_coins := coalesce((v_preview ->> 'coins')::INTEGER, 0);
    IF v_coins <= 0 THEN
        RETURN jsonb_build_object('awarded', false, 'reason', 'nothing_to_award');
    END IF;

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
            'Welcome offer ' || v_redemption.code || ' — ₹' ||
                trim(to_char(v_coins / 10.0, 'FM999999990.00')) || ' in ZAFF coins',
            90,
            'order',
            p_order_id,
            true);
    EXCEPTION WHEN OTHERS THEN
        UPDATE public.promo_redemptions
           SET coins_awarded = 0, coins_awarded_at = NULL
         WHERE id = v_redemption.id;
        RAISE WARNING 'welcome coins: credit failed for order %: %', p_order_id, SQLERRM;
        RETURN jsonb_build_object('awarded', false, 'reason', 'credit_failed');
    END;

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

-- ─── 6. The app-side preview follows the same rule ────────────────────────
CREATE OR REPLACE FUNCTION public.validate_coupon(
    p_code TEXT,
    p_order_paise INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
    v_coupon    public.coupons%ROWTYPE;
    v_coin_code public.promo_campaign_codes%ROWTYPE;
    v_user_id   UUID := auth.uid();
    v_discount  INTEGER := 0;
    v_user_uses INTEGER := 0;
    v_total_uses INTEGER := 0;
    v_preview   JSONB;
    v_eligible  JSONB;
BEGIN
    IF p_order_paise IS NULL OR p_order_paise <= 0 THEN
        RAISE EXCEPTION 'VALIDATION: order amount must be positive';
    END IF;

    SELECT c.* INTO v_coin_code
    FROM public.promo_campaign_codes c
    JOIN public.promo_campaigns p ON p.id = c.campaign_id
    WHERE c.code = upper(trim(p_code))
      AND c.benefit_kind = 'coins'
      AND c.is_active
      AND p.is_active
      AND (p.ends_at IS NULL OR p.ends_at > now());

    IF FOUND THEN
        v_eligible := public.welcome_offer_eligible(v_user_id);
        v_preview  := public.welcome_coin_preview(v_coin_code.code, p_order_paise);

        IF NOT coalesce((v_eligible ->> 'eligible')::BOOLEAN, false) THEN
            RETURN jsonb_build_object(
                'valid', false,
                'code', v_coin_code.code,
                'reason', coalesce(v_eligible ->> 'reason', 'not_eligible'),
                'first_order_only', true,
                'once_per_customer', true
            );
        END IF;

        RETURN jsonb_build_object(
            'valid', true,
            'code', v_coin_code.code,
            'description', 'Welcome offer — ' || CASE v_coin_code.coin_reward
                                WHEN 'flat' THEN '₹' || (v_coin_code.coin_flat_paise / 100)
                                WHEN 'delivery_fee' THEN 'delivery fee'
                                ELSE 'a share of the cart' END || ' back in ZAFF coins',
            'discount_type', 'coins',
            'discount_paise', 0,
            'benefit_kind', 'coins',
            'coin_reward', v_coin_code.coin_reward,
            'coins', (v_preview ->> 'coins')::INTEGER,
            'coin_value_paise', (v_preview ->> 'value_paise')::INTEGER,
            'coin_expiry_days', 90,
            'first_order_only', true,
            'once_per_customer', true,
            'paid_on', 'delivery',
            'spend_cap', '10% of cart'
        );
    END IF;

    SELECT * INTO v_coupon
    FROM public.coupons
    WHERE upper(trim(code)) = upper(trim(p_code))
      AND is_active
      AND valid_from <= now()
      AND (valid_until IS NULL OR valid_until > now());

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'invalid_or_expired');
    END IF;

    IF p_order_paise < v_coupon.min_order_paise THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'min_order_not_met',
                                  'min_order_paise', v_coupon.min_order_paise);
    END IF;

    SELECT count(*) INTO v_total_uses FROM public.coupon_redemptions WHERE coupon_id = v_coupon.id;
    IF v_coupon.max_redemptions IS NOT NULL AND v_total_uses >= v_coupon.max_redemptions THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'fully_redeemed');
    END IF;

    IF v_user_id IS NOT NULL THEN
        SELECT count(*) INTO v_user_uses
        FROM public.coupon_redemptions
        WHERE coupon_id = v_coupon.id AND user_id = v_user_id;
        IF v_user_uses >= v_coupon.per_user_limit THEN
            RETURN jsonb_build_object('valid', false, 'reason', 'per_user_limit_reached');
        END IF;
    END IF;

    IF v_coupon.discount_type = 'percent' THEN
        v_discount := least(floor(p_order_paise * v_coupon.discount_value / 100)::INTEGER,
                            coalesce(v_coupon.max_discount_paise, 2147483647));
    ELSIF v_coupon.discount_type = 'flat' THEN
        v_discount := least(v_coupon.discount_value, p_order_paise);
    END IF;

    RETURN jsonb_build_object(
        'valid', true,
        'coupon_id', v_coupon.id,
        'code', v_coupon.code,
        'description', v_coupon.description,
        'discount_type', v_coupon.discount_type,
        'discount_paise', v_discount
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_coupon(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_coupon(TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.welcome_coin_offer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.welcome_coin_preview(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.welcome_coin_offer() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.welcome_coin_preview(TEXT, INTEGER, INTEGER) TO anon, authenticated, service_role;

COMMIT;
