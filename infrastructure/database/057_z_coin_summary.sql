-- 057: Z-Coin wallet summary RPC (Wave 17 — tiers + unlock celebrations)
-- SECURITY DEFINER but strictly self-scoped: reads ONLY auth.uid()'s ledger.
-- No p_user_id parameter => zero cross-user read surface.
create or replace function public.get_z_coin_summary()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user uuid := auth.uid();
  v_balance integer;
  v_lifetime integer;
  v_redeemed integer;
begin
  if v_user is null then
    raise exception 'get_z_coin_summary: authentication required';
  end if;

  -- Spendable balance (mirrors wallet_spendable: FIFO-expiry aware).
  select coalesce(sum(remaining_coins), 0)::integer into v_balance
  from public.wallet_ledger
  where user_id = v_user
    and source_type in ('earn', 'bonus', 'refund', 'topup')
    and (expires_at is null or expires_at > now());

  -- Lifetime EARNED drives tiers (redeeming must never demote a tier).
  select coalesce(sum(coins), 0)::integer into v_lifetime
  from public.wallet_ledger
  where user_id = v_user and coins > 0;

  select coalesce(sum(-coins), 0)::integer into v_redeemed
  from public.wallet_ledger
  where user_id = v_user and coins < 0;

  return jsonb_build_object(
    'balance', v_balance,
    'lifetime_earned', v_lifetime,
    'redeemed_total', v_redeemed
  );
end;
$function$;

revoke all on function public.get_z_coin_summary() from public, anon, authenticated;
grant execute on function public.get_z_coin_summary() to authenticated;
