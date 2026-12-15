-- ════════════════════════════════════════════════════════════════════════════
-- 152: make WELCOME10 usable at checkout — and make sure it can never pay twice
--
-- THE GAP 151 LEFT
--   151 gave the welcome offer its rules and its payment in coins, but the code
--   could not be used. The live checkout is `create_order` (003), which looks the
--   code up in `promotions` and raises "Invalid or expired coupon code" when it
--   is not there; and `validate_coupon` (011), which the app calls to preview,
--   reads only `coupons`. So `validate_coupon('WELCOME10', 50000)` returned
--   `{valid:false, reason:'invalid_or_expired'}` and no customer could ever have
--   used the offer.
--
-- THE SHAPE OF THE FIX
--   `promotions` will not hold a ₹0 row: `discount_value > 0` and the type check
--   permits only `flat_paise` / `percent_bps`. Both order paths — `create_order`
--   (003) and the live `create_checkout_quote` (139) — read this table and raise
--   "Invalid or expired coupon code" for anything else. So the type itself gets a
--   third value:
--
--   1. `discount_type = 'coins'` joins the constraint, with `discount_value = 0`
--      as the only legal value for it. Pricing code that branches on
--      `flat_paise` / "otherwise percent" therefore computes `0 * bps` — a real
--      zero, not a special case in three functions.
--   2. A trigger refuses to let a code whose benefit is paid in coins (151's
--      `benefit_kind = 'coins'`) be anything but `('coins', 0)` in `promotions`.
--      Without it, someone editing the promotion in the admin console would give
--      the customer 10% off the bill *and* 10% in coins.
--   3. `validate_coupon` learns the coin branch: the app gets `valid: true`,
--      `discount_paise: 0`, the coin preview, and whether this customer is
--      actually eligible (first order, never used before).
--
-- WHY NOT PUT IT IN `coupons`
--   `coupons` is the table 147 projects into `promotions` and guards, and a
--   coupon is a discount by definition. 147 explicitly leaves codes that exist
--   only in `promotions` alone ("marketing inserts keep working exactly as
--   before"), which is the correct, already-sanctioned place for a carrier row.
--
-- Idempotent. Rollback at the bottom.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. A third discount type: 'coins' ───────────────────────────────────
-- The only legal coin row is worth zero. `create_checkout_quote` prices
-- `flat_paise` and treats everything else as basis points, so 'coins' with
-- discount_value 0 falls through to a computed 0 — no pricing function changes.
ALTER TABLE public.promotions
    DROP CONSTRAINT IF EXISTS promotions_discount_type_check;
ALTER TABLE public.promotions
    ADD CONSTRAINT promotions_discount_type_check
    CHECK (discount_type IN ('flat_paise', 'percent_bps', 'coins'));

ALTER TABLE public.promotions
    DROP CONSTRAINT IF EXISTS promotions_discount_value_check;
ALTER TABLE public.promotions
    ADD CONSTRAINT promotions_discount_value_check
    CHECK (
        (discount_type <> 'coins' AND discount_value > 0)
        OR (discount_type = 'coins' AND discount_value = 0)
    );

COMMENT ON COLUMN public.promotions.discount_type IS
    'flat_paise | percent_bps | coins. ''coins'' carries no discount: the benefit is credited after delivery by award_welcome_coins() (151).';

-- ─── 2. The row the checkout can find ─────────────────────────────────────
INSERT INTO public.promotions (
    code, title, description, discount_type, discount_value,
    max_discount_paise, min_order_paise, service_zone_id, store_id,
    usage_limit, starts_at, ends_at, is_active
)
SELECT
    'WELCOME10',
    'Welcome — 10% back in ZAFF coins',
    'First order only, one time per customer. The 10% is credited as ZAFF coins after delivery, not taken off this bill.',
    'coins',
    0,
    NULL,
    0,
    NULL,
    NULL,
    NULL,
    now(),
    '2099-12-31 23:59:59+00',
    true
WHERE NOT EXISTS (
    SELECT 1 FROM public.promotions WHERE upper(code) = 'WELCOME10'
);

-- ─── 2b. It can never become a discount ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_coin_code_zero_discount()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.promo_campaign_codes c
        WHERE c.code = upper(trim(NEW.code)) AND c.benefit_kind = 'coins'
    ) AND (NEW.discount_type <> 'coins' OR NEW.discount_value <> 0) THEN
        RAISE EXCEPTION 'COIN_CODE_CANNOT_DISCOUNT: % pays its benefit in coins; its promotion must stay ''coins'' ₹0', NEW.code
            USING ERRCODE = 'check_violation',
                  HINT = 'The benefit is credited after delivery by award_welcome_coins(). A discount here would pay the customer twice.';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_coin_code_zero_discount() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_coin_code_zero_discount ON public.promotions;
