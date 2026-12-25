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
import { SURFACE_CREAM, SURFACE_DARK } from '@zaff-it/shared/tokens';

import { buildZaffMapHtml, hasUsableCoordinates, type MapPoint } from './zaffMapHtml.ts';
import type { LatLng } from './zaffMapConfig.ts';
import { Text } from '@/components/LocalizedText';

export interface ZaffMapProps {
  points: MapPoint[];
  /** Straight-line distance, already computed by the caller. */
  distanceKm?: number;
  /** Optional formatted floating pill text (e.g. "1.2 km away • 14 min"). */
  floatingLabel?: string;
  /** Light-cream customer map surface vs dark rider/merchant surface. */
  variant?: 'dark' | 'cream';
  /** The rider's own position, when the app has one. */
  rider?: LatLng | null;
  liveRider?: boolean;
  riderAnimateMs?: number;
  liveDistanceKm?: number;
  compact?: boolean;
  towns?: boolean;
  height?: number;
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
  unavailableLabel?: string;
}

export const ZaffMap: React.FC<ZaffMapProps> = ({
  points,
  distanceKm,
  floatingLabel,
  variant = 'dark',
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
  const usable =
    hasUsableCoordinates(points) ||
    (rider ? hasUsableCoordinates([rider]) : false) ||
    (towns && points.length === 0);
  const pointsKey = useMemo(
    () => points.map((p) => `${p.lat},${p.lng},${p.tone},${p.label}`).join('|'),
    [points],
  );
  const pageRider = liveRider ? null : rider;
  const html = useMemo(
    () =>
      usable
        ? buildZaffMapHtml(points, {
            distanceKm,
            floatingLabel,
            variant,
            rider: pageRider,
            compact,
            towns,
          })
        : '',
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pointsKey` is the content of `points`
    [usable, pointsKey, distanceKm, floatingLabel, variant, pageRider, compact, towns],
  );

  const webview = useRef<React.ComponentRef<typeof WebView>>(null);
  useEffect(() => {
    if (!liveRider || !usable || rider == null) return;
    const { lat, lng } = rider;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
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

  const bgSurface = variant === 'cream' ? SURFACE_CREAM.cream : SURFACE_DARK.surface2;
  const textSurface = variant === 'cream' ? SURFACE_CREAM.textMuted : SURFACE_DARK.textMuted;

  if (!usable) {
    return (
      <View style={[styles.fallback, { height, backgroundColor: bgSurface }, style]}>
        <Text style={[styles.fallbackText, { color: textSurface }]}>{unavailableLabel}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { height, backgroundColor: bgSurface }, style]}>
      <WebView
        ref={webview}
        source={{ html, baseUrl: 'about:blank' }}
        style={styles.webview}
        originWhitelist={['about:blank']}
        onShouldStartLoadWithRequest={(req) => req.url === 'about:blank'}
        javaScriptEnabled
        domStorageEnabled={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        geolocationEnabled={false}
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        mixedContentMode="never"
        scrollEnabled={false}
        overScrollMode="never"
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
