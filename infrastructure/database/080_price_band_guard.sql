-- ============================================================================
-- 080 · Merchant price-swing guard
--
-- ── CORRECTION TO THE FIRST DRAFT OF THIS FILE ──────────────────────────────
-- The first version added CHECK constraints for `selling_price_paise > 0`,
-- `mrp_paise >= selling_price_paise` and non-negative inventory. Those
-- constraints **already existed** and the draft would have created duplicates:
--
--   store_products_check  CHECK (selling_price_paise > 0 AND selling_price_paise <= mrp_paise)
--   store_products_mrp_paise_check  CHECK (mrp_paise > 0)
--   store_products_max_qty_per_order_check  CHECK (max_qty_per_order > 0)
--   inventory_check  CHECK (reserved_qty >= 0 AND reserved_qty <= on_hand_qty)
--   inventory_on_hand_qty_check  CHECK (on_hand_qty >= 0)
--
-- `inventory_check` is **stricter** than what the draft proposed (it also
-- enforces reserved <= on_hand), so adding anything there was pure noise.
-- This was caught by querying `pg_constraint` against the live database instead
-- of trusting the migration files — exactly why the audit opens with live
-- queries. The redundant constraints created during the draft were dropped
-- again; the live schema is back to its original three.
--
-- ── WHAT REMAINS (the actual gap) ───────────────────────────────────────────
-- The existing CHECKs stop *invalid* prices. They do not stop a merchant moving
-- a valid price to another valid price in one write: ₹500 → ₹5 satisfies
-- `selling <= mrp` and `selling > 0`. That is the realistic attack on a
-- compromised merchant account — not an illegal value, but a legal one that
-- sells the shop's stock for nothing.
--
-- A 10× swing in a single write is not a pricing decision any shop makes by
-- hand; it is either a typo or an attack. Admins bypass it because a real
-- clearance is an admin decision, and `is_admin()` is already the predicate
-- every write policy in this schema uses.
--
-- ROLLBACK
--   drop trigger if exists trg_store_products_price_band on public.store_products;
--   drop function if exists public.guard_store_product_price_band();
-- ============================================================================

create or replace function public.guard_store_product_price_band()
returns trigger
language plpgsql
/*
 * SECURITY INVOKER — corrected. The first draft was SECURITY DEFINER, copied from
 * migration 081's sibling guards, and the same defect applies: inside a SECURITY
 * DEFINER function `current_user` is the owner (postgres), so any role check written
 * in terms of `current_user` is always true.
 *
 * This function does not read `current_user` — it asks `public.is_admin()` — so it
 * would *work* under DEFINER. It is INVOKER anyway, for two reasons:
 *
 *   1. Uniformity. A future edit that adds a `current_user` check to this function
 *      must not silently become a no-op. One rule for every guard is enforceable;
 *      "DEFINER here, INVOKER there" is how the 081 bug happened.
 *   2. Least privilege. The function needs no owner rights: `is_admin()` is itself
 *      SECURITY DEFINER and reads `auth.uid()` on the caller's behalf, so the JWT
 *      still resolves correctly from an INVOKER trigger.
 *
 * The `exception when others` around `is_admin()` remains, so an unauthenticated or
 * malformed-JWT caller fails closed rather than raising.
 */
security invoker
set search_path to 'public', 'auth'
as $$
declare
  v_is_admin boolean;
begin
  /* Only UPDATE can be a swing; INSERT has no previous value. The trigger is
   * declared `UPDATE OF selling_price_paise` so this is belt-and-braces. */
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.selling_price_paise is not distinct from old.selling_price_paise then
    return new;
  end if;

  begin
    v_is_admin := public.is_admin();
  exception when others then
    /* Fail closed: a caller we cannot identify does not get a 10× move. */
    v_is_admin := false;
  end;
  if coalesce(v_is_admin, false) then
    return new;
  end if;

  if new.selling_price_paise > old.selling_price_paise * 10
     or new.selling_price_paise * 10 < old.selling_price_paise then
    raise exception
      'Price change from % to % paise is too large for a merchant (max 10x in one write); an admin can make this change',
      old.selling_price_paise, new.selling_price_paise
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

comment on function public.guard_store_product_price_band() is
  'Rejects >10x price swings by non-admin merchants. Admin bypass because clearance pricing is an admin decision. Complements the pre-existing store_products_check / inventory_check constraints, which stop invalid values rather than large ones.';

revoke all on function public.guard_store_product_price_band() from public, anon, authenticated;

drop trigger if exists trg_store_products_price_band on public.store_products;
create trigger trg_store_products_price_band
  before update of selling_price_paise
  on public.store_products
  for each row
  execute function public.guard_store_product_price_band();
