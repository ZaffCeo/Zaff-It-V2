-- ============================================================================
-- 137 · Seller plans, the 14-day trial, and the limits a plan actually buys
--
-- ── WHAT THE FOUNDER ASKED FOR ─────────────────────────────────────────────
-- "Seller registration and 14 days free trial and plan section wagera catalogue
--  etc sab banao."
--
-- Registration already exists (`register_as_merchant`, 037 → the merchant
-- registration screen). What did not exist is everything after it: a plan a
-- seller can be on, a trial that starts without a card, a place to see the price
-- ladder, and a reason for the ladder to mean anything.
--
-- ── THE FOUR DECISIONS THIS FILE ENCODES ───────────────────────────────────
--   1. **A trial is a subscription row, not a flag.** `status = 'trialing'`,
--      plan `pro`, fourteen days, priced at zero. Everything that asks "is this
--      store on a plan" keeps asking one function, so the commission rule, the
--      limits and the console cannot disagree about it.
--   2. **A trial is free of commission.** ₹0 per order for the fourteen days —
--      that is the whole sell. It is also why the trial cannot be restarted:
--      one row per store, forever.
--   3. **Limits are enforced where items are created**, in one trigger, so the
--      "30 SKUs" on the price card is a number and not a slogan. Categories are
--      shown, not blocked — blocking them would freeze the one live seller
--      (ten items, six categories) out of its own catalogue.
--   4. **Nobody is charged from this file.** A paid plan arrives as a *request*
--      (`request_seller_plan`) that an admin activates after the money is
--      received, because Razorpay Autopay mandates need a live key and a
--      backend this build does not have. Pretending otherwise would be a
--      checkout button that collects nothing.
--
-- ROLLBACK
--   drop trigger if exists trg_store_products_plan_limit on public.store_products;
--   drop function if exists public.trg_store_products_plan_limit();
--   drop function if exists public.activate_seller_plan(uuid, integer);
--   drop function if exists public.request_seller_plan(uuid, text, integer);
--   drop function if exists public.start_seller_trial(uuid);
--   drop function if exists public.store_plan_state(uuid);
--   drop function if exists public.seller_sku_limit(uuid);
--   drop table if exists public.seller_plan_requests;
--   drop table if exists public.seller_subscriptions;
--   drop table if exists public.subscription_terms;
--   drop table if exists public.subscription_plans;
--   -- then re-run 134 for store_has_paid_plan()
-- ============================================================================

set timezone = 'UTC';

-- 1. The ladder --------------------------------------------------------------
create table if not exists public.subscription_plans (
  key            TEXT PRIMARY KEY CHECK (key IN ('starter', 'growth', 'pro', 'elite')),
  name           TEXT NOT NULL,
  tagline        TEXT NOT NULL,
  monthly_paise  INTEGER NOT NULL CHECK (monthly_paise > 0),
  sku_limit      INTEGER CHECK (sku_limit IS NULL OR sku_limit > 0),   -- NULL = unlimited
  category_limit INTEGER CHECK (category_limit IS NULL OR category_limit > 0),
  eta_days       INTEGER NOT NULL CHECK (eta_days BETWEEN 0 AND 7),
  ads_budget_paise INTEGER NOT NULL DEFAULT 0 CHECK (ads_budget_paise >= 0),
  sponsored_tiles  INTEGER NOT NULL DEFAULT 0 CHECK (sponsored_tiles >= 0),
  sort_order     INTEGER NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT true
);

insert into public.subscription_plans
  (key, name, tagline, monthly_paise, sku_limit, category_limit, eta_days, ads_budget_paise, sponsored_tiles, sort_order)
values
  ('starter', 'Starter', 'Dukaan online, 30 items',        19900,   30, 1,    3,      0, 0, 1),
  ('growth',  'Growth',  'Zyada items, do category',        39900,  150, 2,    2,  20000, 0, 2),
  ('pro',     'Pro',     'Roz ek sponsored tile',           64900,  500, 4,    1,  60000, 1, 3),
  ('elite',   'Elite',   'Unlimited, hero banner',          99900, null, null, 0, 150000, 3, 4)
on conflict (key) do update
  set name = excluded.name,
      tagline = excluded.tagline,
      monthly_paise = excluded.monthly_paise,
      sku_limit = excluded.sku_limit,
      category_limit = excluded.category_limit,
      eta_days = excluded.eta_days,
      ads_budget_paise = excluded.ads_budget_paise,
      sponsored_tiles = excluded.sponsored_tiles,
      sort_order = excluded.sort_order;

