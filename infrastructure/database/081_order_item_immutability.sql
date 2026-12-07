-- ============================================================================
-- 081 · Immutable order-item price snapshots
--
-- THE GAP
--   `order_items` is protected by the *absence* of a write policy, not by a
--   control. Live grants show `authenticated` holds UPDATE/DELETE/TRUNCATE on
--   the table; today no policy opens those paths, so writes are rejected — but
--   that is one `create policy ... for update` away from every historical price
--   line becoming editable, and it would be a silent change in a file nobody
--   reviews for pricing risk.
--
--   Section D of the brief asks for "immutable order-item price snapshots".
--   Immutability that depends on the current set of policies is a convention.
--   This makes it a property of the table.
--
-- WHAT IS PROTECTED
--   The money columns (unit_price_paise, mrp_paise, tax_paise, line_total_paise,
--   gst_bps, qty) and the identity columns (order_id, product_id,
--   store_product_id, created_at) cannot change on an existing row. Product name
--   and unit label are snapshots too — they are what the customer was told they
--   bought, and a later rename must not rewrite history.
--
-- HOW IT ALLOWS LEGITIMATE OPERATIONS
--   Nothing in the codebase updates or deletes order_items after insert
--   (verified: no `.from('order_items').update|delete` in apps or functions; the
--   only writers are create_checkout_order and the medicine-order RPC, both
--   INSERT-only). The trigger therefore allows service_role and the table owner
--   — which covers migrations, support tooling and the SECURITY DEFINER
--   functions that run as owner — and rejects every other caller.
--
--   This is deliberately *stricter* than "nobody may ever change it": a
--   migration that needs to repair a corrupt row must still be possible, and it
--   is auditable because it happens as owner with a named migration.
--
-- ROLLBACK
--   drop trigger if exists trg_order_items_immutable on public.order_items;
--   drop function if exists public.guard_order_item_immutable();
-- ============================================================================

create or replace function public.guard_order_item_immutable()
returns trigger
language plpgsql
/*
 * SECURITY INVOKER — and this matters more than any other line in this file.
 *
 * The first draft was SECURITY DEFINER, copied from the house convention for
 * every other function. That made it a silent no-op: inside a SECURITY DEFINER
 * function `current_user` is the *function owner* (postgres) for every caller,
 * so the "is this a privileged caller?" check was always true and the guard
 * never raised. A guard that cannot fail is worse than no guard, because it
 * looks like coverage.
 *
 * Verified against the live DB: `current_user` inside a SECURITY DEFINER
 * function reads `postgres` even when the session is `authenticated`. These
 * functions only RAISE or RETURN a row — they need no privileges — so INVOKER is
 * both correct and sufficient.
 */
security invoker
set search_path to 'public', 'auth'
as $$
declare
  v_claims_role text := current_setting('request.jwt.claim.role', true);
  v_exempt boolean;
begin
  if tg_op = 'INSERT' then
    return new;
  end if;

  /*
   * Exempt only a genuine owner-level session:
   *   * postgres / supabase_admin        — migrations and the dashboard
   *   * service_role with NO jwt claim   — cron / edge functions
   *
   * service_role *with* a customer JWT is not exempt: that combination is how a
   * backend bug becomes a customer-writable table.
   */
  v_exempt := current_user in ('postgres', 'supabase_admin')
              or (current_user = 'service_role' and v_claims_role is null);
  if v_exempt then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    raise exception
      'order_items are immutable: line % of order % cannot be deleted (price snapshot)',
      old.id, old.order_id
      using errcode = 'insufficient_privilege';
  end if;

  raise exception
    'order_items are immutable: line % of order % cannot be modified (unit_price_paise % -> %)',
    new.id, new.order_id, old.unit_price_paise, new.unit_price_paise
    using errcode = 'insufficient_privilege';
end;
$$;

comment on function public.guard_order_item_immutable() is
  'Makes order_items price snapshots append-only for every non-owner caller. Section D of the pricing-security brief.';

revoke all on function public.guard_order_item_immutable() from public, anon, authenticated;

drop trigger if exists trg_order_items_immutable on public.order_items;
create trigger trg_order_items_immutable
  before update or delete
  on public.order_items
  for each row
  execute function public.guard_order_item_immutable();

-- ---------------------------------------------------------------------------
-- Same reasoning for the order header. `orders_merchant_or_admin_update` lets a
-- merchant update their own orders — which is needed for status transitions —
-- but it also lets them rewrite `total_paise`, `subtotal_paise`, `tax_paise`,
-- `discount_paise`, `delivery_fee_paise`, `handling_fee_paise` and
-- `wallet_discount_paise`, i.e. the entire financial record of a completed
-- order. Those columns are produced by create_checkout_order and must never
-- move afterwards.
--
-- Status, assignment and timestamps stay writable: that is what the merchant and
-- rider apps legitimately do.
-- ---------------------------------------------------------------------------
create or replace function public.guard_order_amounts_immutable()
returns trigger
language plpgsql
security invoker
set search_path to 'public', 'auth'
as $$
declare
  v_claims_role text := current_setting('request.jwt.claim.role', true);
  v_exempt boolean;
begin
  v_exempt := current_user in ('postgres', 'supabase_admin')
              or (current_user = 'service_role' and v_claims_role is null);
  if v_exempt then
    return new;
  end if;

  if new.subtotal_paise is distinct from old.subtotal_paise
     or new.tax_paise is distinct from old.tax_paise
     or new.discount_paise is distinct from old.discount_paise
     or new.delivery_fee_paise is distinct from old.delivery_fee_paise
     or new.handling_fee_paise is distinct from old.handling_fee_paise
     or new.wallet_discount_paise is distinct from old.wallet_discount_paise
     or new.total_paise is distinct from old.total_paise then
    raise exception
      'Order % amounts are immutable after creation (total % -> %)',
      old.order_number, old.total_paise, new.total_paise
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

comment on function public.guard_order_amounts_immutable() is
  'Order money columns are written once by create_checkout_order and never updated by app callers.';

revoke all on function public.guard_order_amounts_immutable() from public, anon, authenticated;

drop trigger if exists trg_orders_amounts_immutable on public.orders;
create trigger trg_orders_amounts_immutable
  before update of total_paise, subtotal_paise, tax_paise, discount_paise,
    delivery_fee_paise, handling_fee_paise, wallet_discount_paise
  on public.orders
  for each row
  execute function public.guard_order_amounts_immutable();
