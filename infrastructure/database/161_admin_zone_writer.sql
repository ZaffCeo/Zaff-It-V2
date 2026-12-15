-- ===========================================================================
-- ZAFF-IT Migration 161: a zone becomes a row a founder creates, not a migration
-- ---------------------------------------------------------------------------
-- Makrana's zone came from `004_seed_makrana.sql`. Borawar is the next town, and
-- the honest state of the repo is that there is no way to add one: `service_zones`
-- has no writer — no RPC, no admin console path — so a second zone today means
-- hand-written SQL on production.
--
-- This is that writer, and nothing else:
--
--   `admin_upsert_zone(code, …)`  admin-only, validated, idempotent by `code`
--
-- ## The money boundary, in code
--
-- Base delivery fee and the free-delivery threshold are *founder* decisions. So
-- creating a zone **requires both numbers explicitly** — there is no silent
-- default to inherit, because a zone created with a placeholder fee is a zone
-- charging the wrong amount until someone notices. On an update, passing `null`
-- keeps the current number instead of resetting it.
--
-- ## What this does NOT do
--
-- It does not choose Borawar's fees, radius or centre — those are the founder's
-- numbers, and this migration has none of them. It does not build the admin
-- screen; the console can call this RPC as-is. It does not move existing stores
-- or riders into a new zone: `stores.service_zone_id` and rider duty stay where
-- they are until someone reassigns them, which is a data change, not a schema one.
-- ===========================================================================

create or replace function public.admin_upsert_zone(
    p_code text,
    p_name text,
    p_city text,
    p_center_lat double precision,
    p_center_lng double precision,
    p_radius_meters integer,
    p_base_delivery_fee_paise integer default null,
    p_free_delivery_threshold_paise integer default null,
    p_state text default 'Rajasthan',
    p_geojson_polygon jsonb default null,
    p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
as $$
declare
    v_code text := lower(trim(coalesce(p_code, '')));
    v_id uuid;
    v_created boolean := false;
    v_exists boolean;
begin
    if not public.is_admin() then
        raise exception 'Admin only';
    end if;

    if v_code !~ '^[a-z0-9][a-z0-9-]{2,39}$' then
        raise exception 'Invalid zone code';
    end if;
    if coalesce(length(trim(p_name)), 0) < 2 then
        raise exception 'Zone name required';
    end if;
    if coalesce(length(trim(p_city)), 0) < 2 then
        raise exception 'Zone city required';
    end if;
    if p_center_lat is null or p_center_lat not between -90 and 90 then
        raise exception 'Invalid centre latitude';
    end if;
    if p_center_lng is null or p_center_lng not between -180 and 180 then
        raise exception 'Invalid centre longitude';
    end if;
    /* under 500 m is a building, over 50 km is a district — neither is a delivery zone */
    if p_radius_meters is null or p_radius_meters < 500 or p_radius_meters > 50000 then
        raise exception 'Zone radius must be 500-50000 metres';
    end if;
    if p_base_delivery_fee_paise is not null and p_base_delivery_fee_paise < 0 then
        raise exception 'Delivery fee cannot be negative';
    end if;
    if p_free_delivery_threshold_paise is not null and p_free_delivery_threshold_paise < 0 then
        raise exception 'Free-delivery threshold cannot be negative';
    end if;

    select exists (select 1 from public.service_zones z where z.code = v_code) into v_exists;

    if v_exists then
        update public.service_zones
           set name = trim(p_name),
               city = trim(p_city),
               state = coalesce(nullif(trim(p_state), ''), state),
               center_lat = p_center_lat,
               center_lng = p_center_lng,
               radius_meters = p_radius_meters,
               /* null keeps the current number: an update must not reset a fee */
               base_delivery_fee_paise = coalesce(
                   p_base_delivery_fee_paise, base_delivery_fee_paise
               ),
               free_delivery_threshold_paise = coalesce(
                   p_free_delivery_threshold_paise, free_delivery_threshold_paise
               ),
               geojson_polygon = coalesce(p_geojson_polygon, geojson_polygon),
               is_active = coalesce(p_is_active, is_active),
               updated_at = now()
         where code = v_code
        returning id into v_id;
    else
        /* a new zone has no fee to inherit — the number is supplied, not guessed */
        if p_base_delivery_fee_paise is null or p_free_delivery_threshold_paise is null then
            raise exception 'Base delivery fee and free-delivery threshold are required for a new zone';
        end if;
        insert into public.service_zones (
            code, name, city, state, center_lat, center_lng, radius_meters,
            base_delivery_fee_paise, free_delivery_threshold_paise,
            geojson_polygon, is_active
        ) values (
            v_code, trim(p_name), trim(p_city),
            coalesce(nullif(trim(p_state), ''), 'Rajasthan'),
            p_center_lat, p_center_lng, p_radius_meters,
            p_base_delivery_fee_paise, p_free_delivery_threshold_paise,
            p_geojson_polygon, coalesce(p_is_active, true)
        )
        returning id into v_id;
        v_created := true;
    end if;

    return jsonb_build_object('id', v_id, 'code', v_code, 'created', v_created);
end;
$$;

revoke all on function public.admin_upsert_zone(
    text, text, text, double precision, double precision, integer,
    integer, integer, text, jsonb, boolean
) from public, anon;
grant execute on function public.admin_upsert_zone(
    text, text, text, double precision, double precision, integer,
    integer, integer, text, jsonb, boolean
) to authenticated;