create table if not exists public.subscription_terms (
  plan_key   TEXT NOT NULL REFERENCES public.subscription_plans(key) ON DELETE CASCADE,
  months     INTEGER NOT NULL CHECK (months IN (1, 3, 6, 12)),
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  PRIMARY KEY (plan_key, months)
);

-- Prices are ex-GST (docs/product/seller-subscriptions.md §13). The 12-month
-- column is two months free on Starter/Growth/Pro and slightly more on Elite —
-- the founder's ladder, unchanged.
insert into public.subscription_terms (plan_key, months, price_paise) values
  ('starter', 1,  19900), ('starter', 3,  54900), ('starter', 6, 104900), ('starter', 12, 189900),
  ('growth',  1,  39900), ('growth',  3, 109900), ('growth',  6, 209900), ('growth',  12, 379900),
  ('pro',     1,  64900), ('pro',     3, 179900), ('pro',     6, 339900), ('pro',     12, 619900),
  ('elite',   1,  99900), ('elite',   3, 274900), ('elite',   6, 519900), ('elite',   12, 949900)
on conflict (plan_key, months) do update set price_paise = excluded.price_paise;

alter table public.subscription_plans enable row level security;
alter table public.subscription_terms enable row level security;

drop policy if exists subscription_plans_read on public.subscription_plans;
create policy subscription_plans_read on public.subscription_plans
  for select to anon, authenticated using (true);

drop policy if exists subscription_terms_read on public.subscription_terms;
create policy subscription_terms_read on public.subscription_terms
  for select to anon, authenticated using (true);

revoke all on table public.subscription_plans from anon, authenticated;
revoke all on table public.subscription_terms from anon, authenticated;
grant select on table public.subscription_plans to anon, authenticated;
grant select on table public.subscription_terms to anon, authenticated;

-- 2. The subscription itself -------------------------------------------------
create table if not exists public.seller_subscriptions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id       UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  plan_key       TEXT NOT NULL REFERENCES public.subscription_plans(key),
  status         TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'expired', 'cancelled')),
  term_months    INTEGER NOT NULL DEFAULT 1 CHECK (term_months BETWEEN 1 AND 12),
  starts_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at        TIMESTAMPTZ NOT NULL,
  price_paise    INTEGER NOT NULL DEFAULT 0 CHECK (price_paise >= 0),   -- ex-GST
  gst_paise      INTEGER NOT NULL DEFAULT 0 CHECK (gst_paise >= 0),
  total_paise    INTEGER NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  is_trial       BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT seller_subscription_window CHECK (ends_at > starts_at),
  /* One trial per shop, ever. Not per year, not per plan: a second trial is the
     same as a free plan, and the commission track has to stay the default. */
  CONSTRAINT seller_one_trial_per_store EXCLUDE USING btree (store_id WITH =) WHERE (is_trial)
);

create index if not exists idx_seller_subscriptions_store
  on public.seller_subscriptions (store_id, status, ends_at desc);

comment on table public.seller_subscriptions is
  'A shop on a plan. A trial is a row with status trialing, plan pro, price 0 — so every reader asks one question and gets one answer. 0% commission while either is live (134).';

alter table public.seller_subscriptions enable row level security;

drop policy if exists seller_subscriptions_owner_read on public.seller_subscriptions;
create policy seller_subscriptions_owner_read on public.seller_subscriptions
  for select to authenticated
  using (
    exists (
      select 1 from public.stores s
      join public.merchants m on m.id = s.merchant_id
      where s.id = seller_subscriptions.store_id and m.owner_user_id = auth.uid()
    )
    or public.is_admin()
  );

revoke all on table public.seller_subscriptions from anon, authenticated;
grant select on table public.seller_subscriptions to authenticated;

-- 3. Paid plans arrive as requests -------------------------------------------
create table if not exists public.seller_plan_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id     UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  plan_key     TEXT NOT NULL REFERENCES public.subscription_plans(key),
  term_months  INTEGER NOT NULL CHECK (term_months IN (1, 3, 6, 12)),
  status       TEXT NOT NULL DEFAULT 'requested'
               CHECK (status IN ('requested', 'activated', 'rejected', 'cancelled')),
  note         TEXT,
  requested_by UUID REFERENCES auth.users(id),
  handled_by   UUID REFERENCES auth.users(id),
  handled_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

create index if not exists idx_seller_plan_requests_status
  on public.seller_plan_requests (status, created_at desc);

alter table public.seller_plan_requests enable row level security;

