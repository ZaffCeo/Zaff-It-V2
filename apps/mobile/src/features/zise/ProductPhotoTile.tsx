/**
 * The merchant's photo slot.
 *
 * Four states in one 56 px square, and the square does not change size between
 * them — a list that reflows when a photo finishes uploading looks broken, and
 * the merchant is usually holding the phone in one hand.
 *
 *   empty    dashed outline, camera glyph, "Add"
 *   working  the tile fills left-to-right with the progress tint
 *   done     the photo on the same cream stage the customer will see, with a
 *            small pencil badge
 *   error    amber outline and a retry glyph; the message is shown once below
 */
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Camera from 'lucide-react-native/icons/camera';
import Pencil from 'lucide-react-native/icons/pencil';
import RotateCcw from 'lucide-react-native/icons/rotate-ccw';

import { ProductStage } from '@/shared/ui';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  SURFACE_LIGHT,
} from '@zaff-it/shared/tokens';

import type { PhotoPhase } from './useProductPhoto';

export interface ProductPhotoTileProps {
  size?: number;
  phase: PhotoPhase;
  progress?: number;
  uri?: string | null;
  failure?: string | null;
  onPress: () => void;
  /** Shown under the tile in the empty state, e.g. "Add photo". */
  hint?: string;
  accessibilityLabel?: string;
  tone?: 'light' | 'dark';
}

/**
 * The action accent. Merchants get the same yellow the customer FAB uses — one
 * accent across the app is the whole point of a single theme.
 */
const ACCENT = BRAND_COLORS.goldenYellow;

export function ProductPhotoTile({
  size = 56,
  phase,
  progress = 0,
  uri,
  failure,
  onPress,
  hint,
  accessibilityLabel,
  tone = 'light',
}: ProductPhotoTileProps) {
  const busy = phase === 'preparing' || phase === 'uploading' || phase === 'confirming';
  const isError = phase === 'error';
  const hasPhoto = Boolean(uri) && phase !== 'error';
  const surface = tone === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={
          accessibilityLabel ?? (hasPhoto ? 'Change product photo' : 'Add product photo')
        }
        accessibilityState={{ busy, disabled: busy }}
        style={({ pressed }) => [
          styles.tile,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.22),
            backgroundColor: surface.background,
          },
          !hasPhoto && {
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: surface.borderStrong,
            backgroundColor: surface.surface2,
          },
          isError &&
            (tone === 'dark'
              ? {
                  borderStyle: 'solid',
                  borderColor: STATUS_COLORS.warningBright,
                  backgroundColor: STATUS_COLORS.warningBgDark,
                }
              : styles.tileError),
          pressed && styles.pressed,
        ]}
      >
        {hasPhoto ? (
          <ProductStage
            source={{ uri: uri as string }}
            surfaceColor={surface.background}
            fallbackColor={surface.surface2}
            inset={0}
            blurRadius={12}
            hasShadow={false}
            recyclingKey={uri as string}
            style={{ width: size, height: size }}
          />
        ) : (
          <View style={styles.placeholder}>
            <Camera
              size={Math.round(size * 0.34)}
              color={
                isError
                  ? tone === 'dark'
                    ? STATUS_COLORS.warningBright
                    : STATUS_COLORS.warning
                  : surface.textMuted
              }
            />
            {size >= 56 && (
              <Text
                style={[
                  styles.emptyLabel,
                  { color: surface.textMuted },
                  isError && {
                    color: tone === 'dark' ? STATUS_COLORS.warningBright : STATUS_COLORS.warning,
                  },
                ]}
              >
                {isError ? 'Retry' : 'Add'}
              </Text>
            )}
          </View>
        )}

        {hasPhoto && (
          <View style={styles.badge}>
            <Pencil size={10} color={BRAND_COLORS.charcoalBlack} strokeWidth={2.6} />
          </View>
        )}

        {busy && (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.busyVeil,
              { backgroundColor: surface.frostedGlass },
            ]}
          >
            <View
              style={[
                styles.progressTrack,
                { width: size - SPACING.xs * 2, backgroundColor: surface.border },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  { width: Math.max(6, (size - SPACING.xs * 2) * progress) },
                ]}
              />
            </View>
            <ActivityIndicator size="small" color={ACCENT} />
          </View>
        )}

        {isError && !busy && (
          <View style={styles.retryBadge}>
            <RotateCcw size={10} color={BRAND_COLORS.pureWhite} strokeWidth={2.8} />
          </View>
        )}
      </Pressable>

      {hint && !hasPhoto && !isError && (
        <Text style={[styles.hint, { color: surface.textMuted }]}>{hint}</Text>
      )}
      {isError && failure ? (
        <Text
          style={[
            styles.errorText,
            {
              color: tone === 'dark' ? STATUS_COLORS.warningBright : STATUS_COLORS.warningTextLight,
            },
          ]}
          numberOfLines={3}
        >
          {failure}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 4, maxWidth: 132 },
  tile: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_LIGHT.background,
  },
  tileError: {
    borderStyle: 'solid',
    borderColor: STATUS_COLORS.warning,
    backgroundColor: STATUS_COLORS.warningBgLight,
  },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  placeholder: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  emptyLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: SURFACE_LIGHT.textMuted,
    textTransform: 'uppercase',
  },
  badge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 18,
    height: 18,
    borderRadius: RADII.full,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.pureWhite,
  },
  retryBadge: {
    position: 'absolute',
    right: 3,
    top: 3,
    width: 16,
    height: 16,
    borderRadius: RADII.full,
    backgroundColor: STATUS_COLORS.warning,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busyVeil: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SURFACE_LIGHT.frostedGlass,
  },
  progressTrack: {
    height: 3,
    borderRadius: 4,
    backgroundColor: SURFACE_LIGHT.border,
    overflow: 'hidden',
  },
  progressFill: { height: 3, borderRadius: 4, backgroundColor: ACCENT },
  hint: { fontSize: 11, color: SURFACE_LIGHT.textMuted, textAlign: 'center' },
  errorText: {
    fontSize: 11,
    lineHeight: 14,
    color: STATUS_COLORS.warningTextLight,
    textAlign: 'center',
  },
});
