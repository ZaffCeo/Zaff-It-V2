/**
 * A real map, without an API key, a bill, or a Play Services dependency.
 *
 * ```
 *   ┌──────────────────────────────────────┐
 *   │  ( ) Store ●──────────────────       │
 *   │        ╲                     ╲       │
 *   │         ╲        [ 🏍 3.2 km ]       │
 *   │          ╲                           │
 *   │           ● Customer ( )             │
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
 * every existing APK, and Leaflet inside it renders OpenStreetMap raster tiles
 * that need no key at all.
 *
 * The cost is honest and stated: a WebView is slower to first paint than a
 * native map, and it is not 60 fps while dragging. For a rider glancing at "how
 * far is this drop", that trade is correct; for a turn-by-turn navigation
 * surface it would not be. Turn-by-turn is *not* what this component does — the
 * "Navigate" button still hands off to the phone's own maps app, which is what a
 * rider should be using while riding anyway.
 *
 * ## The tile server is a decision, not an accident
 *
 * `OSM_TILE_URL` is one constant on purpose. OpenStreetMap's own tile server is
 * run by volunteers and its usage policy is for low-volume use — fine for a
 * pilot in one town, not something to grow into. When this ships beyond Makrana,
 * point that constant at a paid or self-hosted provider and nothing else changes.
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
 *     and the tile host;
 *   - no coordinates are logged.
 */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { SURFACE_DARK } from '@zaff-it/shared/tokens';
import {
  buildMapHtml,
  hasUsableCoordinates,
  type LiveRouteMapProps,
} from '@/features/rider/mapHtml';
import { Text } from '@/components/LocalizedText';

export const LiveRouteMap: React.FC<LiveRouteMapProps> = ({
  points,
  distanceKm,
  height = 200,
  style,
  unavailableLabel = 'Location not available for this order',
}) => {
  const usable = hasUsableCoordinates(points);
  const html = useMemo(
    () => (usable ? buildMapHtml(points, distanceKm) : ''),
    [usable, points, distanceKm],
  );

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
