# Map & location — free/open-source design

**Status:** design only. Nothing here is wired yet. Last verified numbers: **2026-11-26**.
**Scope:** the whole location surface — serviceability gate, address picker, live rider
map, ETA, and the admin radar — built so the app stays **₹0** until it has real users.

---

## 0. What the repo actually has today (measured, not assumed)

| Piece | Today | Gap |
|---|---|---|
| `expo-location` | installed, permission strings written, **never called** | no GPS read anywhere |
| `expo-notifications` | wired (`integrations/notifications/push.ts`) | fine |
| Map renderer | **none** | no map on any screen |
| `service_zones` | 5 km circle, `center_lat/lng + radius_meters` | circles only, no polygon |
| `stores.lat/lng` | seeded (41 stores in Makrana) | plain `DOUBLE PRECISION` |
| `addresses.lat/lng` | `DOUBLE PRECISION`, NOT NULL | same |
| `rider_locations` | table + 11 migrations reference it | **app never writes to it, never reads it** |
| Geo queries | haversine in PL/pgSQL (`023_w5_delivery_pricing.sql`) | no index, full scan |
| `geocode-makrana` | OSM Nominatim + 30-day cache + store fallback | good, keep |
| PostGIS | **not installed** | no spatial index |

So the data is already there. What is missing is **indexing, a renderer, a
write path for rider positions, and an ETA**.

---

## 1. The rule this design follows

> **Commercial use must be allowed on the free tier.**

That single sentence kills the obvious choice. **MapTiler's free plan is
non-commercial only** (5 000 sessions, logo required, pauses at the limit) and
Stadia's free plan is the same. Zaff-It is a business; building on a
non-commercial free tier means a licence problem on day one, not at scale.

---

## 2. The stack

| Layer | Choice | Licence | Free ceiling | Why |
|---|---|---|---|---|
| **Tiles** | **OpenFreeMap** (`tiles.openfreemap.org`) | ODbL data, self-hostable | **unlimited, no key, commercial OK**, no SLA | Only option that allows commercial use with no key and no cap. Donations-funded. |
| **Renderer** | **MapLibre GL** (`@maplibre/maplibre-react-native` / WebGL) | BSD-3 | n/a (library) | Mapbox fork, no licence fee, style URL swap = provider swap. |
| **Spatial index** | **PostGIS** on Supabase | GPL (Postgres ext) | included | `GEOGRAPHY(Point,4326)` + GiST. `ST_DWithin` for radius, `<->` for nearest. |
| **ETA / routing** | **OSRM**, `car` profile, Makrana bbox extract | BSD-2 | self-hosted, free | 5–20 ms/query on a city graph, ~2 GB RAM steady. Free-flow times (no traffic) — honest for a 5 km city. |
| **Geocoding** | keep **Nominatim** behind `geocode-makrana` | ODbL | 1 req/s, **no autocomplete from client** | The 30-day cache already makes this safe. Never call Nominatim from the app. |
| **Rider GPS** | `expo-location` + `watchPositionAsync` every 10 s | — | — | 10 s is the docs' own number for "follow on a map"; 1 s burns battery for nothing. |
| **Push** | `expo-notifications` → Expo Push → **FCM/APNs** | free | **unlimited**, 600/s per project | Already wired. FCM delivery is free at any scale. |
| **Host** (OSRM) | **Oracle Cloud Always Free** ARM | — | 2 OCPU / 12 GB, 10 TB egress | Enough for OSRM + a small API. ⚠️ see §6 risks. |

**Deliberately not used:** Google Maps (per-SKU billing, no caching), Mapbox
(licensed renderer + paid tiles), MapTiler/Stadia free tiers (non-commercial),
`tile.openstreetmap.org` (blocks production traffic), Nominatim direct from the
client (1 req/s and autocomplete is forbidden).

---

## 3. Database design

```sql
-- 090_geo_postgis.sql  (next free number — check before writing)
CREATE EXTENSION IF NOT EXISTS postgis SCHEMA extensions;

-- Keep the existing lat/lng columns. They are the source of truth and every
-- RPC already reads them. Add generated geography columns + GiST indexes on top.
ALTER TABLE public.stores
  ADD COLUMN location extensions.geography(POINT, 4326)
  GENERATED ALWAYS AS (extensions.ST_SetSRID(extensions.ST_MakePoint(lng, lat), 4326)::extensions.geography) STORED;

CREATE INDEX stores_location_gist ON public.stores USING GIST (location);

-- same for addresses, rider_locations, service_zones (polygon later)
```

