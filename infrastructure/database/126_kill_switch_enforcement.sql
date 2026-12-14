-- ============================================================================
-- 126. KILL SWITCH ENFORCEMENT — payments.cod
-- ============================================================================
--
-- 125 gave us the switch: a table, a reader that respects zone precedence, a
-- writer only the service role can call. What it did not give us is anything that
-- *enforces* a flipped switch. A kill switch half-implemented in the client is a
-- suggestion: the app can hide the COD option, and a modified app — or the
-- Razorpay webhook replaying an old payload, or a stale cached screen — can still
-- post `payment_method: 'cod'` and receive cash the platform has just declared it
-- will not take.
--
-- So the last gate is the database, at the one moment that matters: the row that
-- becomes an order.
--
-- WHY A TRIGGER AND NOT A GUARD INSIDE THE RPCS
--
-- There are two order-creating paths today (`create_checkout_order` from the
-- checkout edge function, `place_order` from 124) and a third will exist the
-- moment multi-store checkout lands. A guard copy-pasted into each is a guard
-- missing from the next one. A BEFORE INSERT trigger sits under all of them, and
-- it cannot be bypassed by a caller that forgets to ask.
--
-- WHY IT ERRORS INSTEAD OF SILENTLY SWITCHING TO PREPAID
--
-- A customer who chose cash and is quietly charged online has been lied to by the
-- system. The order must fail loudly, and the app already refuses to show COD when
-- the flag is off — this is the backstop for every path that is not the app.
--
-- ABSENCE MEANS ON, as it does everywhere else in 125: a flag with no row leaves
-- checkout exactly as it is today.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_cod_payment_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
BEGIN
    IF lower(coalesce(NEW.payment_method, '')) = 'cod'
       AND NOT public.is_feature_enabled('payments.cod', NEW.service_zone_id) THEN
        RAISE EXCEPTION 'Cash on delivery is temporarily unavailable in this zone'
            USING ERRCODE = 'P0001',
                  HINT = 'The payments.cod switch is off for this zone; pay online or try later';
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_cod_payment_flag ON public.orders;
CREATE TRIGGER trg_guard_cod_payment_flag
    BEFORE INSERT ON public.orders
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_cod_payment_flag();

COMMENT ON FUNCTION public.guard_cod_payment_flag() IS
    'Refuses a COD order when the payments.cod feature flag is off. Absence of the flag means on (125).';

REVOKE ALL ON FUNCTION public.guard_cod_payment_flag() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- AUDIT — "every change is audited" was a comment in 125, not code
-- ============================================================================
--
-- 125's header promises "Every change is audited. A kill switch flipped at 9pm
-- during a festival rush has to be explainable the next morning." The writer
-- (`set_zone_feature_flag`) only upserts. Nothing recorded WHO flipped WHAT, or
-- why — so the promise was a sentence, and flipping a switch from the SQL editor
-- left no trace at all.
--
-- An AFTER trigger rather than a call inside the writer, for the same reason the
-- COD guard is a trigger: the writer is not the only way in. A founder with the SQL
-- editor, a migration, or a future admin endpoint all end at this table, and all of
-- them should be explainable by the same row in `audit_logs`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_feature_flag_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
    v_old JSONB;
    v_new JSONB;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        v_old := jsonb_build_object('enabled', OLD.enabled, 'note', OLD.note, 'zone_id', OLD.zone_id);
    END IF;
    v_new := jsonb_build_object(
        'enabled', NEW.enabled,
        'note', NEW.note,
        'zone_id', NEW.zone_id,
        'flag', NEW.flag
    );

    /* No-op updates (same enabled, same note) are noise, not audit. */
    IF TG_OP = 'UPDATE' AND OLD.enabled IS NOT DISTINCT FROM NEW.enabled
       AND OLD.note IS NOT DISTINCT FROM NEW.note THEN
        RETURN NEW;
    END IF;

    PERFORM public.record_audit_log(
        COALESCE(auth.uid(), NEW.updated_by),
        'admin',
        CASE WHEN TG_OP = 'INSERT' THEN 'feature_flag.set' ELSE 'feature_flag.changed' END,
        'zone_feature_flags',
        NEW.id,
        v_old,
        v_new,
        jsonb_build_object('scope', CASE WHEN NEW.zone_id IS NULL THEN 'platform' ELSE 'zone' END)
    );
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_audit_feature_flag_change ON public.zone_feature_flags;
CREATE TRIGGER trg_audit_feature_flag_change
    AFTER INSERT OR UPDATE ON public.zone_feature_flags
    FOR EACH ROW
    EXECUTE FUNCTION public.audit_feature_flag_change();

REVOKE ALL ON FUNCTION public.audit_feature_flag_change() FROM PUBLIC, anon, authenticated;
