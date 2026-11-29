-- 047: profile name-change UX fix
-- (a) update_my_profile_name: clearer cooldown error — shows the exact
--     next-change DATE instead of remaining days (same signature: in-place
--     replace, no overload risk).
-- (b) Companion screen fix (AccountComplianceScreen): modal banner now computes
--     nameNextAt = last_name_change_at + 30 days (the old code displayed the
--     PAST last-change date, making the working cooldown look broken).
-- (c) One-time test-data fix (applied via execute_query, not this migration):
--     QA Customer Three (a2dab6ab-...) counter reset to 0 — it was the founder's
--     blocked test account. Guard: only rows with full_name LIKE 'QA %'.

CREATE OR REPLACE FUNCTION public.update_my_profile_name(p_full_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_user        UUID := auth.uid();
    v_name        TEXT := trim(coalesce(p_full_name, ''));
    v_count       INTEGER;
    v_last        TIMESTAMPTZ;
    v_days_since  DOUBLE PRECISION;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
        RAISE EXCEPTION 'Naam 2-60 characters ka hona chahiye';
    END IF;

    SELECT name_change_count, last_name_change_at
    INTO v_count, v_last
    FROM public.profiles WHERE id = v_user;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found';
    END IF;

    IF v_count >= 2 THEN
        v_days_since := EXTRACT(EPOCH FROM (now() - v_last)) / 86400.0;
        IF v_days_since < 30 THEN
            RAISE EXCEPTION 'Naam change limit reached — agla naam change % ke baad possible hai (30-day rule)',
                to_char(v_last + INTERVAL '30 days', 'DD Mon YYYY');
        END IF;
    END IF;

    UPDATE public.profiles
    SET full_name = v_name,
        name_change_count = v_count + 1,
        last_name_change_at = now(),
        updated_at = now()
    WHERE id = v_user;

    PERFORM public.record_audit_log(
        v_user, 'customer', 'profile_name_changed', 'profiles', v_user,
        NULL, jsonb_build_object('new_name', v_name, 'changes_used', v_count + 1)
    );

    RETURN jsonb_build_object(
        'ok', true,
        'full_name', v_name,
        'changes_used', v_count + 1,
        'changes_remaining', GREATEST(0, 2 - (v_count + 1)),
        'next_change_at', CASE WHEN (v_count + 1) >= 2 THEN (now() + INTERVAL '30 days') ELSE NULL END
    );
END;
$function$;
