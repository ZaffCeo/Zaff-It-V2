/**
 * ZAFFMAP — the map surface the rider app draws, and the one switch that turns it
 * into a fully self-hosted map.
 *
 * ## Why this file exists separately from the page builder
 *
 * The page (`zaffMapHtml.ts`) is pure string work and can be asserted on without
 * a renderer. Everything that is a *deployment decision* — which tile server,
 * which credit line, which patch of earth is on screen — is here instead, so a
 * change of provider is a change of configuration rather than a change of the
 * page that draws pins.
 *
 * ## "Can we make 100% our own map?"
 *
 * Three different things get called "our own map", and they have different
 * answers. Read `docs/ZAFFMAP.md` for the full version; the short one:
 *
 *  1. **Rendering and branding — ours today.** No Google SDK, no API key, no
 *     Play Services, no bill. The page, the pins, the route line, the bottom
 *     strip that says ZAFFMAP are all ours.
 *  2. **Tiles — can be ours.** `EXPO_PUBLIC_ZAFFMAP_TILE_URL` points the same
 *     page at tiles we generate from an OpenStreetMap extract of the
 *     Makrana–Borawar box and serve from our own bucket. No per-view cost, and
 *     the same file works offline if the tiles ship inside the APK.
 *  3. **Data — not ours, and cannot honestly become ours for free.** The road
 *     geometry comes from OpenStreetMap (ODbL). Self-hosting the tiles does not
 *     remove the credit; only a commercial data licence or our own survey would,
 *     and both cost more than a pilot town justifies.
 *
 * So the credit below is not decoration and not a placeholder: **removing it
 * would be a licence violation**, not a branding improvement. ZAFFMAP is the
 * brand; `(c) OpenStreetMap` is the receipt. Both live on the same strip, which is
 * exactly the strip the founder asked to brand.
 *
 * ## Why these bounds
 *
 * The pilot is two towns: Makrana and Borawar, roughly 4 km apart on the same
 * road. Pinning the map to their bounding box means a rider can never drag into
 * a grey void and conclude the map is broken, and it keeps `fitBounds` honest
 * when an order's coordinates are mangled.
 *
 * Coordinates: Makrana 27.0437 N, 74.7241 E (town centre); Borawar 27.0200 N,
 * 74.6800 E (Wikipedia 27.017 N, 74.683 E; Apple Maps 27.0243 N, 74.6781 E —
 * the box below contains both readings).
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export const ZAFFMAP_BRAND = 'ZAFFMAP';

/** The two towns this map ships for. Displayed on the strip, and used in copy. */
export const ZAFFMAP_REGION_NAME = 'MAKRANA · BORAWAR';

export const MAKRANA: LatLng = { lat: 27.0437, lng: 74.7241 };
export const BORAWAR: LatLng = { lat: 27.02, lng: 74.68 };

/**
 * The two towns, as labels the map can draw.
 *
 * A service-area map needs place names, not pins: "Makrana" and "Borawar" are the
 * only two answers a customer or a rider needs from it, and a town name on a 150
 * px card is more useful than a dot with no name.
 */
export const ZAFFMAP_TOWNS = [
  { name: 'MAKRANA', ...MAKRANA },
  { name: 'BORAWAR', ...BORAWAR },
] as const satisfies readonly { name: string; lat: number; lng: number }[];

/**
 * The box the map is allowed to show.
 *
 * Wide enough to hold both towns with a couple of kilometres of the road between
 * them, tight enough that a stray fit-to-bounds cannot zoom out to Rajasthan.
 */
export const ZAFFMAP_BOUNDS = {
  south: 26.955,
  west: 74.615,
  north: 27.095,
  east: 74.8,
} as const;

export const ZAFFMAP_CENTER: LatLng = {
  lat: (ZAFFMAP_BOUNDS.south + ZAFFMAP_BOUNDS.north) / 2,
  lng: (ZAFFMAP_BOUNDS.west + ZAFFMAP_BOUNDS.east) / 2,
};

/**
 * Zoom band. 11 is the whole box at phone width; 18 is "which side of the
 * street". Above 19 OpenStreetMap-derived raster stops having real detail, and
 * drawing stretched pixels pretends otherwise.
 */
export const ZAFFMAP_MIN_ZOOM = 11;
export const ZAFFMAP_MAX_ZOOM = 18;

/** The public OSM tile server — pilot only, and the default. */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * The tile template in force for this build.
 *
 * Read at bundle time (Expo inlines `EXPO_PUBLIC_*`), so pointing ZAFFMAP at our
 * own tiles is an environment change plus a rebuild — no code change, and no
 * second hard-coded URL to drift. Anything falsy or not `https:` falls back to
 * the default rather than producing a map that silently loads nothing.
 */
export function resolveTileUrl(
  override: string | undefined = process.env.EXPO_PUBLIC_ZAFFMAP_TILE_URL,
): string {
  const candidate = (override ?? '').trim();
  /* A page served from `about:blank` cannot fetch http:// (mixed content). */
  if (!candidate || !/^https:\/\//i.test(candidate)) return OSM_TILE_URL;
  if (!/\{z\}/.test(candidate) || !/\{x\}/.test(candidate) || !/\{y\}/.test(candidate)) {
    return OSM_TILE_URL;
  }
  return candidate;
}

/**
 * The credit line under the brand.
 *
 * Default is the ODbL-required credit for OpenStreetMap-derived data. A
 * commercial provider sets its own string through the environment — the page
 * never hard-codes one, because a hard-coded credit is the thing that goes stale
 * when the tiles change and nobody notices for a year.
 */
export function resolveCredit(
  override: string | undefined = process.env.EXPO_PUBLIC_ZAFFMAP_CREDIT,
): string {
  const candidate = (override ?? '').trim();
  /* `\u00a9` rather than the glyph: the source stays ASCII for the emoji ratchet. */
  return candidate.length > 0 ? candidate : '\u00a9 OpenStreetMap';
}

/** True when this build points at tiles we serve ourselves. */
export function isSelfHosted(
  override: string | undefined = process.env.EXPO_PUBLIC_ZAFFMAP_TILE_URL,
): boolean {
  return resolveTileUrl(override) !== OSM_TILE_URL;
}

/**
 * Hostnames a tile template can reach, for the page's Content-Security-Policy.
 *
 * Leaflet supports a `{s}` subdomain slot (`a.tile…`, `b.tile…`). A CSP that
 * names only the literal host would block two of the three subdomains, so the
 * wildcard form is emitted alongside it. Everything else in the template is
 * discarded — a CSP is a list of origins, not a URL.
 */
export function tileCspOrigins(tileUrl: string): string[] {
  let host: string;
  try {
    host = new URL(tileUrl.replace(/\{[^}]*\}/g, '0')).hostname;
  } catch {
    return ['https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'];
  }
  // `0.tile.example.com` loses its leftmost label for the wildcard form.
  const bare = host.replace(/^[a-z0-9-]+\./i, '');
  return host === bare ? [`https://${host}`] : [`https://${host}`, `https://*.${bare}`];
}
