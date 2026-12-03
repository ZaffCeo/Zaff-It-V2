-- ============================================================================
-- 068_welcome_campaign_order_trigger.sql
--
-- Moves the welcome-offer rule from the API edge down to the table.
--
-- 067 put the ledger, the two RPCs and the partial unique index in place. That
-- index is what makes "one welcome offer per customer, for life" true — but it
-- only fires if something writes the redemption row. Today that "something" is
-- `checkout-create-order`, which calls `redeem_welcome_offer` *after*
-- `create_checkout_order` has already placed the order.
--
-- The gap: Edge Functions are deployed separately from the database. If a
-- function version newer than this rule is not deployed — or is rolled back,
-- or an order is created by any path that does not call the RPC (an admin
-- tool, a migration, a manual insert, a future fulfilment flow) — the welcome
-- codes remain unlimited. A trigger cannot be bypassed that way: every insert
-- into `orders` passes through it, no matter who is inserting.
--
-- Why AFTER INSERT and not BEFORE
-- -------------------------------
-- `promo_redemptions.order_id` carries a foreign key to `orders(id)`. In a
-- BEFORE INSERT trigger the order row does not exist yet, so that FK can never
-- be satisfied and every welcome checkout fails with 23503. AFTER INSERT is the
-- only correct timing: the order row is visible inside the same transaction, so
-- the redemption joins it atomically. If the order insert rolls back, the
-- redemption rolls back with it; the ledger cannot drift.
--
-- Why the customer must be excluded from the "first order" count
-- -------------------------------------------------------------
-- In an AFTER INSERT trigger the new row is already in `orders`. Counting by
-- `customer_id` without `id <> new.id` always returns at least 1, so "first
-- order only" would refuse every legitimate first order. The count excludes the
-- row being inserted.
--
-- Interaction with the application
-- --------------------------------
-- `checkout-create-order` still calls `redeem_welcome_offer` after the order is
-- created. That call is now the *second* writer of the same logical fact, so it
-- must stay tolerant: `on conflict (campaign_id, customer_id) do nothing` and
-- the RPC's own `unique_violation` handling both reduce to a no-op here. The
-- function already treats a failed redemption as "log, do not throw" — the
-- customer's paid order must not be stranded over a ledger row.
--
-- A note on the conflict target
-- -----------------------------
-- The unique index backing this rule is *partial*:
--     (campaign_id, customer_id) WHERE campaign_id IS NOT NULL
-- A bare `on conflict (campaign_id, customer_id)` does not match a partial
-- index; Postgres raises 42P10 ("there is no unique or exclusion constraint
-- matching the ON CONFLICT specification"). The conflict target must repeat the
-- index predicate to be inferable. That check is why this file has the
-- `where campaign_id is not null` clause — without it, every welcome order
-- fails before it is written.
-- ============================================================================

create or replace function public.enforce_welcome_campaign()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign_id text;
  v_prior_orders int;
  v_prior_redemptions int;
begin
  -- Nothing to enforce for an order with no coupon.
  if new.coupon_code is null or length(trim(new.coupon_code)) = 0 then
    return new;
  end if;

  -- Only the three campaign codes are governed by this rule. Any other coupon
  -- (a first-order code, a store promotion, a manual override) passes straight
  -- through.
  select campaign_id into v_campaign_id
  from public.promo_campaign_codes
  where code = upper(trim(new.coupon_code));

  if v_campaign_id is null then
    return new;
  end if;

  -- Rule 1: the customer's first order. `new.id` is already visible in the
  -- table at AFTER INSERT, so it has to be excluded or this is always >= 1.
  select count(*) into v_prior_orders
  from public.orders
  where customer_id = new.customer_id
    and id <> new.id;

  if v_prior_orders > 0 then
    raise exception 'WELCOME_NOT_FIRST_ORDER: welcome offers are only for a customer''s first order'
      using errcode = 'P0001';
  end if;

  -- Rule 3: exactly one welcome offer, ever, across all three codes.
  select count(*) into v_prior_redemptions
  from public.promo_redemptions
  where campaign_id = v_campaign_id
    and customer_id = new.customer_id;

  if v_prior_redemptions > 0 then
    raise exception 'WELCOME_ALREADY_USED: this customer has already used a welcome offer'
      using errcode = 'P0001';
  end if;

  -- The order *is* the redemption. Recording the real discount (not 0) keeps
  -- the campaign ledger honest about what was given away. A concurrent order
  -- for the same customer that slipped past the count above lands on the
  -- partial unique index and is discarded by the conflict target instead of
  -- raising — the second order has already been accepted, and stranding it
  -- would be worse than a missing ledger row.
  insert into public.promo_redemptions (campaign_id, code, customer_id, order_id, discount_paise)
  values (
    v_campaign_id,
    upper(trim(new.coupon_code)),
    new.customer_id,
    new.id,
    greatest(coalesce(new.discount_paise, 0), 0)
  )
  on conflict (campaign_id, customer_id) where campaign_id is not null do nothing;

  return new;
end;
$$;

revoke all on function public.enforce_welcome_campaign() from public, anon, authenticated;

drop trigger if exists trg_enforce_welcome_campaign on public.orders;
create trigger trg_enforce_welcome_campaign
  after insert on public.orders
  for each row
  execute function public.enforce_welcome_campaign();

comment on function public.enforce_welcome_campaign() is
  'Rule: one welcome offer per customer, for life, first order only. Lives at the table so it does not depend on which Edge Function version is deployed.';
