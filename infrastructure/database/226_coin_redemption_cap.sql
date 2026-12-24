-- 226: the coin redemption cap is 10% of the basket (row 30, 2026-12-22 scan).
--
-- zaffcoin_redemption_quote computed `FLOOR(v_payable / 10)` and called it
-- "10%", but v_payable is paise while the cap is spent as coins (1 coin =
-- 10 paise): the cap allowed coins worth 100% of the payable amount, with
-- only the per-order ₹50 limit holding. The cap is now 10% of payable paise
-- converted to coins. Body otherwise the 090 version; checkout reads this
-- same quote (139), so charged and quoted caps agree.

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

    -- 10% of the payable paise, converted at 10 paise per coin (= payable/100
    -- coins). Dividing by 10 priced the cap in paise but spent it as coins:
    -- a 100% basket cap (row 30).
    v_cap_c := FLOOR(v_payable / 100.0);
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

REVOKE ALL ON FUNCTION public.zaffcoin_redemption_quote(UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zaffcoin_redemption_quote(UUID, INTEGER, INTEGER) TO authenticated, service_role;
