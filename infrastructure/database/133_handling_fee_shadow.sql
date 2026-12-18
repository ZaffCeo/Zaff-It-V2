-- ============================================================================
-- 133 · Handling fee — approved numbers, and a shadow week that charges nothing
--
-- ── WHAT THIS IS ────────────────────────────────────────────────────────────
-- `docs/product/handling-fee.md` is the design. The prices in it were approved
-- on 2026-11-26 (see §7 of that file). This migration does two things and
-- deliberately not a third:
--
--   1. Puts the approved numbers on `service_zones` so they are configuration,
--      not a `CASE` buried in three copies of the pricing function.
--   2. Starts the **shadow week**: every order logs what the approved rule
--      *would* have charged beside what it actually charged.
--   3. Does **not** change a single rupee of what a customer pays. The live fee
--      is still what `place_order` computes (₹5 below ₹199, ₹10 at or above).
--
-- Changing the charged fee needs the client to show the new lines from the
-- cart — fees that appear late are "drip pricing" under the CCPA's 2023
-- guidelines, and a quick-commerce operator was fined ₹7 lakh in December 2025 for
-- exactly that.
-- So the charge flips on after the shadow data and the UI, not before.
--
-- ── THE THREE COPIES PROBLEM ────────────────────────────────────────────────
-- The fee block exists in `023`, again in `025` and again in `027` (the last one
-- is authoritative). They are not identical: 027 added the Pro exemption. Until
-- they collapse into one `compute_order_fees()`, a price change is three edits
-- and a silent chance to miss one — which would make `cart-preview` disagree
-- with the amount actually charged. The shadow log is how we find that drift
-- before a customer does.
--
-- ── WHY A TRIGGER AND NOT A COLUMN ON ORDERS ────────────────────────────────
-- The shadow numbers are research, not part of the order. A separate table can
-- be dropped in a week without touching `orders`, and the trigger is wrapped in
-- an exception handler so a logging failure can never stop a customer's order.
--
-- ROLLBACK
--   drop trigger if exists trg_orders_fee_shadow on public.orders;
--   drop function if exists public.log_order_fee_shadow();
--   drop table if exists public.order_fee_shadow;
--   alter table public.service_zones
--     drop column if exists handling_fee_paise,
--     drop column if exists small_cart_threshold_paise,
--     drop column if exists small_cart_fee_paise,
--     drop column if exists handling_waived_for_pro,
--     drop column if exists peak_surcharge_paise;
-- ============================================================================

set timezone = 'UTC';

-- 1. The approved numbers, as configuration -----------------------------------
-- Defaults are the approved design (§3.1): ₹9 handling everywhere, ₹15
-- small-cart below ₹149, Pro waives both, peak surcharge exists but is off.
alter table public.service_zones
  add column if not exists handling_fee_paise          INTEGER NOT NULL DEFAULT 900
    check (handling_fee_paise >= 0),
  add column if not exists small_cart_threshold_paise  INTEGER NOT NULL DEFAULT 14900
    check (small_cart_threshold_paise >= 0),
  add column if not exists small_cart_fee_paise        INTEGER NOT NULL DEFAULT 1500
    check (small_cart_fee_paise >= 0),
  add column if not exists handling_waived_for_pro     BOOLEAN NOT NULL DEFAULT true,
  add column if not exists peak_surcharge_paise        INTEGER NOT NULL DEFAULT 0
    check (peak_surcharge_paise >= 0 and peak_surcharge_paise <= 2000);

comment on column public.service_zones.handling_fee_paise is
  'Handling fee per order, paise, GST-inclusive display. Approved 2026-11-26: 900. Shadow-logged until the client shows it from the cart.';
comment on column public.service_zones.small_cart_fee_paise is
  'Fee below small_cart_threshold_paise. Approved: 1500 below 14900. Not charged yet — shadow week.';
comment on column public.service_zones.peak_surcharge_paise is
  'Rain/peak surcharge. Exists so it can be switched on with evidence; ships at 0 and stays 0 at launch.';

-- 2. Shadow log ---------------------------------------------------------------
create table if not exists public.order_fee_shadow (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id              UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  service_zone_id       UUID NOT NULL REFERENCES public.service_zones(id) ON DELETE CASCADE,
  subtotal_paise        INTEGER NOT NULL,
  charged_handling_paise INTEGER NOT NULL,
  shadow_handling_paise  INTEGER NOT NULL,
  shadow_small_cart_paise INTEGER NOT NULL,
  delta_paise           INTEGER NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

comment on table public.order_fee_shadow is
  'Shadow week for the approved handling fee: what the new rule would have charged vs what the order actually charged. Research only — safe to drop after the switch.';

create index if not exists idx_order_fee_shadow_created
  on public.order_fee_shadow (created_at desc);

alter table public.order_fee_shadow enable row level security;

/* Admin reads and nothing else. No client needs this, and a table that shows
   what we might have charged is not something a seller or a customer should be
   able to query. */
drop policy if exists order_fee_shadow_admin_read on public.order_fee_shadow;
create policy order_fee_shadow_admin_read on public.order_fee_shadow
  for select to authenticated
  using (public.is_admin());

revoke all on table public.order_fee_shadow from anon, authenticated;
grant select on table public.order_fee_shadow to authenticated;

-- 3. The shadow computation ---------------------------------------------------
create or replace function public.log_order_fee_shadow()
returns trigger
language plpgsql
security definer
set search_path = public
/*
 * DEFINER because the writer is whichever role placed the order and the table is
 * admin-read only; the trigger must still be able to append. The body reads one
 * zone row and does arithmetic — no user input reaches it beyond the order row
 * the database just wrote.
 */
as $$
declare
  v_zone            public.service_zones%rowtype;
  v_shadow_handling INTEGER;
  v_shadow_small    INTEGER;
  v_delta           INTEGER;
begin
  select * into v_zone from public.service_zones z where z.id = NEW.service_zone_id;
  if not found then
    return NEW;
  end if;

  v_shadow_handling := v_zone.handling_fee_paise;
  v_shadow_small := case
    when coalesce(NEW.subtotal_paise, 0) < v_zone.small_cart_threshold_paise
      then v_zone.small_cart_fee_paise
    else 0
  end;

  v_delta := (v_shadow_handling + v_shadow_small) - coalesce(NEW.handling_fee_paise, 0);

  insert into public.order_fee_shadow (
    order_id, service_zone_id, subtotal_paise,
    charged_handling_paise, shadow_handling_paise, shadow_small_cart_paise, delta_paise
  )
  values (
    NEW.id, NEW.service_zone_id, coalesce(NEW.subtotal_paise, 0),
    coalesce(NEW.handling_fee_paise, 0), v_shadow_handling, v_shadow_small, v_delta
  );

  return NEW;
exception
  when others then
    /* A logging failure must never take an order down with it. The order is the
       customer's money; this row is research. Swallow, and let the order stand. */
    return NEW;
end;
$$;

comment on function public.log_order_fee_shadow() is
  'Shadow-week comparison for the approved handling fee. Exception-safe: never blocks an order.';

revoke all on function public.log_order_fee_shadow() from public, anon, authenticated;

drop trigger if exists trg_orders_fee_shadow on public.orders;
create trigger trg_orders_fee_shadow
  after insert on public.orders
  for each row execute function public.log_order_fee_shadow();
