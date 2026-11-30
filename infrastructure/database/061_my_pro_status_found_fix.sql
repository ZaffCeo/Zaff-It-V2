-- 061: my_pro_status customer_pro_active bug (CR round-1, PR #75)
-- FOUND after 'SELECT EXISTS (...) INTO v_had_customer' is ALWAYS true
-- (EXISTS assigns exactly one row), so every authenticated customer was
-- reported as an active Pro/VIP member. W4b shipped this; the new VIP
-- lounge reads the flag directly and would unlock perks for everyone.
-- Fix: derive customer_pro_active from the ACTIVE membership lookup.
-- (Superseded-below by 061b: composite v_row IS NOT NULL is FALSE when any
-- field is null — see 061b for the final form.)
create or replace function public.my_pro_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'auth'
as $function$
declare
    v_user_id uuid := auth.uid();
    v_row public.pro_memberships%rowtype;
    v_had_customer boolean;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;

    select * into v_row from public.pro_memberships
    where user_id = v_user_id and plan = 'customer' and status = 'active'
      and expires_at > now()
    limit 1;

    select exists (
        select 1 from public.pro_memberships
        where user_id = v_user_id and plan = 'customer'
    ) into v_had_customer;

    return jsonb_build_object(
        'customer_pro_active', v_row is not null,
        'expires_at', v_row.expires_at,
        'source', v_row.source,
        'intro_price_used', v_had_customer,
        'next_price_paise', case when v_had_customer then 9900 else 4900 end
    );
end;
$function$;

revoke all on function public.my_pro_status() from public, anon;
grant execute on function public.my_pro_status() to authenticated;
