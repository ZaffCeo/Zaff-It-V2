-- 256_get_store_food_safety.sql
-- The PDP's Food Safety line: the selling store's FSSAI licence number.
--
-- `merchants` is owner/admin-readable only (002 `merchants_select_owner_or_admin`),
-- so the PDP cannot select fssai_license directly. This definer RPC exposes
-- exactly one public fact — the licence number a food seller is legally
-- required to display on its packaging anyway — plus the licensee name, and
-- only for an active store. No licence on file → NULL, and the app prints
-- nothing: an absent line must never look like a failed check.
--
-- Guard: scripts/test-sql-food-safety.mjs.

create or replace function public.get_store_food_safety(p_store_id uuid)
returns table (
  fssai_license text,
  licensee_name text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.fssai_license, m.business_name
    from public.stores s
    join public.merchants m on m.id = s.merchant_id
   where s.id = p_store_id
     and s.is_active;
$$;

comment on function public.get_store_food_safety(uuid) is
  'PDP Food Safety line: the store merchant''s FSSAI licence number (publicly displayed by law), or NULL when none is on file.';

revoke all on function public.get_store_food_safety(uuid) from public, anon;
grant execute on function public.get_store_food_safety(uuid) to anon, authenticated, service_role;
