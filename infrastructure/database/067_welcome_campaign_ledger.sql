-- ============================================================================
-- 067_welcome_campaign_ledger.sql
--
-- Makes the founder's welcome-offer rules enforceable:
--
--   1. Only for a customer's FIRST order.
--   2. Brand new customers only.
--   3. ONE welcome offer per customer, for life — of the three codes
--      (WELCOME30 / WELCOME50 / WELCOMEFREE) exactly one may ever be redeemed.
--   4. One redemption per code per order, and no stacking.
--   5. The campaign can be switched off.
--
-- Why a new table is needed
-- -------------------------
-- `promotions` (001) carries `usage_limit` + `used_count` — a budget for the
-- code as a whole — but nothing per customer. `coupons` (009) does have
-- `per_user_limit`, but it is per *code*, so three codes give a customer three
-- redemptions, and the welcome offers are priced through `promotions`, not
-- `coupons`, so that ledger is never written for them at all.
--
-- Neither table can answer "has this customer already taken any welcome offer?".
-- That is the question rule 3 is made of, so it gets its own ledger.
--
-- The ledger is keyed on `campaign_id` rather than on the code on purpose: the
-- rule is about the campaign, and putting it on the code is exactly the mistake
-- that lets a customer collect all three.
--
-- Idempotent.
-- ============================================================================

-- 1. Campaign definition -----------------------------------------------------
create table if not exists public.promo_campaigns (
  id text primary key,
  title text not null,
  description text,
  -- One redemption per customer across every code in the campaign.
  one_per_customer boolean not null default true,
  -- Optional global budget across all codes. Null = unlimited.
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  is_active boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

alter table public.promo_campaigns enable row level security;

-- Customers may see that a campaign exists (the slider needs to know whether to
-- show at all); they may not write it.
drop policy if exists "promo_campaigns_read_active" on public.promo_campaigns;
create policy "promo_campaigns_read_active"
  on public.promo_campaigns for select
  to anon, authenticated
  using (is_active and (ends_at is null or ends_at > now()));

drop policy if exists "promo_campaigns_admin_all" on public.promo_campaigns;
create policy "promo_campaigns_admin_all"
  on public.promo_campaigns for all
  to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 2. Which codes belong to which campaign ------------------------------------
create table if not exists public.promo_campaign_codes (
  campaign_id text not null references public.promo_campaigns(id) on delete cascade,
  -- Stored upper-cased so lookups never depend on how a code was typed. The
  -- CHECK enforces that at the column rather than trusting every writer.
  code text not null check (code = upper(trim(code))),
  primary key (campaign_id, code)
);

alter table public.promo_campaign_codes enable row level security;

drop policy if exists "promo_campaign_codes_read" on public.promo_campaign_codes;
create policy "promo_campaign_codes_read"
  on public.promo_campaign_codes for select
  to anon, authenticated
  using (true);

drop policy if exists "promo_campaign_codes_admin" on public.promo_campaign_codes;
create policy "promo_campaign_codes_admin"
  on public.promo_campaign_codes for all
  to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 3. Redemption ledger -------------------------------------------------------
create table if not exists public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  campaign_id text not null references public.promo_campaigns(id) on delete restrict,
  code text not null,
  customer_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  discount_paise integer not null default 0 check (discount_paise >= 0),
  redeemed_at timestamptz not null default now()
);

-- The rule, as an index.
--
-- "One welcome offer per customer, ever" is not a policy that the application
-- remembers to check — it is a constraint the database refuses to violate. Two
-- concurrent checkouts racing on the last eligible redemption both try to insert
-- here and exactly one succeeds, which no amount of application-level checking
-- can guarantee.
create unique index if not exists promo_redemptions_one_per_customer_campaign
  on public.promo_redemptions (campaign_id, customer_id)
  where campaign_id is not null;

create index if not exists promo_redemptions_customer_idx
  on public.promo_redemptions (customer_id, redeemed_at desc);

create index if not exists promo_redemptions_order_idx
  on public.promo_redemptions (order_id);

alter table public.promo_redemptions enable row level security;

-- A customer may read their own redemption history (so the app can explain why
-- an offer is no longer available). Nobody writes it from the client.
drop policy if exists "promo_redemptions_read_own" on public.promo_redemptions;
create policy "promo_redemptions_read_own"
  on public.promo_redemptions for select
  to authenticated
  using (customer_id = auth.uid());

