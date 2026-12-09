import { BRAND_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';

/**
 * The map page as a string — pure, and therefore testable without a renderer.
 *
 * Split out of `LiveRouteMap.tsx` for the same reason `orderStatus.ts` split out
 * of the orders screen: the `node:test` suites import source directly and cannot
 * load a `.tsx` module (no JSX transform), while everything that can actually be
 * wrong in a WebView map is a string problem. Keeping it here means the escaping,
 * the `0,0` handling and the CSP are covered by tests instead of by review.
 */

/**
 * The tile server. One place to change when this outgrows the pilot.
 *
 * OpenStreetMap's public tiles: no key, no account, usage policy applies. Swap
 * for a commercial/self-hosted provider before volume grows — nothing else in
 * this file needs to change.
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Leaflet, pinned by exact version from a CDN. The only remote script. */
const LEAFLET_VERSION = '1.9.4';
const LEAFLET_JS = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
const LEAFLET_CSS = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;

export interface MapPoint {
  lat: number;
  lng: number;
  /** Shown in the popup and used as the accessible name. */
  label: string;
  tone: 'store' | 'customer';
}

export interface LiveRouteMapProps {
  points: MapPoint[];
  /** Straight-line distance, already computed by the caller. */
  distanceKm?: number;
  height?: number;
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
  /** Set when the coordinates are missing or zero — see `hasUsableCoordinates`. */
  unavailableLabel?: string;
}

/**
 * Are these coordinates worth drawing?
 *
 * The data layer defaults missing coordinates to `0` (`store?.lat ?? 0`), and
 * `0,0` is a real place in the Atlantic. Drawing it would show a rider a map of
 * the Gulf of Guinea for their Makrana delivery, so a zero — or anything outside
 * a sane latitude/longitude range — is treated as "no map" rather than as a
 * point. The caller renders the honest fallback instead.
 */
export function hasUsableCoordinates(points: readonly { lat: number; lng: number }[]): boolean {
  if (points.length === 0) return false;
  return points.every(
    (p) =>
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lng) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lng) <= 180 &&
      !(p.lat === 0 && p.lng === 0),
  );
}

/**
 * Escapes a string for safe interpolation into HTML text.
 *
 * `esc` is not the only defence: the points are also handed to the page as
 * **JSON inside a `<script>`**, where HTML escaping is not the right tool at all
 * — a `</script>` anywhere in a label ends the script block no matter how the
 * angle brackets inside a JSON string are written. `forScript` handles that case
 * separately, because a merchant naming their shop `</script><script>…` is not a
 * hypothetical: shop names are free text and already shown in three surfaces.
 */
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );

/**
 * Serialise a value for embedding inside a `<script>` block.
 *
 * `JSON.stringify` alone is unsafe here: it leaves `<` intact, so any string
 * containing `</script>` closes the block early and everything after it is
 * parsed as HTML. Escaping `<`, `>` and `&` as unicode escapes keeps the value
 * byte-identical after parsing while making the sequence impossible to form.
 */
const forScript = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, '\u003c').replace(/>/g, '\u003e').replace(/&/g, '\u0026');

/**
 * The page. Pure string building, which is why it lives outside the component:
 * it can be asserted on without a renderer.
 */
export function buildMapHtml(points: MapPoint[], distanceKm?: number): string {
  /*
   * One colour pair, matching the brand: gold for the store the rider is
   * collecting from, white for the customer. Resolved here rather than in the
   * page because the page has no access to the app's token module — this is the
   * one place a colour is duplicated, so it is written once, above.
   */
  const TONE_COLOUR = {
    store: BRAND_COLORS.goldenYellow,
    customer: SURFACE_DARK.textPrimary,
  } as const;
  const safePoints = points.map((p) => ({
    lat: p.lat,
    lng: p.lng,
    label: esc(p.label),
    colour: TONE_COLOUR[p.tone],
  }));
  const centre = {
    lat: safePoints.reduce((n, p) => n + p.lat, 0) / Math.max(1, safePoints.length),
    lng: safePoints.reduce((n, p) => n + p.lng, 0) / Math.max(1, safePoints.length),
  };

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta http-equiv="Content-Security-Policy"
        content="default-src 'none'; style-src ${LEAFLET_CSS} 'unsafe-inline'; script-src ${LEAFLET_JS}; img-src https://tile.openstreetmap.org https://*.tile.openstreetmap.org data:; connect-src https://tile.openstreetmap.org https://*.tile.openstreetmap.org;" />
  <link rel="stylesheet" href="${LEAFLET_CSS}" />
  <style>
    html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: ${SURFACE_DARK.canvasLowest}; }
    .leaflet-container { font: inherit; }
    /* The popups are the only place text appears; keep them dark-mode legible. */
    .leaflet-popup-content-wrapper { background: ${SURFACE_DARK.surface2}; color: ${SURFACE_DARK.textPrimary}; border-radius: 12px; }
    .leaflet-popup-tip { background: ${SURFACE_DARK.surface2}; }
    .pin { width: 20px; height: 20px; border-radius: 50%; border: 3px solid ${SURFACE_DARK.canvasLowest}; }
    .dist { position: absolute; z-index: 999; left: 10px; top: 10px; padding: 6px 12px;
            border-radius: 999px; background: ${SURFACE_DARK.canvasLowest}; color: ${SURFACE_DARK.textPrimary};
            font: 600 13px system-ui, -apple-system, sans-serif; }
  </style>
</head>
<body>
  <div id="map"></div>
  ${typeof distanceKm === 'number' ? `<div class="dist">${esc(String(distanceKm))} km</div>` : ''}
  <script src="${LEAFLET_JS}"></script>
  <script>
    (function () {
      var points = ${forScript(safePoints)};
      var map = L.map('map', { zoomControl: false, attributionControl: true, tap: false })
                 .setView([${centre.lat}, ${centre.lng}], 14);
      L.tileLayer(${forScript(OSM_TILE_URL)}, {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      var markers = points.map(function (p) {
        var icon = L.divIcon({
          className: '',
          html: '<div class="pin" style="background:' + p.colour + '"></div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10]
        });
        return L.marker([p.lat, p.lng], { icon: icon, title: p.label })
                .addTo(map)
                .bindPopup(p.label);
      });

      if (markers.length > 1) {
        map.fitBounds(L.featureGroup(markers).getBounds(), { padding: [28, 28], maxZoom: 16 });
      } else if (markers.length === 1) {
        map.setView([points[0].lat, points[0].lng], 15);
      }
    })();
  </script>
</body>
</html>`;
}
