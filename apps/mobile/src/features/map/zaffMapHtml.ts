/**
 * ZAFFMAP — the page itself.
 *
 * A Leaflet page inside a WebView, drawn with our own pins, our own route line,
 * and our own bottom strip where a Google map would put its logo. Pure string
 * building on purpose: everything that can go wrong here is a string problem
 * (escaping, a tile host, a missing credit, `0,0`), and strings are testable
 * without a renderer or a device.
 *
 * ## The strip at the bottom
 *
 * ```
 *  ◈ ZAFFMAP  ·  (c) OpenStreetMap            MAKRANA · BORAWAR
 * ```
 *
 * The brand is ours. The credit is OpenStreetMap's, and it stays: the tiles are
 * derived from OSM data under ODbL, and a self-hosted tile server does not change
 * that — only a commercial licence or an own survey would. See
 * `docs/ZAFFMAP.md`. Leaflet's own attribution control is disabled because this
 * strip *is* the attribution: visible, permanent, and not something a rider can
 * pinch away.
 *
 * ## The one CSP exemption, and why it is not a hole
 *
 * `script-src` allows `'unsafe-inline'` for this page only. The page's entire
 * script is our own string, and every value that reaches it passes `forScript`
 * (which turns `<` and `>` into unicode escapes), so there is no untrusted
 * interpolation into script context. The alternative — a nonce — is not
 * dependable in a `<meta>` policy, and a policy that silently blocks the page's
 * own script is a blank map that looks like a broken tile server. The CDN is
 * still pinned by exact version and path; `default-src 'none'` still closes
 * everything else.
 *
 * ## Why the map is bounded
 *
 * The pilot is Makrana and Borawar. Panning out to a grey planet makes a working
 * map look broken, and it is the most common way a map "fails" in a town pilot.
 * `maxBounds` + `maxBoundsViscosity: 1.0` makes the box a wall, not a suggestion.
 */
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM, SURFACE_DARK } from '@zaff-it/shared/tokens';

import {
  ZAFFMAP_BOUNDS,
  ZAFFMAP_BRAND,
  ZAFFMAP_CENTER,
  ZAFFMAP_MAX_ZOOM,
  ZAFFMAP_MIN_ZOOM,
  ZAFFMAP_REGION_NAME,
  ZAFFMAP_TOWNS,
  resolveCredit,
  resolveTileUrl,
  tileCspOrigins,
  type LatLng,
} from './zaffMapConfig.ts';

/** Leaflet, pinned by exact version from a CDN. The only remote script. */
export const LEAFLET_VERSION = '1.9.4';
export const LEAFLET_JS = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
export const LEAFLET_CSS = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;

export interface MapPoint {
  lat: number;
  lng: number;
  /** Shown in the popup and used as the accessible name. */
  label: string;
  tone: 'store' | 'customer';
}

export interface ZaffMapOptions {
  /** Straight-line distance, already computed by the caller. */
  distanceKm?: number;
  /** Optional custom floating pill copy (e.g. "1.2 km away • 14 min"). */
  floatingLabel?: string;
  /** The rider's own position, when the app has one. */
  rider?: LatLng | null;
  /** Deployment overrides — the defaults read the Expo environment. */
  tileUrl?: string;
  credit?: string;
  /** Visual surface: dark (rider/merchant default) or cream (customer order tracking). */
  variant?: 'dark' | 'cream';
  /**
   * A card, not a screen: no zoom buttons, an 18 px strip, smaller type, and the
   * whole service area framed — for a 150 px map shown *beside* something else.
   */
  compact?: boolean;
  /** Draw MAKRANA and BORAWAR as labels. The service-area map, not a route. */
  towns?: boolean;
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

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );

const forScript = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