Why generated columns and not rewriting the tables: **no RPC changes, no
backfill, no downtime**. The lat/lng columns stay exactly as every existing
query expects; the index exists for the new path.

### 3.1 The three queries that matter

```sql
-- (a) serviceability: is this address inside Makrana Central?
SELECT EXISTS (
  SELECT 1 FROM public.service_zones z
  WHERE z.is_active
    AND extensions.ST_DWithin(
      extensions.ST_SetSRID(extensions.ST_MakePoint($1, $2), 4326)::extensions.geography,
      z.center_geog, z.radius_meters)
);
-- 5 km circle today; polygon when a zone has geojson_polygon.

-- (b) nearest stores, gap-free:
SELECT id, name,
       extensions.ST_Distance(location, p) AS distance_m
FROM public.stores, (SELECT extensions.ST_SetSRID(extensions.ST_MakePoint($1,$2),4326)::extensions.geography AS p) o
WHERE is_active
  AND extensions.ST_DWithin(location, o.p, 10000)   -- index-aware filter
ORDER BY location <-> o.p                          -- index-assisted KNN
LIMIT 20;

-- (c) rider position upsert: one row per rider, not one per ping
INSERT INTO public.rider_locations (rider_id, delivery_task_id, lat, lng, heading, speed_mps, recorded_at)
VALUES ($1,$2,$3,$4,$5,$6, now())
ON CONFLICT (rider_id) DO UPDATE
  SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, heading = EXCLUDED.heading,
      speed_mps = EXCLUDED.speed_mps, recorded_at = now();
```

`rider_locations` currently has no unique key on `rider_id`. Ten-second pings
would otherwise add 8 640 rows/rider/day — **3 GB/month for 100 riders**. With
`ON CONFLICT (rider_id)` it stays one row per rider forever, and the history
lives in `delivery_tasks` (which already has `distance_meters`). If a track
history is ever wanted, add a separate `rider_track_history` written only on
delivery completion.

---

## 4. Screens (what the user actually sees)

### 4.1 Customer — "do you deliver to me?" (the highest-value one)

```
Home / checkout
   └─ LocationPill  ──tap──▶ AddressSheet
                                 ├─ "Use my location"  → expo-location, one shot
                                 ├─ Search (geocode-makrana, 30-day cache)
                                 └─ Saved addresses
                              ▼
                        ServiceabilityChip
                        ├─ ✅ "Makrana Central · 25–30 min"   (green)
                        └─ ⛔ "Not in our area yet" + nearest zone distance
```

Rules:
- **Never block the app on GPS.** Denied permission → address search still works;
  saved addresses render from cache. This is the "does not work in a basement" case.
- **One map, at checkout only.** A map on the address step, 200 px tall, marker
  draggable. Everything else is a list — maps on a 4-inch phone in a shop are noise.
- Coordinates come from the geocode cache, not from the device, unless the user
  taps "use my location".

### 4.2 Customer — live order tracking

```
OrderTrackingScreen
   ├─ status timeline (exists today, no map)
   ├─ Map (MapLibre, 240 px): store pin, address pin, rider pin
   └─ ETA: OSRM(store→address) + prep_time  (fallback: the 25–30 window)
```

Realtime: Supabase `postgres_changes` on `rider_locations` filtered by
`delivery_task_id`. Free tier allows **200 concurrent realtime connections** —
as a Makrana city app that is ~200 simultaneous trackers, i.e. several
thousand daily orders. When that is not enough, downgrade to 10 s polling:
**no map jitter, no connection cost.**

### 4.3 Rider — the write path (the piece that is missing entirely)

```
RiderTasksScreen
   └─ while on a delivery: watchPositionAsync(10 s, accuracy: Balanced)
        └─ upsert rider_locations  (offline queue in AsyncStorage, flush on reconnect)
```

Battery and data are the constraints, not bandwidth: 10 s × 3 h shift ≈ 1 080
upserts ≈ **~200 KB/day**. Pings stop when the task closes.

### 4.4 Admin radar

Existing `AdminOpsBoardScreen` gets a map tab: zones (circles/polygons), live
riders, and exception clusters. Admin stays English (§3.26), so no i18n work.

---

## 5. Doing it in passes (no deletions, gates stay green)

