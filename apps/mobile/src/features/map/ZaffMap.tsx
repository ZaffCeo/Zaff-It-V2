/**
 * ZAFFMAP in a WebView — the component every variant can drop on a screen.
 *
 * ```text
 *   ┌──────────────────────────────────────┐
 *   │  ( ) Store ●──────────────           │
 *   │        ╲             [ 3.2 km ]      │
 *   │         ╲                            │
 *   │           ● Customer ( )      ◉ you  │
 *   │ ◈ ZAFFMAP · (c) OpenStreetMap  MAKRANA │
 *   └──────────────────────────────────────┘
 * ```
 *
 * ## Why a WebView and not a native map
 *
 * The two native options both cost something the project has decided not to
 * spend: `react-native-maps` with Google tiles needs an API key per platform, and
 * `@maplibre/maplibre-react-native` is a new native module — which means a new
 * APK build and a dependency the repo's own rules ask us to justify by
 * measurement. `react-native-webview` is already in the tree, already built into
 * every existing APK, and Leaflet inside it renders the tiles we point it at.
 *
 * The cost is honest and stated: a WebView is slower to first paint than a
 * native map, and it is not 60 fps while dragging. For a rider glancing at "how
 * far is this drop", that trade is correct; for turn-by-turn it would not be.
 * Turn-by-turn is *not* what this component does — the "Navigate" button still
 * hands off to the phone's own maps app, which is what a rider should be using
 * while riding anyway.
 *
 * ## What makes it ZAFFMAP rather than "a map"
 *
 *   - the bottom strip is ours: wordmark, region, and the licence credit the
 *     tiles require (see `docs/ZAFFMAP.md` — the credit cannot be removed while
 *     the data is OpenStreetMap's);
 *   - the view is bounded to Makrana–Borawar, so panning cannot leave the pilot
 *     area and make a working map look broken;
 *   - the tile template is one environment variable away from self-hosted tiles,
 *     with no code change.
 *
 * ## Hardening
 *
 * The page is `about:blank` plus inline HTML, so it can request tiles and load
 * Leaflet from a pinned CDN and nothing else:
 *
 *   - `originWhitelist={['about:blank']}` and every navigation other than the
 *     initial load is refused, so a tile server cannot navigate the WebView;
 *   - file access and geolocation are off — the rider's position comes from the
 *     app, not from a page we did not write;
 *   - a Content-Security-Policy in the page limits what it may fetch to the CDN
 *     and the configured tile host;
 *   - no coordinates are logged.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { SURFACE_DARK } from '@zaff-it/shared/tokens';

import {
  buildZaffMapHtml,
  hasUsableCoordinates,
  type MapPoint,
} from './zaffMapHtml.ts';
import type { LatLng } from './zaffMapConfig.ts';
import { Text } from '@/components/LocalizedText';

export interface ZaffMapProps {
  points: MapPoint[];
  /** Straight-line distance, already computed by the caller. */
  distanceKm?: number;
  /** The rider's own position, when the app has one. */
  rider?: LatLng | null;
  /**
   * Keep the page alive and *move* the rider dot instead of rebuilding the HTML.
   *
   * A tracking card polls every 15 s. Rebuilding the page on each answer would
   * reload Leaflet, refetch tiles and blink; this routes each update through the
   * page's own `__zaffSetRider`, so a poll costs two `setLatLng` calls and no
   * network at all. Requires `rider` to keep being passed.
   */
  liveRider?: boolean;
  /** Interpolate each move over this window so the dot slides, not teleports. */
  riderAnimateMs?: number;
  /**
   * Remaining distance for the map's own chip, injected the same way as the dot.
   * A tracking card passes the ETA's road-km, so the chip shrinks without a
   * reload and without a second request.
   */
  liveDistanceKm?: number;
  /** A card beside something else: no zoom buttons, 18 px strip, area framed. */
  compact?: boolean;
  /** Draw MAKRANA and BORAWAR as labels — the service-area map. */
  towns?: boolean;
  height?: number;
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
  /** Set when the coordinates are missing or zero — see `hasUsableCoordinates`. */
  unavailableLabel?: string;
}