/** The page. Pure string building, which is why it lives outside the component. */
export function buildZaffMapHtml(points: MapPoint[], options: ZaffMapOptions = {}): string {
  const isCream = options.variant === 'cream';
  const mapBg = isCream ? SURFACE_CREAM.cream : SURFACE_DARK.canvasLowest;
  const popupBg = isCream ? SURFACE_CREAM.surface1 : SURFACE_DARK.surface2;
  const popupInk = isCream ? SURFACE_CREAM.textPrimary : SURFACE_DARK.textPrimary;
  const pinBorder = isCream ? SURFACE_CREAM.surface1 : SURFACE_DARK.canvasLowest;
  const chipBg = isCream ? SURFACE_CREAM.surface1 : SURFACE_DARK.canvasLowest;
  const chipInk = isCream ? SURFACE_CREAM.textPrimary : SURFACE_DARK.textPrimary;
  const stripText = isCream ? SURFACE_CREAM.textMuted : SURFACE_DARK.textMuted;
  const stripBrand = isCream ? BRAND_COLORS.goldInkDeep : BRAND_COLORS.goldenYellow;
  const customerPin = isCream ? SURFACE_CREAM.textPrimary : SURFACE_DARK.textPrimary;

  /* The rider's own dot: the app's success green, from the token module. */
  const RIDER_DOT = STATUS_COLORS.success;
  const tileUrl = resolveTileUrl(options.tileUrl);
  const credit = resolveCredit(options.credit);
  const tileOrigins = tileCspOrigins(tileUrl).join(' ');

  const TONE_COLOUR = {
    store: BRAND_COLORS.goldenYellow,
    customer: customerPin,
  } as const;

  const safePoints = points.map((p) => ({
    lat: p.lat,
    lng: p.lng,
    label: esc(p.label),
    colour: TONE_COLOUR[p.tone],
  }));

  const rider =
    options.rider && hasUsableCoordinates([options.rider])
      ? { lat: options.rider.lat, lng: options.rider.lng }
      : null;

  const anchors = safePoints.length > 0 ? safePoints : rider ? [rider] : [];
  const centre =
    anchors.length > 0
      ? {
          lat: anchors.reduce((n, p) => n + p.lat, 0) / anchors.length,
          lng: anchors.reduce((n, p) => n + p.lng, 0) / anchors.length,
        }
      : ZAFFMAP_CENTER;

  const floatingText =
    typeof options.floatingLabel === 'string' && options.floatingLabel.length > 0
      ? options.floatingLabel
      : typeof options.distanceKm === 'number' && Number.isFinite(options.distanceKm)
        ? `${options.distanceKm} km`
        : null;
  const distance =
    floatingText !== null ? `<div class="dist" id="zaff-dist">${esc(floatingText)}</div>` : '';

  const compact = options.compact === true;
  const towns =
    options.towns === true
      ? ZAFFMAP_TOWNS.map((t) => ({ name: esc(t.name), lat: t.lat, lng: t.lng }))
      : [];

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta http-equiv="Content-Security-Policy"
        content="default-src 'none'; style-src ${LEAFLET_CSS} 'unsafe-inline'; script-src ${LEAFLET_JS} 'unsafe-inline'; img-src ${tileOrigins} data:; connect-src ${tileOrigins};" />
  <link rel="stylesheet" href="${LEAFLET_CSS}" />
  <style>
    html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: ${mapBg}; }
    .leaflet-container { font: inherit; background: ${mapBg}; }
    ${isCream ? '.leaflet-tile-pane { filter: sepia(15%) saturate(75%) brightness(106%) contrast(90%); }' : ''}
    .leaflet-popup-content-wrapper { background: ${popupBg}; color: ${popupInk}; border-radius: 12px; }
    .leaflet-popup-tip { background: ${popupBg}; }
    .pin { width: 20px; height: 20px; border-radius: 50%; border: 3px solid ${pinBorder}; box-shadow: 0 2px 8px rgba(0,0,0,.25); }
    .pin.rider { width: 14px; height: 14px; border-color: ${pinBorder}; }
    .pulse { width: 44px; height: 44px; border-radius: 50%; background: rgba(61,220,151,.22);
             animation: zaff-pulse 2.2s ease-out infinite; }
    @keyframes zaff-pulse { 0% { transform: scale(.45); opacity: .9; } 100% { transform: scale(1); opacity: 0; } }

    .dist { position: absolute; z-index: 999; left: 10px; top: 10px; padding: 6px 12px;
            border-radius: 999px; background: ${chipBg}; color: ${chipInk};
            box-shadow: 0 2px 10px rgba(24,26,32,0.12);
            font: 700 12px system-ui, -apple-system, sans-serif; }

    /* Leaflet keeps its controls at the bottom; lift them over our strip. */
    .leaflet-bottom { bottom: 26px; }
    .leaflet-bar a { background: ${popupBg}; color: ${popupInk};
                     border-bottom-color: rgba(255,255,255,.08); }
    .leaflet-bar a:hover { background: ${popupBg}; }

    .zstrip { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1200; height: 26px;
              display: flex; align-items: center; gap: 7px; padding: 0 10px;
              background: linear-gradient(to top, ${mapBg} 68%, rgba(0,0,0,0));
              font: 500 9.5px system-ui, -apple-system, sans-serif; pointer-events: none; }
    .zbrand { display: inline-flex; align-items: center; gap: 5px;
              color: ${stripBrand}; font-weight: 800; font-size: 10px; letter-spacing: .16em; }
    .zbrand i { width: 5px; height: 5px; background: ${stripBrand};
                transform: rotate(45deg); border-radius: 1px; }
    .zsep { color: ${stripText}; opacity: .55; }
    .zcredit { color: ${stripText}; letter-spacing: .02em; }
    .zregion { margin-left: auto; color: ${stripText}; opacity: .7;
               letter-spacing: .1em; font-size: 8.5px; }
    /* Compact card: the same strip, one notch smaller, still fully attributed. */
    .zstrip.compact { height: 18px; gap: 5px; padding: 0 7px; }
    .zstrip.compact .zbrand { font-size: 8px; letter-spacing: .12em; }
    .zstrip.compact .zbrand i { width: 4px; height: 4px; }
    .zstrip.compact .zcredit { font-size: 7.5px; }
    .zstrip.compact .zregion { display: none; }
    /* Town labels: text, not a pin — a name answers "kahan" better than a dot. */
    .town { color: ${popupInk}; font: 700 9px system-ui, -apple-system, sans-serif;
            letter-spacing: .1em;
            white-space: nowrap; }
    .town.dot::before { content: ''; display: inline-block; width: 5px; height: 5px; margin-right: 4px;
                        border-radius: 50%; background: ${popupInk}; vertical-align: middle; }
  </style>
