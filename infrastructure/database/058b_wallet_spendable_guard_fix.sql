-- 058b: fix 058 — auth.uid() crashes when JWT claims lack a uuid 'sub'
-- (service_role tokens have no sub). Guard now parses 'sub' manually and
-- short-circuits for service_role before any uuid cast.
create or replace function public.wallet_spendable(p_user_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $function$
DECLARE
    v_claims TEXT;
    v_role TEXT;
    v_sub TEXT;
BEGIN
    v_claims := current_setting('request.jwt.claims', true);
    v_role := CASE
        WHEN v_claims IS NULL THEN ''
        ELSE COALESCE(v_claims::jsonb->>'role', '')
    END;

    IF v_claims IS NOT NULL AND v_role <> 'service_role' THEN
        v_sub := v_claims::jsonb->>'sub';
        IF v_sub IS NULL
           OR v_sub::uuid IS DISTINCT FROM p_user_id
           AND NOT COALESCE(public.is_admin(), false) THEN
            RAISE EXCEPTION 'wallet_spendable: not permitted for another user';
        END IF;
    END IF;

    RETURN COALESCE((
        SELECT SUM(remaining_coins)
        FROM public.wallet_ledger
        WHERE user_id = p_user_id
          AND source_type IN ('earn', 'bonus', 'refund', 'topup')
          AND (expires_at IS NULL OR expires_at > now())
    ), 0)::INTEGER;
END;
$function$;

REVOKE ALL ON FUNCTION public.wallet_spendable(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wallet_spendable(uuid) TO authenticated, service_role;
