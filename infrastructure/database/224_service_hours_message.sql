-- 224: fix the closed-shop message format (row 47, 2026-12-22 scan).
--
-- 024 used Python-style '%:02s' placeholders, which PostgreSQL does not
-- substitute: customers saw "Store is outside service hours
-- (00:00:00:02s-00:01:00:02s ISTs)". Times now print via %s (ISO time).
-- The guard body is otherwise unchanged from 024.

CREATE OR REPLACE FUNCTION public.orders_service_hours_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_zone public.service_zones%ROWTYPE;
    v_store_fulfillment TEXT;
    v_ist_now TIME;
BEGIN
    SELECT * INTO v_zone FROM public.service_zones
    WHERE id = NEW.service_zone_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Service zone not found for order';
    END IF;

    SELECT fulfillment_type INTO v_store_fulfillment
    FROM public.stores WHERE id = NEW.store_id;

    v_ist_now := (now() AT TIME ZONE 'Asia/Kolkata')::TIME;

    -- Day window: 06:00-21:00. Night extension: only dark_store (kwick) orders,
    -- continuous 06:00 -> night_close_time (next day, e.g. 01:00).
    IF (v_ist_now >= v_zone.service_open_time AND v_ist_now < v_zone.service_close_time)
       OR (
           v_zone.night_close_time IS NOT NULL
           AND v_store_fulfillment = 'dark_store'
           AND (v_ist_now >= v_zone.service_open_time OR v_ist_now < v_zone.night_close_time)
       ) THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Store is outside service hours (%s-%s IST%s)',
        v_zone.service_open_time, v_zone.service_close_time,
        CASE WHEN v_zone.night_close_time IS NOT NULL
             THEN ' (kwick till ' || v_zone.night_close_time || ')'
             ELSE '' END;
END;
$function$;
