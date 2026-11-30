-- 061b: my_pro_status — composite 'v_row IS NOT NULL' is FALSE when ANY field
-- is null (Postgres row-null semantics; payment_ref etc. are nullable), so 061
-- still under-reported membership. Capture FOUND IMMEDIATELY after the active
-- lookup (the W4b bug was only that the EXISTS query overwrote FOUND before
-- the return block read it).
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
    v_active boolean := false;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;

    select * into v_row from public.pro_memberships
    where user_id = v_user_id and plan = 'customer' and status = 'active'
      and expires_at > now()
    limit 1;
    v_active := found;

    select exists (
        select 1 from public.pro_memberships
        where user_id = v_user_id and plan = 'customer'
    ) into v_had_customer;

    return jsonb_build_object(
        'customer_pro_active', v_active,
        'expires_at', case when v_active then v_row.expires_at end,
        'source', case when v_active then v_row.source end,
        'intro_price_used', v_had_customer,
        'next_price_paise', case when v_had_customer then 9900 else 4900 end
    );
end;
$function$;

revoke all on function public.my_pro_status() from public, anon;
grant execute on function public.my_pro_status() to authenticated;
