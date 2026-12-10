import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
  type ColorSchemeMode,
} from '@zaff-it/shared/tokens';
import { buildZisePublicUrl, getPrivateSignedUrl } from '@/services/ziseClient';

export type ZiseImageVariant = 'thumb' | 'card' | 'detail' | 'zoom';

const VARIANT_WIDTH_MAP: Record<ZiseImageVariant, 160 | 320 | 640 | 1080> = {
  thumb: 160,
  card: 320,
  detail: 640,
  zoom: 1080,
};

/** Neutral Warm Cream blurhash matching ZAFF-IT UI v2 surfaces */
const DEFAULT_WARM_BLURHASH = 'L6PZfSi_.AyE_3t7t7R**0o#DgR4';

export interface ZiseImageProps {
  /** Public CDN URL, ZISE asset ID, or pre-signed URL */
  sourceUri?: string | null;
  /** Optional ZISE asset ID (used for public CDN resolution or private signed URL lookup) */
  assetId?: string | null;
  /** Size tier: card=320px max, detail=640px, zoom=1080px */
  variant?: ZiseImageVariant;
  /**
   * STRICT PRIVACY GUARDRAIL:
   * When true (`medical-private` / `order-private`), enforces `cachePolicy="none"`
   * so prescriptions and medical docs never touch generic public disk cache.
   */
  isPrivate?: boolean;
  /** Optional custom blurhash string */
  blurhash?: string;
  /** Expo-image contentFit */
  contentFit?: ImageContentFit;
  /** Container style (dimensions, borderRadius, margins) */
  style?: StyleProp<ViewStyle>;
  /** Optional inner image style override */
  imageStyle?: StyleProp<ImageStyle>;
  /** Light or dark theme surface */
  mode?: ColorSchemeMode;
  /** Accessibility description */
  accessibilityLabel?: string;
  /** Transition fade duration in ms (default 180ms for snappy list scroll) */
  transitionMs?: number;
}

export interface PrefetchZiseItem {
  uri?: string | null;
  assetId?: string | null;
  isPrivate?: boolean;
}

/**
 * Prefetches public ZISE images for FlashList next-page cursor pagination.
 * Strictly skips any `isPrivate` items so private medical/order docs never
 * enter the shared disk cache.
 */
export async function prefetchZiseImages(
  items: ReadonlyArray<string | PrefetchZiseItem>,
  variant: ZiseImageVariant = 'card',
): Promise<void> {
  const width = VARIANT_WIDTH_MAP[variant];
  const urls: string[] = [];

  for (const item of items) {
    if (typeof item === 'string') {
      if (item.trim().length > 0) {
        urls.push(buildZisePublicUrl(item, width));
      }
      continue;
    }

    if (item.isPrivate) {
      continue;
    }

    if (item.uri && item.uri.trim().length > 0) {
      urls.push(buildZisePublicUrl(item.uri, width));
    } else if (item.assetId && item.assetId.trim().length > 0) {
      urls.push(buildZisePublicUrl(item.assetId, width));
    }
  }

  if (urls.length === 0) return;

  try {
    await Image.prefetch(urls, 'memory-disk');
  } catch {
    // Prefetch is best-effort; never block UI or pagination
  }
}

export const ZiseImage: React.FC<ZiseImageProps> = ({
  sourceUri,
  assetId,
  variant = 'card',
  isPrivate = false,
  blurhash = DEFAULT_WARM_BLURHASH,
  contentFit = 'cover',
  style,
  imageStyle,
  mode = 'light',
  accessibilityLabel,
  transitionMs = 180,
}) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const targetWidth = VARIANT_WIDTH_MAP[variant];

  const [resolvedPrivateUri, setResolvedPrivateUri] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);
  const [retryToken, setRetryToken] = useState<number>(0);

  const shimmerAnim = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    if (!loading || hasError) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 0.75,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0.35,
          duration: 650,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [hasError, loading, shimmerAnim]);

  useEffect(() => {
    if (!isPrivate || sourceUri || !assetId) {
      setResolvedPrivateUri(null);
      return;
    }

    const controller = new AbortController();
    let active = true;

    setLoading(true);
    setHasError(false);

    getPrivateSignedUrl(assetId, controller.signal)
      .then((res) => {
        if (!active) return;
        setResolvedPrivateUri(res.signedUrl);
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setHasError(true);
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [assetId, isPrivate, retryToken, sourceUri]);

  const effectiveUri = useMemo(() => {
    if (isPrivate) {
      return sourceUri ?? resolvedPrivateUri ?? null;
    }
    if (sourceUri && sourceUri.trim().length > 0) {
      return buildZisePublicUrl(sourceUri, targetWidth);
    }
    if (assetId && assetId.trim().length > 0) {
      return buildZisePublicUrl(assetId, targetWidth);
    }
    return null;
  }, [assetId, isPrivate, resolvedPrivateUri, sourceUri, targetWidth]);

  const handleRetry = useCallback(() => {
    setHasError(false);
    setLoading(true);
    setRetryToken((prev) => prev + 1);
  }, []);

  const handleLoadStart = useCallback(() => {
    setLoading(true);
    setHasError(false);
  }, []);

  const handleLoad = useCallback(() => {
    setLoading(false);
    setHasError(false);
  }, []);

  const handleError = useCallback(() => {
    setLoading(false);
    setHasError(true);
  }, []);

  const showEmptyPlaceholder = !effectiveUri && !isPrivate;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: surface.surface2 },
        style,
      ]}
    >
      {effectiveUri && !hasError ? (
        <Image
          key={`${effectiveUri}-${retryToken}`}
          source={{ uri: effectiveUri }}
          placeholder={{ blurhash }}
          contentFit={contentFit}
          transition={transitionMs}
          cachePolicy={isPrivate ? 'none' : 'memory-disk'}
          recyclingKey={isPrivate ? undefined : `${effectiveUri}-${targetWidth}`}
          accessibilityLabel={accessibilityLabel}
          onLoadStart={handleLoadStart}
          onLoad={handleLoad}
          onError={handleError}
          style={[styles.image, imageStyle]}
        />
      ) : null}

      {loading && !hasError && !showEmptyPlaceholder ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.shimmerOverlay,
            {
              backgroundColor: surface.surface3,
              opacity: shimmerAnim,
            },
          ]}
        />
      ) : null}

      {showEmptyPlaceholder ? (
        <View style={styles.fallbackBox}>
          <Ionicons
            name="image-outline"
            size={24}
            color={surface.textMuted}
          />
        </View>
      ) : null}

      {hasError ? (
        <Pressable
          onPress={handleRetry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading image"
          style={({ pressed }) => [
            styles.retryOverlay,
            {
              backgroundColor: surface.surface2,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.retryIconCircle,
              { backgroundColor: BRAND_COLORS.goldenYellowGlow },
            ]}
          >
            <Ionicons
              name="refresh"
              size={18}
              color={surface.textPrimary}
            />
          </View>
          <Text style={[styles.retryText, { color: surface.textMuted }]}>
            Tap to retry
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    borderRadius: RADII.md,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  shimmerOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  fallbackBox: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryOverlay: {
    ...StyleSheet.absoluteFillObject,
    minWidth: TOUCH_TARGETS.minSize,
    minHeight: TOUCH_TARGETS.minSize,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  retryIconCircle: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontSize: TYPOGRAPHY.labelSm.fontSize,
    fontWeight: '600',
    textAlign: 'center',
  },
});