export const ZaffMap: React.FC<ZaffMapProps> = ({
  points,
  distanceKm,
  rider,
  compact = false,
  towns = false,
  height = 200,
  style,
  liveRider = false,
  riderAnimateMs = 0,
  liveDistanceKm,
  unavailableLabel = 'Location not available for this order',
}) => {
  /*
   * A service-area card has no points and no rider — the towns *are* the map, so
   * `towns` alone is enough to draw something worth looking at.
   */
  const usable =
    hasUsableCoordinates(points) ||
    (rider ? hasUsableCoordinates([rider]) : false) ||
    (towns && points.length === 0);
  /*
   * The page is keyed on the *content* of the points, not on the array's
   * identity. A caller that builds `[{...}]` inline (which is every caller) would
   * otherwise rebuild and reload the WebView on each render — refetching tiles for
   * a map that has not changed. In live mode the rider is deliberately excluded:
   * its position arrives by injection, so the page is built once per order.
   */
  const pointsKey = useMemo(
    () => points.map((p) => `${p.lat},${p.lng},${p.tone},${p.label}`).join('|'),
    [points],
  );
  const pageRider = liveRider ? null : rider;
  const html = useMemo(
    () =>
      usable
        ? buildZaffMapHtml(points, { distanceKm, rider: pageRider, compact, towns })
        : '',
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pointsKey` is the content of `points`
    [usable, pointsKey, distanceKm, pageRider, compact, towns],
  );

  const webview = useRef<React.ComponentRef<typeof WebView>>(null);
  useEffect(() => {
    if (!liveRider || !usable || rider == null) return;
    const { lat, lng } = rider;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    /* Coordinates are numbers and are checked for finiteness above, so they cannot
     * carry script. `true;` keeps the WebView from warning about a non-void result. */
    webview.current?.injectJavaScript(
      `window.__zaffSetRider && window.__zaffSetRider(${lat}, ${lng}, ${Math.max(0, Math.round(riderAnimateMs))}); true;`,
    );
  }, [liveRider, usable, rider, riderAnimateMs]);

  useEffect(() => {
    if (!usable || typeof liveDistanceKm !== 'number' || !Number.isFinite(liveDistanceKm)) return;
    webview.current?.injectJavaScript(
      `window.__zaffSetDistance && window.__zaffSetDistance(${Math.max(0, liveDistanceKm)}); true;`,
    );
  }, [usable, liveDistanceKm]);

  /*
   * No coordinates → say so, in the same box. A blank rectangle reads as a bug;
   * "location not available" reads as a fact about this order, which is what it is.
   */
  if (!usable) {
    return (
      <View style={[styles.fallback, { height }, style]}>
        <Text style={styles.fallbackText}>{unavailableLabel}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { height }, style]}>
      <WebView
        ref={webview}
        source={{ html, baseUrl: 'about:blank' }}
        style={styles.webview}
        /* The page is inline HTML with no navigation of its own. */
        originWhitelist={['about:blank']}
        onShouldStartLoadWithRequest={(req) => req.url === 'about:blank'}
        javaScriptEnabled
        domStorageEnabled={false}
        /* Nothing here needs a file, a location the app did not supply, or a popup. */
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        geolocationEnabled={false}
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        mixedContentMode="never"
        scrollEnabled={false}
        overScrollMode="never"
        /* Loading state is the dark surface itself — no spinner, no layout jump. */
        startInLoadingState={false}
        androidLayerType="hardware"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: SURFACE_DARK.surface2,
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
  fallback: {
    borderRadius: 16,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  fallbackText: {
    color: SURFACE_DARK.textMuted,
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
});