CREATE TRIGGER trg_coin_code_zero_discount
    BEFORE INSERT OR UPDATE OF code, discount_type, discount_value ON public.promotions
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_coin_code_zero_discount();

COMMENT ON FUNCTION public.enforce_coin_code_zero_discount() IS
    'A code whose benefit is paid in coins (promo_campaign_codes.benefit_kind = coins) may only exist in promotions as discount_type coins, value 0. Prevents discount + coins double payment.';

-- ─── 3. validate_coupon learns the coin branch ────────────────────────────
-- Same body as 011, with one addition at the top of the lookup: a code that is
-- not a coupon but IS an active coin-benefit campaign code returns a valid,
-- zero-discount answer with the coin preview and this customer's eligibility.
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

    -- Coin-benefit campaign codes first: they are not coupons, and they are not
    -- discounts, but they are valid codes a customer may type at checkout.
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
        v_preview  := public.welcome_coin_preview(p_order_paise);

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
            'description', 'Welcome offer — 10% of this order back in ZAFF coins',
            'discount_type', 'coins',
            'discount_paise', 0,
            'benefit_kind', 'coins',
            'coin_bps', v_coin_code.coin_bps,
            'coins', coalesce((v_preview ->> 'coins')::INTEGER, 0),
            'coin_value_paise', coalesce((v_preview ->> 'value_paise')::INTEGER, 0),
            'coin_expiry_days', 90,
            'first_order_only', true,
            'once_per_customer', true,
            'paid_on', 'delivery'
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
        RETURN jsonb_build_object(
            'valid', false,
            'reason', 'min_order_not_met',
            'min_order_paise', v_coupon.min_order_paise
        );
    END IF;

    SELECT count(*) INTO v_total_uses
    FROM public.coupon_redemptions
    WHERE coupon_id = v_coupon.id;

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
        v_discount := least(
            floor(p_order_paise * v_coupon.discount_value / 100)::INTEGER,
            coalesce(v_coupon.max_discount_paise, 2147483647)
        );
    ELSIF v_coupon.discount_type = 'flat' THEN
        v_discount := least(v_coupon.discount_value, p_order_paise);
    END IF;
    -- 'free_delivery': discount_paise stays 0; caller zeroes delivery fee.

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

COMMENT ON FUNCTION public.validate_coupon(TEXT, INTEGER) IS
    'App-side preview. Coupons price a discount; coin-benefit campaign codes (151/152) return valid with discount_paise 0 and the coin preview, gated on this customer''s first-order/lifetime eligibility.';

COMMIT;

-- ROLLBACK
--   drop trigger if exists trg_coin_code_zero_discount on public.promotions;
--   drop function if exists public.enforce_coin_code_zero_discount();
--   delete from public.promotions where upper(code) = 'WELCOME10';
--   alter table public.promotions drop constraint if exists promotions_discount_type_check;
--   alter table public.promotions add constraint promotions_discount_type_check
--     check (discount_type in ('flat_paise','percent_bps'));
--   alter table public.promotions drop constraint if exists promotions_discount_value_check;
--   alter table public.promotions add constraint promotions_discount_value_check check (discount_value > 0);
--   -- and re-apply validate_coupon() from 011 verbatim