drop policy if exists seller_plan_requests_owner_read on public.seller_plan_requests;
create policy seller_plan_requests_owner_read on public.seller_plan_requests
  for select to authenticated
  using (
    exists (
      select 1 from public.stores s
      join public.merchants m on m.id = s.merchant_id
      where s.id = seller_plan_requests.store_id and m.owner_user_id = auth.uid()
    )
    or public.is_admin()
  );

revoke all on table public.seller_plan_requests from anon, authenticated;
grant select on table public.seller_plan_requests to authenticated;

-- 4. One question, one answer: is this store on a plan right now? -------------
-- 134 asked this against a table that did not exist yet and answered "no" from a
-- `to_regclass` guard. The table exists now, so the real body replaces it — and
-- it counts a trial, because a trial that charged commission would be a lie.
create or replace function public.store_has_paid_plan(p_store_id UUID)
returns BOOLEAN
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.seller_subscriptions ss
    where ss.store_id = p_store_id
      and ss.status in ('active', 'trialing')
      and now() >= ss.starts_at
      and now() < ss.ends_at
  );
$$;

create or replace function public.seller_plan_now(p_store_id UUID)
returns SETOF public.seller_subscriptions
language sql
stable
security definer
set search_path = public
as $$
  select ss.* from public.seller_subscriptions ss
  where ss.store_id = p_store_id
    and ss.status in ('active', 'trialing')
    and now() >= ss.starts_at
    and now() < ss.ends_at
  order by ss.is_trial asc, ss.ends_at desc
  limit 1;
$$;

/* The free track's ceiling. A shop that has not bought anything may still list
   30 items — more than any shop in Makrana has today — and pays 5% when it sells.
   The plan's value is the commission dropping to zero plus the extras. */
create or replace function public.seller_free_sku_limit()
returns INTEGER
language sql
immutable
as $$ select 30 $$;

/* The house shop is not a subscriber.
 *
 * `135_demo_sellers_out.sql` turns `zaff-fresh-godown` into the platform's own
 * dark store (`stores.is_house`), which nobody invoices. The cap below is a
 * billing rule for merchants, so a house store returns the same unlimited
 * sentinel Elite uses (a NULL `sku_limit`). Without this branch the platform's
 * own shelf is capped at thirty items by a subscription table it has no row in,
 * which is why 163 could never apply.
 *
 * The branch goes through `store_is_house()` (135), the one definition of "this is
 * our shop". 194 re-applies this body for databases where 137 has already run;
 * `seller-sku-limit-house.test.ts` asserts the two copies agree.
 */
create or replace function public.seller_sku_limit(p_store_id UUID)
returns INTEGER
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan public.seller_subscriptions%rowtype;
  v_limit INTEGER;
begin
  if public.store_is_house(p_store_id) then
    return 1000000;   -- the house shelf: unbilled, so uncapped
  end if;

  select * into v_plan from public.seller_plan_now(p_store_id);
  if not found or v_plan.id is null then
    return public.seller_free_sku_limit();
  end if;

  select p.sku_limit into v_limit from public.subscription_plans p where p.key = v_plan.plan_key;
  return coalesce(v_limit, 1000000);   -- NULL on Elite = effectively unlimited
end;
$$;

-- 5. Start the trial ---------------------------------------------------------
create or replace function public.start_seller_trial(p_store_id UUID)
returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user    UUID := auth.uid();
  v_store   public.stores%rowtype;
  v_existing public.seller_subscriptions%rowtype;
  v_row     public.seller_subscriptions%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  select * into v_store from public.stores s where s.id = p_store_id;
  if not found then
    raise exception 'store_not_found';
  end if;

  if not exists (
    select 1 from public.merchants m
    where m.id = v_store.merchant_id and m.owner_user_id = v_user
  ) and not public.is_admin() then
    raise exception 'not_your_store';
  end if;

  select * into v_existing from public.seller_subscriptions ss
  where ss.store_id = p_store_id
    and ss.status in ('active', 'trialing')
    and now() < ss.ends_at
  limit 1;

  if found then
    raise exception 'already_on_plan: this shop is on % until %', v_existing.plan_key, v_existing.ends_at;
  end if;

  if exists (select 1 from public.seller_subscriptions ss where ss.store_id = p_store_id and ss.is_trial) then
    raise exception 'trial_already_used';
  end if;

  /* Pro for fourteen days, so the seller tastes the plan they will be asked to
     buy rather than the smallest one. Commission is 0% while it runs. */
  insert into public.seller_subscriptions (
    store_id, plan_key, status, term_months, starts_at, ends_at,
    price_paise, gst_paise, total_paise, is_trial
  ) values (
    p_store_id, 'pro', 'trialing', 1, now(), now() + interval '14 days',
    0, 0, 0, true
  )
  returning * into v_row;

  perform public.record_audit_log(
    v_user, 'merchant', 'seller_trial_started', 'stores', p_store_id,
    null, jsonb_build_object('plan', 'pro', 'ends_at', v_row.ends_at)
  );

  return jsonb_build_object(
    'ok', true,
    'plan_key', v_row.plan_key,
    'status', v_row.status,
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at,
    'days', 14
  );
