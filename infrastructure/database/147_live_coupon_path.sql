-- ════════════════════════════════════════════════════════════════════════════
-- 147: one coupon system, not two — the launch coupon becomes usable and its
--      per-user limit becomes real.
--
-- FOUND BY docs/qa/BACKEND_FRONTEND_GAP_2026-12-14.md, VERIFIED LOCALLY.
--
-- ── THE SPLIT ───────────────────────────────────────────────────────────────
--   `coupons` (009) — has `per_user_limit`, `max_redemptions`, and
--     `validate_coupon()` (011) which reads `coupon_redemptions` correctly.
--   `promotions` (001) — has only a global `usage_limit`, and it is the table
--     the **live** checkout reads: `create_checkout_quote` (139) and
--     `create_checkout_order` (139), plus `cart-preview`.
--
--   Nothing ever inserted into `coupon_redemptions`, and nothing called
--   `validate_coupon`. So on the path customers actually use:
--
--     * `ZAFFFIRST` (seeded into `coupons` by 017, banner on the home screen)
--       cannot be applied at all — the live path looks in `promotions`, finds
--       nothing, and answers "Invalid or expired coupon code". The bill shows
--       ₹50 off, then the server removes it.
--     * any code that *does* exist in `promotions` has no per-user limit, and
--       `used_count` is never incremented on the live path either — so the
--       global cap is unenforceable too.
--
-- ── THE FIX (three parts, all server-side; no app change needed) ────────────
--   1. `coupons` is the authority. A trigger projects every coupon into
--      `promotions` (insert or update), so the table the live path reads can
--      never drift from the rules an admin actually edits.
--   2. A BEFORE INSERT guard on `orders` enforces the coupon's limits on every
--      order path — per-user, global, active window, minimum order — whenever
--      the code exists in `coupons`. Codes that exist only in `promotions`
--      (marketing inserts) keep working exactly as before.
--   3. An AFTER INSERT recorder writes `coupon_redemptions` (the row
--      `validate_coupon` was already counting) and increments
--      `promotions.used_count`, so both caps become real.
--
--   The guard is a trigger, not a grant: an RPC added tomorrow inherits it.
--
-- ── WHY NOT JUST DELETE `promotions` ────────────────────────────────────────
--   The live quote function reads it, `cart-preview` mirrors it, and a
--   promotions row is also how a marketing campaign without a per-user limit is
--   expressed. Removing it mid-flight would need a rewrite of 139's pricing
--   function (the largest money function in the repo) to fix a data mismatch
--   that a projection solves in one direction. If the two are ever unified,
--   this projection is the seam to delete.
--
-- ROLLBACK
--   drop trigger if exists trg_orders_coupon_record on public.orders;
--   drop function if exists public.trg_order_coupon_record();
--   drop trigger if exists trg_orders_coupon_guard on public.orders;
--   drop function if exists public.trg_order_coupon_guard();
--   drop trigger if exists trg_coupons_sync_promotion on public.coupons;
--   drop function if exists public.trg_coupons_sync_promotion();
--   drop function if exists public.sync_coupon_to_promotion(uuid);
--   -- and remove the projected rows, if they must go:
--   -- delete from public.promotions where code in (select upper(code) from public.coupons);
-- ════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─── 1. The projection: coupons → promotions ───────────────────────────────
CREATE OR REPLACE FUNCTION public.sync_coupon_to_promotion(p_coupon_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_c   public.coupons%ROWTYPE;
    v_kind TEXT;
    v_val  INTEGER;
    v_ends TIMESTAMPTZ;
BEGIN
    SELECT * INTO v_c FROM public.coupons WHERE id = p_coupon_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'coupon not found');
    END IF;

    /* Map the coupon vocabulary onto the promotions vocabulary. `free_delivery`
       has no equivalent in the live pricing function, so it is projected as an
       inactive row rather than silently mispriced as a flat discount. */
    CASE v_c.discount_type
        WHEN 'flat'   THEN v_kind := 'flat_paise';  v_val := v_c.discount_value;
        WHEN 'percent' THEN v_kind := 'percent_bps'; v_val := v_c.discount_value * 100;
        ELSE v_kind := NULL; v_val := NULL;
    END CASE;

    IF v_kind IS NULL THEN
        UPDATE public.promotions SET is_active = false, updated_at = now()
         WHERE upper(code) = upper(v_c.code);
        RETURN jsonb_build_object('ok', true, 'projected', false,
                                  'reason', 'discount_type ' || v_c.discount_type || ' has no promotions equivalent');
    END IF;

    /* promotions requires ends_at > starts_at and non-null dates. An open-ended
       coupon becomes a ten-year campaign. */
    v_ends := coalesce(v_c.valid_until, v_c.valid_from + interval '10 years');

    INSERT INTO public.promotions (
        code, title, description, discount_type, discount_value, max_discount_paise,
        min_order_paise, service_zone_id, store_id, usage_limit, starts_at, ends_at, is_active
    ) VALUES (
        upper(v_c.code),
        coalesce(nullif(trim(v_c.description), ''), 'Coupon ' || upper(v_c.code)),
        v_c.description,
        v_kind,
        greatest(v_val, 1),
        v_c.max_discount_paise,
        v_c.min_order_paise,
        NULL,               -- a coupon is zone-agnostic; the live path still checks store/zone rules
        NULL,
        v_c.max_redemptions,
        v_c.valid_from,
        v_ends,
        v_c.is_active
    )
    ON CONFLICT (code) DO UPDATE SET
        title              = excluded.title,
        description        = excluded.description,
        discount_type      = excluded.discount_type,
        discount_value     = excluded.discount_value,
        max_discount_paise = excluded.max_discount_paise,
        min_order_paise    = excluded.min_order_paise,
        usage_limit        = excluded.usage_limit,
        starts_at          = excluded.starts_at,
        ends_at            = excluded.ends_at,
        is_active          = excluded.is_active,
        updated_at         = now();

    RETURN jsonb_build_object('ok', true, 'projected', true, 'code', upper(v_c.code),
                              'discount_type', v_kind, 'discount_value', v_val);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_coupons_sync_promotion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    PERFORM public.sync_coupon_to_promotion(NEW.id);
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_coupons_sync_promotion ON public.coupons;
CREATE TRIGGER trg_coupons_sync_promotion
    AFTER INSERT OR UPDATE OF code, description, discount_type, discount_value,
        max_discount_paise, min_order_paise, max_redemptions, valid_from, valid_until, is_active
    ON public.coupons
    FOR EACH ROW EXECUTE FUNCTION public.trg_coupons_sync_promotion();

