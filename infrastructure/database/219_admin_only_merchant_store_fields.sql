-- 219: admin-only fields on merchants/stores (row 24, 2026-12-22 scan).
--
-- 060 (EXTAUDIT-6) revoked table-level UPDATE on merchants from authenticated
-- and re-granted only the business columns, so an owner could not touch
-- kyc_status / commission_bps. 073 then re-granted UPDATE on ALL tables to
-- authenticated, which silently superseded the column restriction: a shop
-- owner could mark their own business 'verified', set commission_bps to 0,
-- and flip is_active / is_house on their shop.
--
-- Column grants cannot express "owner yes, admin also yes" — the admin app
-- is signed in as authenticated too. A BEFORE UPDATE trigger can: protected
-- fields may only change for admins, the service role, or no-user contexts
-- (cron/migrations). Owners keep every business/store field the apps actually
-- send (name, hours, is_open toggle, GSTIN, ...).

create or replace function public.trg_guard_admin_only_fields()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_uid uuid := auth.uid();
begin
    if v_uid is null then
        return new; -- service role / cron / migrations
    end if;
    if public.is_admin() then
        return new;
    end if;

    if tg_table_name = 'merchants' then
        if new.kyc_status is distinct from old.kyc_status
           or new.commission_bps is distinct from old.commission_bps
           or new.is_active is distinct from old.is_active
           or new.owner_user_id is distinct from old.owner_user_id
           or new.is_house is distinct from old.is_house
           or new.is_demo is distinct from old.is_demo then
            raise exception 'admin_only_field: verification, commission, activation and ownership are set by Zaff, not the shop'
                using errcode = '42501';
        end if;
    elsif tg_table_name = 'stores' then
        if new.is_active is distinct from old.is_active
           or new.is_house is distinct from old.is_house
           or new.is_demo is distinct from old.is_demo
           or new.merchant_id is distinct from old.merchant_id
           or new.fulfillment_type is distinct from old.fulfillment_type then
            raise exception 'admin_only_field: activation, house/demo flags and ownership are set by Zaff, not the shop'
                using errcode = '42501';
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists trg_guard_admin_only_fields_merchants on public.merchants;
create trigger trg_guard_admin_only_fields_merchants
    before update on public.merchants
    for each row execute function public.trg_guard_admin_only_fields();

drop trigger if exists trg_guard_admin_only_fields_stores on public.stores;
create trigger trg_guard_admin_only_fields_stores
    before update on public.stores
    for each row execute function public.trg_guard_admin_only_fields();

revoke all on function public.trg_guard_admin_only_fields() from public, anon, authenticated;