</head>
<body>
  <div id="map"></div>
  ${distance}
  <div class="zstrip${compact ? ' compact' : ''}" role="contentinfo" aria-label="${esc(ZAFFMAP_BRAND)} map, data ${esc(credit)}">
    <span class="zbrand"><i></i>${esc(ZAFFMAP_BRAND)}</span>
    <span class="zsep">·</span>
    <span class="zcredit">${esc(credit)}</span>
    <span class="zregion">${esc(ZAFFMAP_REGION_NAME)}</span>
  </div>
  <script src="${LEAFLET_JS}"></script>
  <script>
    (function () {
      var points = ${forScript(safePoints)};
      var rider = ${forScript(rider)};
      var towns = ${forScript(towns)};
      var bounds = [[${ZAFFMAP_BOUNDS.south}, ${ZAFFMAP_BOUNDS.west}], [${ZAFFMAP_BOUNDS.north}, ${ZAFFMAP_BOUNDS.east}]];

      var map = L.map('map', {
        zoomControl: ${compact ? 'false' : 'true'},
        attributionControl: false,
        preferCanvas: true,
        tap: false,
        minZoom: ${ZAFFMAP_MIN_ZOOM},
        maxZoom: ${ZAFFMAP_MAX_ZOOM},
        maxBounds: bounds,
        maxBoundsViscosity: 1.0
      }).setView([${centre.lat}, ${centre.lng}], ${compact ? 12 : 14});

      L.tileLayer(${forScript(tileUrl)}, {
        minZoom: ${ZAFFMAP_MIN_ZOOM},
        maxZoom: ${ZAFFMAP_MAX_ZOOM},
        bounds: L.latLngBounds(bounds),
        attribution: ${forScript(credit)}
      }).addTo(map);

      /* The route as a straight, dashed line: we know the two ends, not the road. */
      if (points.length > 1) {
        L.polyline(points.map(function (p) { return [p.lat, p.lng]; }), {
          color: ${forScript(BRAND_COLORS.goldenYellow)},
          weight: 3,
          opacity: 0.9,
          dashArray: '7 7',
          lineCap: 'round'
        }).addTo(map);
      }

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

      var townMarkers = towns.map(function (t) {
        return L.marker([t.lat, t.lng], {
          icon: L.divIcon({
            className: '',
            html: '<div class="town dot">' + t.name + '</div>',
            iconSize: [0, 0],
            iconAnchor: [-6, 6]
          }),
          interactive: false,
          zIndexOffset: -50
        }).addTo(map);
      });

      /*
       * The rider dot is a *pair* of markers (pulse + pin) that the app can move
       * without reloading this page: __zaffSetRider(lat, lng, animateMs).
       *
       * Why this exists: the tracking card polls every 15 s. Rebuilding the page
       * on each answer would reload Leaflet, refetch tiles and blink the map —
       * the customer would see a map that costs more and looks worse. Injected
       * JavaScript is free: it never re-runs the page, so the tiles stay cached
       * and only two setLatLng calls happen per poll.
       */
      var riderMarkers = { pin: null, pulse: null };
      /* Where the dot is drawn right now — not where it is headed. An update that
       * arrives mid-animation restarts from here, so two polls in a row never
       * snap the dot backwards to the previous target. */
      var renderedAt = null;
      function placeRider(lat, lng) {
        renderedAt = [lat, lng];
        if (riderMarkers.pin === null) {
          riderMarkers.pulse = L.marker([lat, lng], {
            icon: L.divIcon({ className: '', html: '<div class="pulse"></div>', iconSize: [44, 44], iconAnchor: [22, 22] }),
            interactive: false,
            zIndexOffset: -100
          }).addTo(map);
          riderMarkers.pin = L.marker([lat, lng], {
            icon: L.divIcon({ className: '', html: '<div class="pin rider" style="background:${RIDER_DOT}"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }),
            interactive: false,
            zIndexOffset: 400
          }).addTo(map);
        } else {
          riderMarkers.pin.setLatLng([lat, lng]);
          riderMarkers.pulse.setLatLng([lat, lng]);
        }
      }

      var riderAt = null;

      /*
       * Move the dot. animateMs interpolates over that window with rAF so a
       * 15 s poll looks like a rider sliding up the road rather than a dot that
       * teleports four times a minute. Nothing is interpolated across an
       * implausible jump: the new point is always the one the server sent.
       */
      window.__zaffSetRider = function (lat, lng, animateMs) {
        if (typeof lat !== 'number' || typeof lng !== 'number') return;
        if (!isFinite(lat) || !isFinite(lng)) return;
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
        if (lat === 0 && lng === 0) return;
        /* First fix: appear at once. Waiting a frame to draw a dot that is
         * already known is a visible delay for no reason. */
        if (renderedAt === null) {
          riderAt = [lat, lng];
          placeRider(lat, lng);
          return;
        }
        var from = [renderedAt[0], renderedAt[1]];
        var duration = typeof animateMs === 'number' && animateMs > 0 ? Math.min(animateMs, 60000) : 0;
        riderAt = [lat, lng];
        if (duration === 0) {
          placeRider(lat, lng);
          return;
        }
        var startedAt = null;
        function step(now) {
          if (startedAt === null) startedAt = now;
          var k = Math.min(1, (now - startedAt) / duration);
          placeRider(from[0] + (lat - from[0]) * k, from[1] + (lng - from[1]) * k);
          if (k < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      };

      if (rider) {
        riderAt = [rider.lat, rider.lng];
        placeRider(rider.lat, rider.lng);
      }

      /*
       * The remaining distance, updated without reloading the page.
       *
       * The chip is created on first use when the page was built without one, so
       * a tracking card can add "6.8 km" a second after the map appears — and can
       * keep it shrinking as the rider moves. Same injection as the dot: no
       * reload, no tile fetch.
       */
      window.__zaffSetDistance = function (km) {
        if (typeof km !== 'number' || !isFinite(km) || km < 0) return;
        var el = document.getElementById('zaff-dist');
        if (!el) {
          el = document.createElement('div');
          el.id = 'zaff-dist';
          el.className = 'dist';
          document.body.appendChild(el);
        }
        el.textContent = (Math.round(km * 10) / 10) + ' km';
      };

      /* The dot as drawn, for a caller that wants to know before moving it. */
      window.__zaffRiderAt = function () {
        return renderedAt === null ? null : [renderedAt[0], renderedAt[1]];
      };
      /* The app's cue that the page is wired: it can start sending positions. */
      window.__zaffMapReady = true;

      /*
       * Frame what the rider actually needs: both ends of the job, not the whole
       * box. The strip eats 26px at the bottom, so the padding is asymmetric.
       */
      if (markers.length > 1) {
        map.fitBounds(L.featureGroup(markers).getBounds(), {
          paddingTopLeft: [30, 34],
          paddingBottomRight: [30, 52],
          maxZoom: 16
        });
      } else if (markers.length === 1 && !towns.length) {
        map.setView([points[0].lat, points[0].lng], 15);
      } else if (towns.length > 0) {
        /* The service area: both towns in frame, with room for the labels. */
        map.fitBounds(L.featureGroup(townMarkers).getBounds(), {
          paddingTopLeft: [28, 26],
          paddingBottomRight: [40, ${compact ? 26 : 46}],
          maxZoom: 13
        });
      }
    })();
  </script>
</body>
</html>`;
}
