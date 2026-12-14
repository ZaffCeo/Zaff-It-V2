-- ============================================================================
-- 138 · A browser cannot move money
--
-- ── THE HOLE THIS CLOSES ───────────────────────────────────────────────────
-- Production granted `INSERT, UPDATE, DELETE` on `public.orders` to
-- `authenticated` (`073_anon_write_grants_drift.sql`), and the RLS policy for
-- that UPDATE is scoped to the *row* (`is_merchant_owner_of_store(store_id)`),
-- never to the *columns*. Amounts were already frozen by
-- `guard_order_amounts_immutable`, so a merchant could not change
-- `total_paise` — but nothing stopped them changing `status`:
--
--     PATCH /rest/v1/orders?id=eq.<their own order>   {"status": "delivered"}
--
-- Two `AFTER UPDATE OF status` triggers fire on that write — `trg_settle_on_delivered`
-- and `trg_seller_earnings` — so a shop could credit itself a settlement for a
-- delivery that never happened, or a COD order the customer never paid. That is
-- one HTTP request away from free money, and no client-side check can see it.
--
-- The same class of hole, smaller:
--   · `rider_tips` let a signed-in customer INSERT a tip row directly — any
--     amount, any order, any rider — bypassing the ₹10–₹2,000 validation and
--     the "your own delivered order" check in `submit_delivery_feedback`.
--   · `return_requests` let a customer INSERT a return directly, bypassing the
--     window, ownership and one-open-return-per-order rules in
--     `request_order_return`.
--
-- ── THE RULE ───────────────────────────────────────────────────────────────
-- Money is written by functions, never by clients. Concretely:
--
--   1. `merchant_set_order_status()` is the only way a shop moves an order.
--      The server owns the transition table, the timestamps and the stock
--      release, so "delivered" is unreachable from the shop's token and
--      cancelling a packed order actually puts the goods back.
--   2. Client write privileges are revoked on every table that holds money, and
--      a BEFORE INSERT/UPDATE/DELETE guard on `orders` refuses any write whose
--      session is `authenticated`/`anon` — so a future blanket `GRANT ALL`, the
--      exact mistake that reopened this, cannot reopen it again.
--   3. The RPCs the app already uses (`request_order_return`,
--      `decide_return_request`, `submit_delivery_feedback`) are SECURITY
--      DEFINER and keep working without those grants.
--
-- ── WHY THE GUARD IS A TRIGGER AND NOT ONLY A GRANT ────────────────────────
-- Because this repository has already lost this argument once: 091 revoked the
-- UPDATE and a later blanket grant restored it. A revoke is a snapshot; the
-- trigger is a rule. `current_user` is the session role, and inside a SECURITY
-- DEFINER function it is the owner (`postgres`), so the RPC path passes and the
-- browser path does not — with no flag a caller could set.
--
-- ROLLBACK
--   drop trigger if exists trg_orders_client_write_guard on public.orders;
--   drop function if exists public.guard_orders_client_write();
--   drop function if exists public.merchant_set_order_status(uuid, text, text);
--   grant insert, update, delete on public.orders to authenticated;
--   (re-run 022/048 grants for rider_tips / return_requests)
-- ============================================================================

set timezone = 'UTC';

