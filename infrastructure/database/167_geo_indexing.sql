-- 167 — geography we can actually index
--
-- Superseded in one detail by 168: `sync_zone_area()` here expects a GeoJSON polygon,
-- and both live zones have none, so it is redefined there to fall back to the
-- zone's own radius circle.
--
-- Today the app asks for *every* store and filters distances in the client, and
-- serviceability is answered by reading a polygon and doing point-in-polygon in
-- JavaScript. Both work at five shops and one zone. Neither survives fifty shops
-- in three towns: the first becomes 50 rows over the wire on every home render,
-- the second becomes a loop over polygons on a phone.
--
-- This migration puts the two shapes Postgres can index next to the numbers we
-- already store, so "which shop is near you" and "which zone is this address in"
-- are index lookups instead of client work:
--
--   stores.geo          geography(Point)      GIST  → `geo <-> point` KNN
--   service_zones.area  geography(MultiPolygon) GIST → ST_Covers(point)
--
-- Coordinates stay the source of truth (`lat`/`lng`, written by the apps); the
-- geography columns are kept in sync by triggers so no caller has to know they
-- exist, and a null coordinate stays null rather than becoming the Gulf of Guinea
-- at (0,0) — the classic geocoder bug that puts every unaddressed shop in the
-- Atlantic.
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS geo extensions.geography(Point, 4326);

ALTER TABLE public.service_zones
  ADD COLUMN IF NOT EXISTS area extensions.geography(MultiPolygon, 4326);

CREATE OR REPLACE FUNCTION public.sync_store_geo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  NEW.geo := CASE
    WHEN NEW.lat IS NULL OR NEW.lng IS NULL THEN NULL
    WHEN NEW.lat BETWEEN -90 AND 90 AND NEW.lng BETWEEN -180 AND 180
      THEN extensions.ST_SetSRID(extensions.ST_MakePoint(NEW.lng, NEW.lat), 4326)::extensions.geography
    ELSE NULL
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_zone_area()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  NEW.area := CASE
    WHEN NEW.geojson_polygon IS NULL OR NEW.geojson_polygon = 'null'::jsonb THEN NULL
    ELSE extensions.ST_Multi(
      extensions.ST_SetSRID(
        extensions.ST_GeomFromGeoJSON(NEW.geojson_polygon::text), 4326
      )
    )::extensions.geography
  END;
  RETURN NEW;
EXCEPTION
  WHEN others THEN
    /* A malformed polygon must not block saving the zone itself; the zone simply
     * has no indexed shape until someone fixes the GeoJSON. */
    NEW.area := NULL;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stores_sync_geo ON public.stores;
CREATE TRIGGER stores_sync_geo
  BEFORE INSERT OR UPDATE OF lat, lng ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.sync_store_geo();

DROP TRIGGER IF EXISTS service_zones_sync_area ON public.service_zones;
CREATE TRIGGER service_zones_sync_area
  BEFORE INSERT OR UPDATE OF geojson_polygon ON public.service_zones
  FOR EACH ROW EXECUTE FUNCTION public.sync_zone_area();

/* Backfill: touch the columns the triggers watch, so the triggers do the maths. */
UPDATE public.stores SET lat = lat WHERE geo IS NULL AND lat IS NOT NULL AND lng IS NOT NULL;
UPDATE public.service_zones SET geojson_polygon = geojson_polygon WHERE area IS NULL AND geojson_polygon IS NOT NULL;

CREATE INDEX IF NOT EXISTS stores_geo_gix ON public.stores USING gist (geo);
CREATE INDEX IF NOT EXISTS service_zones_area_gix ON public.service_zones USING gist (area);

COMMENT ON COLUMN public.stores.geo IS
  'Derived from lat/lng by stores_sync_geo(); GIST-indexed for nearby-store KNN.';
COMMENT ON COLUMN public.service_zones.area IS
  'Derived from geojson_polygon by service_zones_sync_area(); GIST-indexed for ST_Covers.';

/**
 * Shops within `p_radius_m` of a point, nearest first.
 *
 * `<->` is the KNN operator: with the GIST index it walks the index in distance
 * order, so the LIMIT stops the scan early instead of computing a distance for
 * every row.
 */
CREATE OR REPLACE FUNCTION public.nearby_stores(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_m INTEGER DEFAULT 5000,
  p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  distance_m DOUBLE PRECISION,
  is_open BOOLEAN,
  prep_time_minutes INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT s.id, s.name, s.slug,
         extensions.ST_Distance(s.geo, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography) AS distance_m,
         s.is_open, s.prep_time_minutes
  FROM public.stores s
  WHERE s.geo IS NOT NULL
    AND s.is_active
    AND s.is_demo = false
    AND extensions.ST_DWithin(s.geo, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography, p_radius_m)
  ORDER BY s.geo <-> extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography
  LIMIT p_limit;
$$;

/** The zone that serves a point, or null. Index-backed point-in-polygon. */
CREATE OR REPLACE FUNCTION public.zone_for_point(p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION)
RETURNS TABLE (id UUID, code TEXT, name TEXT, city TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT z.id, z.code, z.name, z.city
  FROM public.service_zones z
  WHERE z.is_active
    AND z.area IS NOT NULL
    AND extensions.ST_Covers(z.area, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.nearby_stores(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.zone_for_point(DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nearby_stores(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.zone_for_point(DOUBLE PRECISION, DOUBLE PRECISION) TO anon, authenticated, service_role;