end;
$$;

-- 6. Ask for a paid plan (the interim checkout) ------------------------------
create or replace function public.request_seller_plan(
  p_store_id   UUID,
  p_plan_key   TEXT,
  p_term_months INTEGER,
  p_note       TEXT DEFAULT NULL
) returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user  UUID := auth.uid();
  v_store public.stores%rowtype;
  v_term  public.subscription_terms%rowtype;
  v_req   public.seller_plan_requests%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  select * into v_store from public.stores s where s.id = p_store_id;
  if not found then
    raise exception 'store_not_found';
  end if;

  if not exists (
    select 1 from public.merchants m
    where m.id = v_store.merchant_id and m.owner_user_id = v_user
  ) and not public.is_admin() then
    raise exception 'not_your_store';
  end if;

  select * into v_term from public.subscription_terms t
  where t.plan_key = p_plan_key and t.months = p_term_months;
  if not found then
    raise exception 'unknown_plan_term: % for % months', p_plan_key, p_term_months;
  end if;

  if exists (
    select 1 from public.seller_plan_requests r
    where r.store_id = p_store_id and r.status = 'requested'
      and r.plan_key = p_plan_key and r.term_months = p_term_months
  ) then
    raise exception 'already_requested';
  end if;

  insert into public.seller_plan_requests (store_id, plan_key, term_months, note, requested_by)
  values (p_store_id, p_plan_key, p_term_months, p_note, v_user)
  returning * into v_req;

  return jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'plan_key', p_plan_key,
    'months', p_term_months,
    'price_paise', v_term.price_paise,
    'gst_paise', round(v_term.price_paise::numeric * 0.18)::integer,
    'total_paise', v_term.price_paise + round(v_term.price_paise::numeric * 0.18)::integer
  );
end;
$$;

-- 7. Admin activates it after the money arrives ------------------------------
create or replace function public.activate_seller_plan(p_request_id UUID, p_price_paise INTEGER DEFAULT NULL)
returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_req   public.seller_plan_requests%rowtype;
  v_term  public.subscription_terms%rowtype;
  v_price INTEGER;
  v_gst   INTEGER;
  v_sub   public.seller_subscriptions%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select * into v_req from public.seller_plan_requests r where r.id = p_request_id for update;
  if not found then
    raise exception 'request_not_found';
  end if;
  if v_req.status <> 'requested' then
    raise exception 'request_already_%', v_req.status;
  end if;

  select * into v_term from public.subscription_terms t
  where t.plan_key = v_req.plan_key and t.months = v_req.term_months;

  v_price := coalesce(p_price_paise, v_term.price_paise);
  v_gst   := round(v_price::numeric * 0.18)::integer;

  /* A live trial is replaced, not stacked: the seller paid for a plan, so it
     starts now and the remaining trial days are gone (they were free). */
  update public.seller_subscriptions
  set status = 'cancelled', ends_at = least(ends_at, now())
  where store_id = v_req.store_id and status in ('trialing', 'active') and now() < ends_at;

  insert into public.seller_subscriptions (
    store_id, plan_key, status, term_months, starts_at, ends_at,
    price_paise, gst_paise, total_paise, is_trial
  ) values (
    v_req.store_id, v_req.plan_key, 'active', v_req.term_months, now(),
    now() + (v_req.term_months || ' months')::interval,
    v_price, v_gst, v_price + v_gst, false
  )
  returning * into v_sub;

  update public.seller_plan_requests
  set status = 'activated', handled_by = auth.uid(), handled_at = now()
  where id = p_request_id;

  perform public.record_audit_log(
    auth.uid(), 'admin', 'seller_plan_activated', 'seller_subscriptions', v_sub.id,
    null,
    jsonb_build_object('store_id', v_req.store_id, 'plan', v_req.plan_key,
                       'months', v_req.term_months, 'total_paise', v_sub.total_paise)
  );

  return jsonb_build_object(
    'ok', true,
    'subscription_id', v_sub.id,
    'plan_key', v_sub.plan_key,
    'ends_at', v_sub.ends_at,
    'total_paise', v_sub.total_paise
  );
end;
$$;