| Pass | Work | Gate added |
|---|---|---|
| **34** | Migration `090`: PostGIS in `extensions`, generated `location` columns + GiST on `stores`, `addresses`, `service_zones`; unique `rider_id` on `rider_locations` | `ST_DWithin` used somewhere; `EXPLAIN` shows Index Scan |
| **35** | `nearest_stores()` + `check_serviceability()` RPCs (replace haversine inline) | test: 5 km boundary, no-store case |
| **36** | `expo-location` first real use: one-shot fix, permission funnel, address autofill | permission-denied path test |
| **37** | MapLibre + OpenFreeMap on the address step only, OSM attribution on screen | style URL is OpenFreeMap; attribution string present |
| **38** | Rider GPS writer + offline queue + `rider_locations` upsert | no ping when task closed; queue flushes |
| **39** | Tracking map + realtime subscription + polling fallback | fallback path test |
| **40** | OSRM on Oracle ARM, Makrana extract, `ETA` edge function with 2 s timeout + window fallback | timeout returns the window, not an error |
| **41** | Admin radar map | — |

Each pass is one PR, same rules as 27–33: budgets tightened, one doc section,
tests pin behaviour, nothing deleted without asking.

---

## 6. Risks, written down before they bite

| Risk | Reality | Mitigation |
|---|---|---|
| **OpenFreeMap has no SLA** | Donations-funded, "no guarantees" | Style URL is one string. Keep **VersaTiles** as the second URL; fall back to a self-hosted Protomaps PMTiles file on R2 if both wobble. |
| **Oracle free ARM is a lottery** | Cut from 4/24 to 2/12 in June 2026; "out of host capacity" is chronic; idle instances reclaimed if CPU+net+mem all <20% for 7 days | OSRM on a 2 OCPU box is fine (~2 GB steady) and OSRM is not idle, so reclamation is unlikely. Alternative: Hetzner CX22 ~€4/mo — **the first unavoidable cost, and it is €4**. |
| **OSM has no traffic** | Free-flow only; rush hour is slower than OSRM says | Show OSRM ETA as the *lower* bound and the 25–30 window as the promise. Never promise a single minute. |
| **Nominatim 1 req/s** | Also forbids client autocomplete | Only through `geocode-makrana`; cache-first (already built). |
| **PostGIS in `public`** | Supabase warns: `spatial_ref_sys` exposed via Data API | `CREATE EXTENSION postgis SCHEMA extensions` — never `public`. This is the #1 Supabase geo footgun. |
| **Realtime 200 connections** | Free tier hard cap | Polling fallback is a config flag, not a rewrite. |
| **Battery drain** | 1 s GPS drains a rider's phone by lunch | 10 s + `Balanced` accuracy + stop on task close. |

---

## 7. Cost table — the whole location stack

| Item | Free tier | When it stops being free | Then |
|---|---|---|---|
| OpenFreeMap tiles | unlimited | never (no cap published) | self-host PMTiles on R2 (~1 GB per city, ~$0.02/mo storage) |
| MapLibre GL | unlimited | never | — |
| PostGIS + GiST | included in Supabase | DB 500 MB / 5 GB egress | Supabase Pro $25/mo |
| OSRM | self-hosted | when you need a second region | +€4/mo per region (Hetzner) |
| Nominatim via cache | free | 1 req/s upstream | cache hit-rate >95% at city scale; add Photon self-host only if needed |
| Expo Push / FCM | unlimited | never | — |
| Realtime | 200 connections | ~200 simultaneous trackers | polling (free) or Supabase Pro |

**Location adds ₹0/month at launch.** The first real cost is either Supabase
Pro (`$25`) when the DB/egress grows, or a `€4` VPS for OSRM — whichever comes
first, and both are one order of magnitude below the email/SMS bills.

---

## 8. What "done" looks like

- [ ] `EXPLAIN ANALYZE` on `nearest_stores()` shows `Index Scan`, not `Seq Scan`
- [ ] Denying location permission leaves every flow working
- [ ] A rider's phone sends a ping every 10 s **only** during an active delivery
- [ ] `rider_locations` stays at one row per rider after 1 000 pings (test)
- [ ] Killing OSRM makes the ETA fall back to the window, not to an error
- [ ] The map screen carries "© OpenStreetMap contributors" and the tile
      provider's credit — inside the visible map, not in a settings page