-- 1. The shop's only door to an order ---------------------------------------
create or replace function public.merchant_set_order_status(
  p_order_id UUID,
  p_status   TEXT,
  p_reason   TEXT DEFAULT NULL
) returns JSONB
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_order   public.orders%rowtype;
  v_item    record;
  v_allowed text[];
  v_actor   uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = 'insufficient_privilege';
  end if;

  /* The shop moves an order through accept → pack → ready. It does not deliver:
     `delivered` is the rider's handover, and letting the shop set it would post
     a settlement for goods that never left the counter. */
  if p_status is null or p_status not in ('accepted', 'preparing', 'ready_for_pickup', 'cancelled') then
    raise exception 'status_not_allowed: %', coalesce(p_status, 'null')
      using errcode = 'insufficient_privilege',
            hint = 'A shop can accept, pack, mark ready for pickup, or cancel. Delivery is the rider''s step, and refunds are the office''s.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'no_data_found';
  end if;

  if not (public.is_merchant_owner_of_store(v_order.store_id) or public.is_admin()) then
    raise exception 'not_your_order' using errcode = 'insufficient_privilege';
  end if;

  if v_order.status = p_status then
    return jsonb_build_object('ok', true, 'status', p_status, 'unchanged', true);
  end if;

  /* Forward only. A cancelled or delivered order cannot be revived by a shop,
     because both have already had money consequences (stock released, or a
     settlement posted). */
  /* Only statuses the CHECK constraint accepts, and only forward. `preparing`
     is the database's word for what the app calls "packing" — the app used to
     send `packing`, which the constraint rejected, so that button had never
     worked; the map below is the one place both spellings are reconciled. */
  v_allowed := case v_order.status
    when 'placed'           then array['accepted', 'cancelled']
    when 'accepted'         then array['preparing', 'cancelled']
    when 'preparing'        then array['ready_for_pickup', 'cancelled']
    when 'ready_for_pickup' then array['cancelled']
    when 'rider_assigned'   then array['cancelled']
    else array[]::text[]
  end;

  if not (p_status = any (v_allowed)) then
    raise exception 'status_transition: cannot move from % to %', v_order.status, p_status
      using errcode = 'insufficient_privilege',
            hint = 'An order only moves forward. Reload it — the rider or the office may already have advanced it.';
  end if;

  if p_status = 'cancelled' then
    /* Give the reserved stock back. Wrapped per line, like the payment-window
       sweeper (010): a line already released elsewhere must not block the rest
       of the cancellation. */
    for v_item in
      select store_product_id, qty
        from public.order_items
       where order_id = p_order_id
       order by store_product_id
    loop
      begin
        perform public.release_inventory(
          v_item.store_product_id,
          v_item.qty,
          p_order_id,
          'merchant_cancelled'
        );
      exception when others then
        null;
      end;
    end loop;

    update public.orders
       set status = 'cancelled',
           cancellation_reason = coalesce(
             nullif(btrim(coalesce(p_reason, '')), ''),
             'Cancelled by the shop'
           ),
           cancelled_at = now(),
           cancelled_by = v_actor
     where id = p_order_id
     returning * into v_order;
  else
    update public.orders
       set status = p_status
     where id = p_order_id
     returning * into v_order;
  end if;

  perform public.record_audit_log(
    v_actor, 'merchant', 'order_status_set', 'orders', p_order_id,
    null,
    jsonb_build_object('status', v_order.status, 'reason', p_reason)
  );

  return jsonb_build_object('ok', true, 'status', v_order.status);
end;
$$;

comment on function public.merchant_set_order_status(uuid, text, text) is
  'The only write path from the seller app to an order. Owns the transition table, the timestamps and the stock release, so a shop token can never post a delivery.';

revoke all on function public.merchant_set_order_status(uuid, text, text) from public, anon;
grant execute on function public.merchant_set_order_status(uuid, text, text) to authenticated;

-- 2. A grant is a snapshot; a trigger is a rule -----------------------------
create or replace function public.guard_orders_client_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  /* `current_user`, not `auth.uid()`: a signed-in seller and a SECURITY DEFINER
     function both have a uid, and only one of them is allowed to write here.
     postgres / supabase_admin (migrations, dashboard) and service_role (cron,
     edge functions) pass; `authenticated` and `anon` never do. */
  if current_user in ('authenticated', 'anon') then
    raise exception 'orders are written by the server (place_order, merchant_set_order_status, the rider flow), not by a browser'
      using errcode = 'insufficient_privilege';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_orders_client_write() from public, anon, authenticated;

drop trigger if exists trg_orders_client_write_guard on public.orders;
create trigger trg_orders_client_write_guard
  before insert or update or delete on public.orders
  for each row execute function public.guard_orders_client_write();

comment on trigger trg_orders_client_write_guard on public.orders is
  'Closes the reopened C-2 hole from 091: a merchant PATCHing status=delivered fires the settlement trigger. Revoking the grant is not enough — a later blanket GRANT restored it once already.';

