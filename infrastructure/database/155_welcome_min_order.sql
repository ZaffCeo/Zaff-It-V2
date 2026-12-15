-- ════════════════════════════════════════════════════════════════════════════
-- 155: the welcome offers are for carts above ₹199 — and that is enforced
--      where the order is written, not only where the price is shown.
--
-- THE RULE, AS STATED
--   "Chuki teeno offers 199 se upar hai to free delivery bhi milegi."
--
--   All three welcome offers sit above a ₹199 cart. Until now that number lived
--   nowhere: the three code rows were created with `min_order_paise = 0`, so a
--   ₹49 cart could still claim ₹50 back in coins — the offer could pay more than
--   the customer spent. The minimum is now a property of the code and is checked
--   twice: in `compute_checkout_pricing` (what the customer is shown) and in
--   `enforce_welcome_campaign` (what gets written, including orders inserted
--   outside the checkout path).
--
-- ABOUT FREE DELIVERY
--   Delivery is free above each zone's threshold (₹199 / ₹249) *and* both zones
--   currently run with `launch_free_delivery = true`, so every order already
--   ships free during the launch window. That makes WELCOMEFREE inert today —
--   it starts mattering the day the launch flag is switched off, and it is
--   already wired (154) to waive the fee on an eligible first order.
--   Nothing in this migration touches the zone flags: turning off a launch
--   promotion is a marketing decision with a date on it, not a schema change.
--
-- Idempotent.
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. The minimum, on the code ──────────────────────────────────────────
UPDATE public.promotions
   SET min_order_paise = 19900
 WHERE upper(code) IN ('WELCOME30', 'WELCOME50', 'WELCOMEFREE');

COMMENT ON COLUMN public.promotions.min_order_paise IS
    'Minimum cart for this code. The three welcome offers start at ₹199 (19900 paise); 155 also enforces it where the order is written.';

-- ─── 2. Enforced where the order is written ───────────────────────────────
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
    v_min_order   INTEGER;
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

    /* The minimum is checked here as well as in pricing: an order written by any
       other path must not take an offer the customer was never eligible for. */
    SELECT p.min_order_paise INTO v_min_order
      FROM public.promotions p
     WHERE upper(p.code) = upper(trim(NEW.coupon_code));

    IF v_min_order IS NOT NULL AND coalesce(NEW.subtotal_paise, 0) < v_min_order THEN
        RAISE EXCEPTION 'WELCOME_MIN_ORDER: welcome offers apply above a % paise cart (this one is %)',
            v_min_order, coalesce(NEW.subtotal_paise, 0)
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

COMMIT;
