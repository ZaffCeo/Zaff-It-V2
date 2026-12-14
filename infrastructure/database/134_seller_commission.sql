-- ============================================================================
-- 134 · Seller commission — 5% per order for sellers who are not subscribed
--
-- ── WHAT CHANGES IN THE MONEY ───────────────────────────────────────────────
-- Today a delivered order is charged a **flat ₹7** (`ops_seller_fee_config`,
-- a range of ₹5–₹10). That number is the same for a ₹30 soap and a ₹2,899 suit,
-- which is the wrong shape: it is 23% of the soap and 0.24% of the suit. The
-- founder's rule is the ordinary marketplace one — **₹5 per ₹100 of sale** —
-- so this migration makes the deduction proportional:
--
--     commission = 5% of the order's item subtotal, capped at ₹250
--     GST        = 18% of that commission (a tax we owe, so the seller sees it)
--     deduction  = commission + GST          (5.9% effective, never above ₹295)
--
-- Delivery, handling, taxes, tips and wrapper charges are **not** in the base.
-- That money was never the seller's.
--
-- ── WHY ₹250 AND NOT "NO CAP" ──────────────────────────────────────────────
-- ReSha sells a ₹2,899 suit. 5% is ₹145 — fair. At ₹10,000 the uncapped rate is
-- ₹500 for one parcel the shop packed itself, and the seller starts routing the
-- expensive items off-platform. A cap keeps high-ticket sellers on the platform
-- and keeps the argument short: *max ₹250 an order, whatever you sell*.
--
-- ── WHO PAYS 0% ────────────────────────────────────────────────────────────
-- A seller on a paid plan pays **nothing per order** — that is the whole sell of
-- the subscription (docs/product/seller-subscriptions.md). The plans are designed
-- but not built, so `store_has_paid_plan()` is the single seam: it returns false
-- today because `seller_subscriptions` does not exist yet, and it will start
-- answering honestly the moment that table does. Nothing else has to change.
--
-- ── NOTICE, NOT SURPRISE ───────────────────────────────────────────────────
-- `charged_from` defaults to **seven days from now**. Until then the flat ₹7
-- still applies, so no order is un-billed, and the merchant's settlement card
-- shows the new rate and the date it starts. Changing what a live shop pays
-- without telling it first is the seller-side version of drip pricing.
--
-- ── REFUNDS ARE ALREADY FAIR ───────────────────────────────────────────────
-- `record_seller_refund_debit` (093) reverses the seller's **net**, which was
-- already net of commission — so a full refund leaves the seller at zero and the
-- commission with it. No new debit is needed for the money. This migration only
-- mirrors that reversal onto the invoice row, so a refunded order does not
-- appear as taxable commission revenue.
--
-- ROLLBACK
--   drop trigger if exists trg_seller_earnings on public.orders;
--   -- then re-create the 031 version of trg_seller_earnings_on_delivered()
--   drop trigger if exists trg_seller_commission_refund on public.refunds;
--   drop function if exists public.trg_seller_commission_refund();
--   drop function if exists public.set_seller_commission_config(integer, integer, integer, timestamptz);
--   drop function if exists public.compute_seller_commission(uuid, integer);
--   drop function if exists public.seller_commission_rate_bps(uuid);
--   drop function if exists public.store_has_paid_plan(uuid);
--   drop function if exists public.seller_commission_live();
--   drop function if exists public.my_seller_settlements();
--   -- then re-run migration 093 for my_seller_settlements()
--   drop table if exists public.seller_commission_charges;
--   drop table if exists public.seller_commission_config;
--   alter table public.merchants alter column commission_bps set default 1000;
--   update public.merchants set commission_bps = 1000 where commission_bps is null;
--   alter table public.merchants alter column commission_bps set not null;
-- ============================================================================

set timezone = 'UTC';

