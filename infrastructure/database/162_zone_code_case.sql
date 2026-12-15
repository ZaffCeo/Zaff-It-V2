-- ===========================================================================
-- ZAFF-IT Migration 162: 161 lowercased zone codes, and prod's codes are not lower
-- ---------------------------------------------------------------------------
-- 161 did `v_code := lower(trim(p_code))` and matched on `code = v_code`. The two
-- zones already on production are `MKN-CENTRAL` and `MKN-BORAWAR-IND` — so
-- `admin_upsert_zone('MKN-CENTRAL', …)` would have missed the existing row and
-- **created a second Central zone** next to it, quietly splitting stores and
-- orders across two rows with the same meaning.
--
-- The fix is small and it is the rule that matters:
--
--   - codes keep the case they were written in (they are identifiers, and
--     production already uses upper case);
--   - the existence check is case-insensitive, so a case-variant can never
--     become a second zone;
--   - an update never rewrites the stored code — only its details.
--
-- Everything else (admin gate, validation, fees required on create, `null` keeps
-- the current number) is unchanged from 161.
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
    v_code text := trim(coalesce(p_code, ''));
    v_id uuid;
    v_stored_code text;
    v_created boolean := false;
begin
    if not public.is_admin() then
        raise exception 'Admin only';
    end if;

    if v_code !~ '^[A-Za-z0-9][A-Za-z0-9-]{2,39}$' then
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
    if p_radius_meters is null or p_radius_meters < 500 or p_radius_meters > 50000 then
        raise exception 'Zone radius must be 500-50000 metres';
    end if;
    if p_base_delivery_fee_paise is not null and p_base_delivery_fee_paise < 0 then
        raise exception 'Delivery fee cannot be negative';
    end if;
    if p_free_delivery_threshold_paise is not null and p_free_delivery_threshold_paise < 0 then
        raise exception 'Free-delivery threshold cannot be negative';
    end if;

    /* case-insensitive: a case variant is the same zone, never a second one */
    select z.id, z.code
      into v_id, v_stored_code
      from public.service_zones z
     where lower(z.code) = lower(v_code);

    if v_id is not null then
        update public.service_zones
           set name = trim(p_name),
               city = trim(p_city),
               state = coalesce(nullif(trim(p_state), ''), state),
               center_lat = p_center_lat,
               center_lng = p_center_lng,
               radius_meters = p_radius_meters,
               base_delivery_fee_paise = coalesce(
                   p_base_delivery_fee_paise, base_delivery_fee_paise
               ),
               free_delivery_threshold_paise = coalesce(
                   p_free_delivery_threshold_paise, free_delivery_threshold_paise
               ),
               geojson_polygon = coalesce(p_geojson_polygon, geojson_polygon),
               is_active = coalesce(p_is_active, is_active),
               updated_at = now()
         where id = v_id;
    else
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
        returning id, code into v_id, v_stored_code;
        v_created := true;
    end if;

    return jsonb_build_object('id', v_id, 'code', v_stored_code, 'created', v_created);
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
