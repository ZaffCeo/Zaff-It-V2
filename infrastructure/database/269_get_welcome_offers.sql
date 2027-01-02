-- 269 — welcome offers as data, readable by anon clients
--
-- The slider must read discount, threshold and benefit from
-- promo_campaign_codes / promotions rather than from a baked-in constant.
-- promotions is authenticated-only, so the client cannot join it directly;
-- this SECURITY DEFINER RPC exposes exactly the fields the slider needs.
--
-- Idempotent.
BEGIN;

create or replace function public.get_welcome_offers()
returns table (
  code text,
  benefit_kind text,
  coin_reward text,
  coin_flat_paise integer,
  coin_bps integer,
  coin_cap_paise integer,
  is_active boolean,
  min_order_paise integer,
  campaign_active boolean,
  campaign_ends_at timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select
    c.code,
    c.benefit_kind,
    c.coin_reward,
    c.coin_flat_paise,
    c.coin_bps,
    c.coin_cap_paise,
    c.is_active,
    coalesce(p.min_order_paise, 0) as min_order_paise,
    (camp.is_active and (camp.ends_at is null or camp.ends_at > now())) as campaign_active,
    camp.ends_at as campaign_ends_at
  from public.promo_campaign_codes c
  join public.promo_campaigns camp on camp.id = c.campaign_id
  left join public.promotions p on upper(p.code) = c.code
  where camp.id = 'WELCOME_FIRST_ORDER'
    and c.is_active
    and camp.is_active
    and (camp.ends_at is null or camp.ends_at > now());
$$;

comment on function public.get_welcome_offers() is
  'Welcome offer rows (discount/threshold/benefit) for the home slider. Reads promo_campaign_codes + promotions under SECURITY DEFINER so anon clients can render live values.';

revoke all on function public.get_welcome_offers() from public;
grant execute on function public.get_welcome_offers() to anon, authenticated, service_role;

COMMIT;
