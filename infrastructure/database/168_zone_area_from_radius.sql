-- 168 — a zone's area is the circle it already promises
--
-- 167 added `service_zones.area` expecting a GeoJSON polygon, and the backfill
-- wrote zero rows: both live zones have `geojson_polygon = NULL`. Serviceability
-- today is decided by `center_*` + `radius_meters`, so the polygon column was
-- modelled for a future nobody has supplied, and `zone_for_point()` answered null
-- for every address in Makrana — a silent "we don't deliver here" for the whole
-- town.
--
-- So the trigger now derives the area from what the zone actually says:
--
--   polygon, when one is supplied   →  that shape, exactly
--   otherwise                       →  a circle of `radius_meters` around the
--                                      centre, which is the promise the config
--                                      already makes
--
-- The circle is a stopgap, not a fantasy: it is the same rule the app applies
-- today in JavaScript (`distance(center, address) <= radius`), just moved into an
-- index instead of a client loop. When a real boundary arrives it wins, because
-- the CASE checks it first.
CREATE OR REPLACE FUNCTION public.sync_zone_area()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  NEW.area := CASE
    WHEN NEW.geojson_polygon IS NOT NULL AND NEW.geojson_polygon <> 'null'::jsonb
      THEN extensions.ST_Multi(
        extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON(NEW.geojson_polygon::text), 4326)
      )::extensions.geography
    WHEN NEW.center_lat IS NOT NULL AND NEW.center_lng IS NOT NULL AND NEW.radius_meters IS NOT NULL
      THEN extensions.ST_Buffer(
        extensions.ST_SetSRID(extensions.ST_MakePoint(NEW.center_lng, NEW.center_lat), 4326)::extensions.geography,
        NEW.radius_meters
      )
    ELSE NULL
  END;
  RETURN NEW;
EXCEPTION
  WHEN others THEN
    /* A malformed polygon must not block saving the zone; fall back to the circle. */
    NEW.area := CASE
      WHEN NEW.center_lat IS NOT NULL AND NEW.center_lng IS NOT NULL AND NEW.radius_meters IS NOT NULL
        THEN extensions.ST_Buffer(
          extensions.ST_SetSRID(extensions.ST_MakePoint(NEW.center_lng, NEW.center_lat), 4326)::extensions.geography,
          NEW.radius_meters
        )
      ELSE NULL
    END;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS service_zones_sync_area ON public.service_zones;
CREATE TRIGGER service_zones_sync_area
  BEFORE INSERT OR UPDATE OF geojson_polygon, center_lat, center_lng, radius_meters
  ON public.service_zones
  FOR EACH ROW EXECUTE FUNCTION public.sync_zone_area();

UPDATE public.service_zones SET radius_meters = radius_meters;