-- 3. No client writes on anything that holds money -------------------------
-- `orders` keeps SELECT (the shop and the customer both read their own rows);
-- every write now goes through a function.
revoke insert, update, delete, truncate, references, trigger on public.orders from authenticated, anon;

/* Tables where the app has no direct write at all (verified by grep over
   apps/mobile/src before this file was written — the RPCs below are the only
   paths, and they are SECURITY DEFINER):
     order_items        ← place_order / create_checkout_order
     rider_tips         ← submit_delivery_feedback
     return_requests    ← request_order_return / decide_return_request
     payments           ← razorpay verify / admin
     refunds            ← execute_refund (admin)
     wallet_ledger      ← wallet_credit / wallet_redeem / award_coins
     rider_cod_deposits ← submit_cod_deposit / verify
     seller_settlements ← commission engine
     settlement_ledger  ← commission engine
     coupon_redemptions ← create_checkout_order
     promo_redemptions  ← redeem_welcome_offer
     ad_transactions    ← activate_ad_campaign_payment
     ad_events          ← ad serving (service_role)
     subscriptions / pro_memberships ← razorpay webhook
     seller_subscriptions / seller_plan_requests ← start_seller_trial / request_seller_plan / activate_seller_plan
*/
do $$
declare
  v_table text;
  v_tables text[] := array[
    'order_items', 'rider_tips', 'return_requests', 'payments', 'refunds',
    'wallet_ledger', 'rider_cod_deposits', 'seller_settlements', 'settlement_ledger',
    'coupon_redemptions', 'promo_redemptions', 'ad_transactions', 'ad_events',
    'subscriptions', 'pro_memberships', 'seller_subscriptions', 'seller_plan_requests'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass('public.' || v_table) is not null then
      execute format(
        'revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated, anon',
        v_table
      );
    end if;
  end loop;
end $$;

-- 4. A shop cannot price above its own MRP ---------------------------------
-- The 10x band guard (045) stops a merchant deleting a price to ₹1; it never
-- compared the shelf price to the MRP printed beside it, and it only ran on
-- UPDATE. Both are fixed here, because "MRP ₹999, yours ₹499" is a claim the
-- shop makes about someone else's product.
--
-- A *new* function rather than a redefinition of `guard_store_product_price_band`:
-- that guard is SECURITY INVOKER on purpose (pricing-security.test.ts measures
-- it), and replacing it would move a tested invariant into an untested file.
create or replace function public.guard_store_product_price_ceiling()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_is_admin boolean;
begin
  begin
    v_is_admin := public.is_admin();
  exception when others then
    v_is_admin := false;
  end;
  if coalesce(v_is_admin, false) then
    return new;
  end if;

  if new.selling_price_paise is not null and new.selling_price_paise <= 0 then
    raise exception 'price_must_be_positive: % paise', new.selling_price_paise
      using errcode = 'check_violation';
  end if;

  if new.mrp_paise is not null and new.selling_price_paise is not null
     and new.selling_price_paise > new.mrp_paise then
    raise exception 'price_above_mrp: selling % is above MRP %', new.selling_price_paise, new.mrp_paise
      using errcode = 'check_violation',
            hint = 'Selling price cannot be more than MRP.';
  end if;

  if tg_op = 'UPDATE' and new.selling_price_paise is not null
     and old.selling_price_paise is not null
     and new.selling_price_paise is distinct from old.selling_price_paise then
    if new.selling_price_paise > old.selling_price_paise * 10
       or new.selling_price_paise * 10 < old.selling_price_paise then
      raise exception
        'Price change from % to % paise is too large for a merchant (max 10x in one write); an admin can make this change',
        old.selling_price_paise, new.selling_price_paise
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_store_products_price_ceiling on public.store_products;
create trigger trg_store_products_price_ceiling
  before insert or update of selling_price_paise, mrp_paise on public.store_products
  for each row execute function public.guard_store_product_price_ceiling();

revoke all on function public.guard_store_product_price_ceiling() from public, anon, authenticated;