-- 1. The rule, as one row -------------------------------------------------------
create table if not exists public.seller_commission_config (
  singleton            BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  rate_bps             INTEGER NOT NULL DEFAULT 500   CHECK (rate_bps BETWEEN 0 AND 2000),
  cap_paise            INTEGER NOT NULL DEFAULT 25000 CHECK (cap_paise >= 0),
  gst_bps              INTEGER NOT NULL DEFAULT 1800  CHECK (gst_bps BETWEEN 0 AND 2800),
  paid_plan_rate_bps   INTEGER NOT NULL DEFAULT 0     CHECK (paid_plan_rate_bps BETWEEN 0 AND 2000),
  charged_from         TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
  updated_by           UUID REFERENCES auth.users(id),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

insert into public.seller_commission_config (singleton)
values (true)
on conflict (singleton) do nothing;

comment on table public.seller_commission_config is
  'The seller commission rule. 500 bps = 5% of item subtotal, capped 25000 paise, 18% GST on the commission. paid_plan_rate_bps is 0 by design. charged_from is the notice window: before it, the legacy flat fee applies.';

alter table public.seller_commission_config enable row level security;

drop policy if exists seller_commission_config_read on public.seller_commission_config;
create policy seller_commission_config_read on public.seller_commission_config
  for select to authenticated
  using (true);

revoke all on table public.seller_commission_config from anon, authenticated;
grant select on table public.seller_commission_config to authenticated;

-- 2. Per-merchant override becomes "null means the platform default" -----------
-- `merchants.commission_bps` has existed since 001 and was **never read by a
-- money path** — the flat ₹7 was charged instead. So its values (the schema
-- default 1000, and 800 on the ReSha seed) were never money; they were a column
-- that looked authoritative. Every row becomes null, meaning "use the approved
-- rate", and an admin can still set one merchant deliberately afterwards.
alter table public.merchants alter column commission_bps drop not null;
alter table public.merchants alter column commission_bps set default null;
update public.merchants set commission_bps = null;

comment on column public.merchants.commission_bps is
  'Per-merchant commission override in basis points. NULL = seller_commission_config.rate_bps (5%). A paid plan always wins over this column.';

-- 3. The three questions every money path asks --------------------------------
create or replace function public.seller_commission_live()
returns BOOLEAN
language sql
stable
security definer
set search_path = public
as $$
  select now() >= c.charged_from from public.seller_commission_config c where c.singleton;
$$;

comment on function public.seller_commission_live() is
  'False during the seven-day notice window, when the legacy flat fee still applies.';

/*
 * Is this store on a paid plan?
 *
 * The only place in the system that knows the answer. The plans are designed and
 * not built, so this returns false — but the body is written against the shape
 * the subscription tables will have (store-scoped, status, an interval), and the
 * `to_regclass` guard means this migration is safe to apply before they exist.
 */
create or replace function public.store_has_paid_plan(p_store_id UUID)
returns BOOLEAN
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_has BOOLEAN := false;
begin
  if to_regclass('public.seller_subscriptions') is null then
    return false;
  end if;

  execute $q$
    select exists (
      select 1 from public.seller_subscriptions ss
      where ss.store_id = $1
        and ss.status = 'active'
        and now() >= ss.starts_at
        and (ss.ends_at is null or now() < ss.ends_at)
    )
  $q$ into v_has using p_store_id;

  return coalesce(v_has, false);
end;
$$;

comment on function public.store_has_paid_plan(uuid) is
  'Paid plan = 0% commission. The seam for docs/product/seller-subscriptions.md; false until seller_subscriptions exists.';

create or replace function public.seller_commission_rate_bps(p_store_id UUID)
returns INTEGER
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cfg      public.seller_commission_config%rowtype;
  v_override INTEGER;
begin
  select * into v_cfg from public.seller_commission_config where singleton;
  if not found then
    return 500;
  end if;

  if public.store_has_paid_plan(p_store_id) then
    return v_cfg.paid_plan_rate_bps;
  end if;

  select m.commission_bps into v_override
  from public.stores s
  join public.merchants m on m.id = s.merchant_id
  where s.id = p_store_id;

  return coalesce(v_override, v_cfg.rate_bps);
end;
$$;

/*
 * The arithmetic, in one place, so the console, the invoice and the ledger can
 * never disagree. Half-up rounding, integer paise in and out.
 */
create or replace function public.compute_seller_commission(p_store_id UUID, p_base_paise INTEGER)
returns table (
  rate_bps        INTEGER,
  base_paise      INTEGER,
  commission_paise INTEGER,
  gst_paise       INTEGER,
  total_paise     INTEGER
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cfg     public.seller_commission_config%rowtype;
  v_bps     INTEGER;
  v_base    INTEGER := greatest(coalesce(p_base_paise, 0), 0);
  v_comm    INTEGER;
  v_gst     INTEGER;
begin
  select * into v_cfg from public.seller_commission_config where singleton;
  if not found then
    raise exception 'seller_commission_config is empty — the rule is missing';
  end if;

  v_bps := public.seller_commission_rate_bps(p_store_id);

  v_comm := round(
    least(v_base::numeric * v_bps / 10000.0, v_cfg.cap_paise::numeric)
  )::integer;

  v_gst := round(v_comm::numeric * v_cfg.gst_bps / 10000.0)::integer;

  rate_bps := v_bps;
  base_paise := v_base;
  commission_paise := v_comm;
  gst_paise := v_gst;
  total_paise := v_comm + v_gst;
  return next;
end;
$$;

revoke all on function public.seller_commission_live() from public, anon, authenticated;
revoke all on function public.store_has_paid_plan(uuid) from public, anon, authenticated;
revoke all on function public.seller_commission_rate_bps(uuid) from public, anon, authenticated;
revoke all on function public.compute_seller_commission(uuid, integer) from public, anon;

-- 4. One row per delivered order — the invoice line ---------------------------
create table if not exists public.seller_commission_charges (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  store_id          UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  merchant_id       UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  rule              TEXT NOT NULL CHECK (rule IN ('percent', 'flat_legacy')),
  rate_bps          INTEGER NOT NULL CHECK (rate_bps >= 0),
  base_paise        INTEGER NOT NULL CHECK (base_paise >= 0),
  commission_paise  INTEGER NOT NULL CHECK (commission_paise >= 0),
  gst_paise         INTEGER NOT NULL CHECK (gst_paise >= 0),
  total_paise       INTEGER NOT NULL CHECK (total_paise >= 0),
  reversed_paise    INTEGER NOT NULL DEFAULT 0 CHECK (reversed_paise >= 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

create index if not exists idx_seller_commission_merchant_month
  on public.seller_commission_charges (merchant_id, created_at desc);
create index if not exists idx_seller_commission_store_month
  on public.seller_commission_charges (store_id, created_at desc);

comment on table public.seller_commission_charges is
  'The seller-side invoice line for every delivered order: base, rate, commission, GST. Mirrors settlement_ledger.order_credit.commission_paise, and exists because that one integer cannot be filed as GST.';

alter table public.seller_commission_charges enable row level security;

drop policy if exists seller_commission_charges_owner_read on public.seller_commission_charges;
create policy seller_commission_charges_owner_read on public.seller_commission_charges
  for select to authenticated
  using (
    exists (
      select 1 from public.stores s
      join public.merchants m on m.id = s.merchant_id
      where s.id = seller_commission_charges.store_id
        and m.owner_user_id = auth.uid()
    )
    or public.is_admin()
  );

revoke all on table public.seller_commission_charges from anon, authenticated;
grant select on table public.seller_commission_charges to authenticated;

-- 5. The accrual, rewritten around the rate -----------------------------------
-- Same trigger name as 031, same idempotency, same ledger shape. What changed is
-- only where the number comes from: during the notice window it is the legacy
-- flat fee (so nothing goes un-billed), after it is the percentage.
create or replace function public.trg_seller_earnings_on_delivered()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store  RECORD;
  v_calc   RECORD;
  v_flat   INTEGER;
  v_bps    INTEGER := 0;
  v_comm   INTEGER := 0;
  v_gst    INTEGER := 0;
  v_fee    INTEGER := 0;
  v_rule   TEXT;
begin
  if NEW.status = 'delivered' and OLD.status is distinct from 'delivered' then
    -- Idempotent: never double-credit an order.
    if exists (
      select 1 from public.settlement_ledger
      where order_id = NEW.id and entry_type = 'order_credit'
    ) then
      return null;
    end if;

    select s.id as store_id, s.merchant_id as merchant_id
    into v_store
    from public.stores s
    where s.id = NEW.store_id;

    if v_store.store_id is null then
      return null;    -- an order without a store earns nobody anything
    end if;

    if public.seller_commission_live() then
      select * into v_calc from public.compute_seller_commission(v_store.store_id, NEW.subtotal_paise);
      v_bps  := v_calc.rate_bps;
      v_comm := v_calc.commission_paise;
      v_gst  := v_calc.gst_paise;
      v_fee  := v_calc.total_paise;
      v_rule := 'percent';
    else
      -- Notice window: bill exactly what the shop was billed yesterday, so the
      -- change is never a surprise and never a gap.
      select seller_fee_paise into v_flat from public.ops_seller_fee_config where singleton = true;
      v_flat := coalesce(v_flat, 700);
      v_fee  := least(v_flat, greatest(coalesce(NEW.subtotal_paise, 0), 0));
      v_comm := v_fee;
      v_rule := 'flat_legacy';
    end if;

    insert into public.settlement_ledger (
      merchant_id, store_id, order_id, entry_type,
      gross_amount_paise, commission_paise, net_amount_paise, status
    ) values (
      v_store.merchant_id, v_store.store_id, NEW.id, 'order_credit',
      coalesce(NEW.subtotal_paise, 0), v_fee, coalesce(NEW.subtotal_paise, 0) - v_fee, 'pending'
    );

    insert into public.seller_commission_charges (
      order_id, store_id, merchant_id, rule, rate_bps,
      base_paise, commission_paise, gst_paise, total_paise
    ) values (
      NEW.id, v_store.store_id, v_store.merchant_id, v_rule,
      v_bps, coalesce(NEW.subtotal_paise, 0), v_comm, v_gst, v_fee
    )
    on conflict (order_id) do nothing;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_seller_earnings on public.orders;
create trigger trg_seller_earnings
  after insert or update of status on public.orders
  for each row
  execute function public.trg_seller_earnings_on_delivered();

-- 6. Refund mirror — invoice reporting only, the money is already right -------
/*
 * `record_seller_refund_debit` reverses the seller's net pro-rata, and net was
 * already net of commission, so the seller's balance needs nothing here. What
 * does need fixing is the invoice: a fully refunded order must not stand as
 * taxable commission revenue. This trigger keeps `reversed_paise` in step with
 * the refunded share, and swallows its own errors like the shadow logger does —
 * an invoice detail must never fail a refund.
 */
create or replace function public.trg_seller_commission_refund()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_charge RECORD;
  v_total  INTEGER;
  v_refunded INTEGER;
  v_target INTEGER;
begin
  if NEW.status <> 'processed' or OLD.status = 'processed' then
    return NEW;
  end if;

  select * into v_charge from public.seller_commission_charges where order_id = NEW.order_id;
  if not found then
    return NEW;
  end if;

  select greatest(coalesce(o.total_paise, 0), 1) into v_total
  from public.orders o where o.id = NEW.order_id;

  select coalesce(sum(r.amount_paise), 0) into v_refunded
  from public.refunds r
  where r.order_id = NEW.order_id and r.status in ('processed', 'pending');

  v_target := least(
    round(v_charge.total_paise::numeric * least(v_refunded, v_total) / v_total)::integer,
    v_charge.total_paise
  );

  if v_target > v_charge.reversed_paise then
    update public.seller_commission_charges
    set reversed_paise = v_target, updated_at = now()
    where id = v_charge.id;
  end if;

  return NEW;
exception
  when others then
    return NEW;
end;
$$;

revoke all on function public.trg_seller_commission_refund() from public, anon, authenticated;

drop trigger if exists trg_seller_commission_refund on public.refunds;
create trigger trg_seller_commission_refund
  after insert or update of status on public.refunds
  for each row
  execute function public.trg_seller_commission_refund();

-- 7. Admin control, with an audit trail --------------------------------------
create or replace function public.set_seller_commission_config(
  p_rate_bps     INTEGER     DEFAULT NULL,
  p_cap_paise    INTEGER     DEFAULT NULL,
  p_gst_bps      INTEGER     DEFAULT NULL,
  p_charged_from TIMESTAMPTZ DEFAULT NULL
) returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_old JSONB;
  v_new JSONB;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select to_jsonb(c) into v_old from public.seller_commission_config c where c.singleton;

  update public.seller_commission_config
  set rate_bps     = coalesce(p_rate_bps, rate_bps),
      cap_paise    = coalesce(p_cap_paise, cap_paise),
      gst_bps      = coalesce(p_gst_bps, gst_bps),
      charged_from = coalesce(p_charged_from, charged_from),
      updated_by   = auth.uid(),
      updated_at   = now()
  where singleton = true;

  select to_jsonb(c) into v_new from public.seller_commission_config c where c.singleton;

  perform public.record_audit_log(
    auth.uid(), 'admin', 'seller_commission_config_updated', 'seller_commission_config', null,
    v_old, v_new
  );

  return jsonb_build_object('ok', true, 'config', v_new);
end;
$$;

revoke all on function public.set_seller_commission_config(integer, integer, integer, timestamptz) from public, anon;
grant execute on function public.set_seller_commission_config(integer, integer, integer, timestamptz) to authenticated;

-- 8. The merchant's own view of it -------------------------------------------
-- Same body as 093's version (refund debits included in every total), with the
-- fee constant replaced by the rule and this month's commission added. The card
-- under Settlements renders exactly these fields.
create or replace function public.my_seller_settlements()
returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user UUID := auth.uid();
  v_pending_unbatched INTEGER;
  v_pending_batched   INTEGER;
  v_settled_total     INTEGER;
  v_cfg               public.seller_commission_config%rowtype;
  v_month_start       TIMESTAMPTZ;
  v_month_base        INTEGER;
  v_month_comm        INTEGER;
  v_month_gst         INTEGER;
  v_month_total       INTEGER;
  v_month_orders      INTEGER;
  v_stores            JSONB;
  v_batches           JSONB;
  v_recent            JSONB;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  select * into v_cfg from public.seller_commission_config where singleton;

  select coalesce(sum(sl.net_amount_paise), 0) into v_pending_unbatched
  from public.settlement_ledger sl
  join public.merchants m on m.id = sl.merchant_id
  where m.owner_user_id = v_user
    and sl.entry_type in ('order_credit', 'refund_debit')
    and sl.status = 'pending' and sl.settlement_id is null;

  select coalesce(sum(ss.net_paise), 0) into v_pending_batched
  from public.seller_settlements ss
  join public.merchants m on m.id = ss.merchant_id
  where m.owner_user_id = v_user and ss.status = 'pending';

  select coalesce(sum(ss.net_paise), 0) into v_settled_total
  from public.seller_settlements ss
  join public.merchants m on m.id = ss.merchant_id
  where m.owner_user_id = v_user and ss.status = 'settled';

  -- The month is the shopkeeper's month, not UTC's.
  v_month_start := date_trunc('month', (now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';

  select coalesce(sum(c.base_paise), 0),
         coalesce(sum(c.commission_paise), 0),
         coalesce(sum(c.gst_paise), 0),
         coalesce(sum(c.total_paise - c.reversed_paise), 0),
         count(*)
  into v_month_base, v_month_comm, v_month_gst, v_month_total, v_month_orders
  from public.seller_commission_charges c
  join public.merchants m on m.id = c.merchant_id
  where m.owner_user_id = v_user and c.created_at >= v_month_start;

  select coalesce(jsonb_agg(jsonb_build_object(
      'store_id', s.id,
      'store_name', s.name,
      'rate_bps', public.seller_commission_rate_bps(s.id),
      'plan', case when public.store_has_paid_plan(s.id) then 'paid' else 'commission' end
  ) order by s.name), '[]'::jsonb)
  into v_stores
  from public.stores s
  join public.merchants m on m.id = s.merchant_id
  where m.owner_user_id = v_user;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', ss.id, 'store_id', ss.store_id, 'order_count', ss.order_count,
      'gross_paise', ss.gross_paise, 'commission_paise', ss.commission_paise,
      'net_paise', ss.net_paise, 'status', ss.status, 'utr', ss.utr,
      'period_start', ss.period_start, 'period_end', ss.period_end,
      'settled_at', ss.settled_at, 'created_at', ss.created_at
  ) order by ss.created_at desc), '[]'::jsonb)
  into v_batches
  from public.seller_settlements ss
  join public.merchants m on m.id = ss.merchant_id
  where m.owner_user_id = v_user;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', sl.id, 'order_id', sl.order_id, 'entry_type', sl.entry_type,
      'gross_paise', sl.gross_amount_paise, 'commission_paise', sl.commission_paise,
      'net_paise', sl.net_amount_paise, 'status', sl.status,
      'payout_reference', sl.payout_reference, 'created_at', sl.created_at
  ) order by sl.created_at desc), '[]'::jsonb)
  into v_recent
  from public.settlement_ledger sl
  join public.merchants m on m.id = sl.merchant_id
  where m.owner_user_id = v_user
    and sl.entry_type in ('order_credit', 'refund_debit');

  return jsonb_build_object(
      'fee_paise', (select coalesce(seller_fee_paise, 700) from public.ops_seller_fee_config where singleton),
      'pending_unbatched_paise', v_pending_unbatched,
      'pending_batched_paise', v_pending_batched,
      'settled_total_paise', v_settled_total,
      'commission', jsonb_build_object(
          'live', now() >= v_cfg.charged_from,
          'charged_from', v_cfg.charged_from,
          'rate_bps', v_cfg.rate_bps,
          'cap_paise', v_cfg.cap_paise,
          'gst_bps', v_cfg.gst_bps,
          'stores', v_stores,
          'this_month', jsonb_build_object(
              'base_paise', v_month_base,
              'commission_paise', v_month_comm,
              'gst_paise', v_month_gst,
              'total_paise', v_month_total,
              'orders', v_month_orders
          )
      ),
      'settlements', v_batches,
      'recent_earnings', v_recent
  );
end;
$$;

revoke all on function public.my_seller_settlements() from public, anon;
grant execute on function public.my_seller_settlements() to authenticated;