-- 8. What the seller's screen shows ------------------------------------------
create or replace function public.store_plan_state(p_store_id UUID)
returns JSONB
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_sub      public.seller_subscriptions%rowtype;
  v_plan     public.subscription_plans%rowtype;
  v_sku_used INTEGER;
  v_plans    JSONB;
  v_trial_used BOOLEAN;
  v_pending  JSONB;
begin
  select * into v_sub from public.seller_plan_now(p_store_id);
  if found then
    select * into v_plan from public.subscription_plans p where p.key = v_sub.plan_key;
  end if;

  select count(*) into v_sku_used from public.store_products sp where sp.store_id = p_store_id;

  select exists (
    select 1 from public.seller_subscriptions ss where ss.store_id = p_store_id and ss.is_trial
  ) into v_trial_used;

  select coalesce(jsonb_agg(jsonb_build_object(
    'key', p.key,
    'name', p.name,
    'tagline', p.tagline,
    'monthly_paise', p.monthly_paise,
    'sku_limit', p.sku_limit,
    'category_limit', p.category_limit,
    'eta_days', p.eta_days,
    'ads_budget_paise', p.ads_budget_paise,
    'sponsored_tiles', p.sponsored_tiles,
    'terms', (
      select coalesce(jsonb_agg(jsonb_build_object('months', t.months, 'price_paise', t.price_paise) order by t.months), '[]'::jsonb)
      from public.subscription_terms t where t.plan_key = p.key
    )
  ) order by p.sort_order), '[]'::jsonb)
  into v_plans
  from public.subscription_plans p
  where p.is_active;

  select jsonb_build_object('plan_key', r.plan_key, 'months', r.term_months, 'status', r.status, 'created_at', r.created_at)
  into v_pending
  from public.seller_plan_requests r
  where r.store_id = p_store_id and r.status = 'requested'
  order by r.created_at desc
  limit 1;

  return jsonb_build_object(
    'store_id', p_store_id,
    'status', case
      when v_sub.id is null then 'free'
      when v_sub.is_trial then 'trialing'
      else 'active'
    end,
    'plan_key', v_sub.plan_key,
    'plan_name', v_plan.name,
    'starts_at', v_sub.starts_at,
    'ends_at', v_sub.ends_at,
    'days_left', case when v_sub.id is null then 0
                      else floor(extract(epoch from (v_sub.ends_at - now())) / 86400)::integer end,
    'is_trial', coalesce(v_sub.is_trial, false),
    'trial_used', v_trial_used,
    'sku_used', v_sku_used,
    'sku_limit', public.seller_sku_limit(p_store_id),
    'commission_bps', public.seller_commission_rate_bps(p_store_id),
    'pending_request', v_pending,
    'plans', v_plans
  );
end;
$$;

revoke all on function public.start_seller_trial(uuid) from public, anon;
revoke all on function public.request_seller_plan(uuid, text, integer, text) from public, anon;
revoke all on function public.activate_seller_plan(uuid, integer) from public, anon;
revoke all on function public.store_plan_state(uuid) from public, anon;
revoke all on function public.seller_sku_limit(uuid) from public, anon;
revoke all on function public.seller_free_sku_limit() from public, anon;
revoke all on function public.seller_plan_now(uuid) from public, anon, authenticated;

grant execute on function public.start_seller_trial(uuid) to authenticated;
grant execute on function public.request_seller_plan(uuid, text, integer, text) to authenticated;
grant execute on function public.activate_seller_plan(uuid, integer) to authenticated;
grant execute on function public.store_plan_state(uuid) to authenticated;
grant execute on function public.seller_free_sku_limit() to anon, authenticated;

-- 9. The limit is enforced where items appear --------------------------------
create or replace function public.trg_store_products_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit INTEGER;
  v_used  INTEGER;
begin
  v_limit := public.seller_sku_limit(NEW.store_id);
  select count(*) into v_used from public.store_products sp where sp.store_id = NEW.store_id;

  if v_used >= v_limit then
    raise exception 'plan_sku_limit: this shop can list % items on its current plan', v_limit
      using hint = 'Upgrade the plan, or remove an item before adding another.';
  end if;

  return NEW;
end;
$$;

revoke all on function public.trg_store_products_plan_limit() from public, anon, authenticated;

drop trigger if exists trg_store_products_plan_limit on public.store_products;
create trigger trg_store_products_plan_limit
  before insert on public.store_products
  for each row execute function public.trg_store_products_plan_limit();

comment on function public.trg_store_products_plan_limit() is
  'A plan limit that is only on a price card is a slogan. Elite''s NULL limit becomes 1,000,000 here, which is "unlimited" for a shop in Makrana.';