-- Backfill: every coupon that already exists (including ZAFFFIRST from 017).
DO $$
DECLARE
    v_id UUID;
    v_n  INTEGER := 0;
BEGIN
    FOR v_id IN SELECT id FROM public.coupons ORDER BY created_at LOOP
        PERFORM public.sync_coupon_to_promotion(v_id);
        v_n := v_n + 1;
    END LOOP;
    RAISE NOTICE '147: projected % coupon(s) into promotions', v_n;
END $$;

REVOKE ALL ON FUNCTION public.sync_coupon_to_promotion(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_coupon_to_promotion(UUID) TO service_role;

-- ─── 2. The guard: limits are enforced where the order is written ──────────
CREATE OR REPLACE FUNCTION public.trg_order_coupon_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_code   TEXT := nullif(upper(trim(coalesce(NEW.coupon_code, ''))), '');
    v_coupon public.coupons%ROWTYPE;
    v_used   INTEGER;
BEGIN
    IF v_code IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_coupon FROM public.coupons WHERE upper(code) = v_code;
    IF NOT FOUND THEN
        /* A promotions-only campaign: the live pricing function already
           validated it against that table. Nothing to add here. */
        RETURN NEW;
    END IF;

    IF NOT v_coupon.is_active
       OR v_coupon.valid_from > now()
       OR (v_coupon.valid_until IS NOT NULL AND v_coupon.valid_until <= now()) THEN
        RAISE EXCEPTION 'COUPON_INACTIVE: % is not valid now', v_code
            USING ERRCODE = 'check_violation';
    END IF;

    IF coalesce(NEW.subtotal_paise, 0) < v_coupon.min_order_paise THEN
        RAISE EXCEPTION 'COUPON_MIN_ORDER: % needs a subtotal of % paise, got %',
            v_code, v_coupon.min_order_paise, coalesce(NEW.subtotal_paise, 0)
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT count(*) INTO v_used
      FROM public.coupon_redemptions r
     WHERE r.coupon_id = v_coupon.id;

    IF v_coupon.max_redemptions IS NOT NULL AND v_used >= v_coupon.max_redemptions THEN
        RAISE EXCEPTION 'COUPON_FULLY_REDEEMED: % has reached its % redemptions', v_code, v_coupon.max_redemptions
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.customer_id IS NOT NULL THEN
        SELECT count(*) INTO v_used
          FROM public.coupon_redemptions r
         WHERE r.coupon_id = v_coupon.id AND r.user_id = NEW.customer_id;

        IF v_used >= v_coupon.per_user_limit THEN
            RAISE EXCEPTION 'COUPON_PER_USER_LIMIT: % may be used % time(s) per customer', v_code, v_coupon.per_user_limit
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_orders_coupon_guard ON public.orders;
CREATE TRIGGER trg_orders_coupon_guard
    BEFORE INSERT ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.trg_order_coupon_guard();

-- ─── 3. The record: what makes the next check real ─────────────────────────
CREATE OR REPLACE FUNCTION public.trg_order_coupon_record()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_code   TEXT := nullif(upper(trim(coalesce(NEW.coupon_code, ''))), '');
    v_coupon public.coupons%ROWTYPE;
BEGIN
    IF v_code IS NULL OR NEW.customer_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_coupon FROM public.coupons WHERE upper(code) = v_code;
    IF FOUND THEN
        INSERT INTO public.coupon_redemptions (coupon_id, user_id, order_id)
        VALUES (v_coupon.id, NEW.customer_id, NEW.id)
        ON CONFLICT (coupon_id, user_id, order_id) DO NOTHING;
    END IF;

    /* The global cap on the live path: `promotions.used_count` was checked by
       139 but never incremented by it. One increment per order, bounded at
       zero so a negative row cannot be used to reset a cap. */
    UPDATE public.promotions
       SET used_count = used_count + 1, updated_at = now()
     WHERE upper(code) = v_code
       AND used_count >= 0;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_orders_coupon_record ON public.orders;
CREATE TRIGGER trg_orders_coupon_record
    AFTER INSERT ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.trg_order_coupon_record();

COMMENT ON FUNCTION public.trg_order_coupon_guard() IS
    'Enforces coupons.per_user_limit / max_redemptions / min_order / window on every INSERT into orders, so no order path — RPC, edge function or future one — can bypass them.';
COMMENT ON FUNCTION public.sync_coupon_to_promotion(UUID) IS
    'Projects a coupon into promotions (the table the live checkout reads), so the rules an admin edits and the rules checkout enforces are the same row.';

COMMIT;