drop policy if exists "promo_redemptions_admin_all" on public.promo_redemptions;
create policy "promo_redemptions_admin_all"
  on public.promo_redemptions for all
  to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 4. Seed the welcome campaign ----------------------------------------------
insert into public.promo_campaigns (id, title, description, one_per_customer, is_active)
values (
  'WELCOME_FIRST_ORDER',
  'Welcome — first order',
  'One of WELCOME30 / WELCOME50 / WELCOMEFREE, first order only, one per customer for life.',
  true,
  true
)
on conflict (id) do nothing;

insert into public.promo_campaign_codes (campaign_id, code)
values
  ('WELCOME_FIRST_ORDER', 'WELCOME30'),
  ('WELCOME_FIRST_ORDER', 'WELCOME50'),
  ('WELCOME_FIRST_ORDER', 'WELCOMEFREE')
on conflict do nothing;

-- 5. Eligibility, as one call -----------------------------------------------
--
-- `cart-preview` needs a yes/no, and it needs it to be the SAME yes/no the
-- order write will enforce. Putting it in a function means the rule lives in
-- one place instead of being restated in every caller.
create or replace function public.welcome_offer_eligible(p_customer uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign public.promo_campaigns%ROWTYPE;
  v_has_orders boolean;
  v_already_redeemed boolean;
begin
  if p_customer is null then
    return jsonb_build_object('eligible', false, 'reason', 'no_customer');
  end if;

  select * into v_campaign
  from public.promo_campaigns
  where id = 'WELCOME_FIRST_ORDER';

  if not found or not v_campaign.is_active
     or (v_campaign.ends_at is not null and v_campaign.ends_at <= now()) then
    return jsonb_build_object('eligible', false, 'reason', 'campaign_inactive');
  end if;

  select exists (
    select 1 from public.orders where customer_id = p_customer
  ) into v_has_orders;

  if v_has_orders then
    return jsonb_build_object('eligible', false, 'reason', 'not_first_order');
  end if;

  select exists (
    select 1 from public.promo_redemptions
    where campaign_id = v_campaign.id and customer_id = p_customer
  ) into v_already_redeemed;

  if v_already_redeemed then
    return jsonb_build_object('eligible', false, 'reason', 'already_redeemed');
  end if;

  return jsonb_build_object('eligible', true, 'campaign_id', v_campaign.id);
end;
$$;

revoke all on function public.welcome_offer_eligible(uuid) from public, anon;
grant execute on function public.welcome_offer_eligible(uuid) to authenticated, service_role;

-- 6. Record a redemption -----------------------------------------------------
--
-- Called by checkout when an order is written with a welcome code. Returns the
-- inserted row, or raises when the customer has already used the campaign —
-- which is the concurrency-safe half of rule 3.
create or replace function public.redeem_welcome_offer(
  p_customer uuid,
  p_code text,
  p_order_id uuid,
  p_discount_paise integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign_id text;
  v_row public.promo_redemptions%ROWTYPE;
begin
  select campaign_id into v_campaign_id
  from public.promo_campaign_codes
  where upper(code) = upper(trim(p_code));

  if v_campaign_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_a_campaign_code');
  end if;

  begin
    insert into public.promo_redemptions (campaign_id, code, customer_id, order_id, discount_paise)
    values (v_campaign_id, upper(trim(p_code)), p_customer, p_order_id, greatest(0, p_discount_paise))
    returning * into v_row;
  exception
    when unique_violation then
      -- Already used one. This is the race the unique index exists for.
      return jsonb_build_object('ok', false, 'reason', 'already_redeemed');
  end;

  return jsonb_build_object(
    'ok', true,
    'redemption_id', v_row.id,
    'campaign_id', v_row.campaign_id,
    'code', v_row.code
  );
end;
$$;

revoke all on function public.redeem_welcome_offer(uuid, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.redeem_welcome_offer(uuid, text, uuid, integer) to service_role;

comment on table public.promo_redemptions is
  'One row per customer per promo campaign. The partial unique index is the enforcement of "one welcome offer per customer for life" — not application code.';
