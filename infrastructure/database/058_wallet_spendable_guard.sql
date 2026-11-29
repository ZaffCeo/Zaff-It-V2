-- 058: wallet_spendable cross-user read guard (security audit W18)
-- WAS: granted to authenticated with NO ownership check — any logged-in user
-- could read ANY user's spendable balance by uuid. Now: self, admin,
-- service_role, or claims-less SECURITY DEFINER internal context (pg_cron
-- expiry sweep / definer chain) only.
--
-- SUPERSEDED-BY: 058b (auth.uid() crashed on service_role claims without a
-- uuid 'sub'; 058b parses 'sub' manually and short-circuits service_role).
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
BEGIN
    v_claims := current_setting('request.jwt.claims', true);
    v_role := CASE
        WHEN v_claims IS NULL THEN ''
        ELSE COALESCE(v_claims::jsonb->>'role', '')
    END;

    IF p_user_id IS DISTINCT FROM auth.uid()
       AND NOT COALESCE(public.is_admin(), false)
       AND v_role <> 'service_role'
       AND v_claims IS NOT NULL THEN
        RAISE EXCEPTION 'wallet_spendable: not permitted for another user';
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
