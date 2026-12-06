/**
 * Offline banner (P0 fix).
 *
 * The app had no offline state at all: with no connection every screen just
 * showed its generic error, and the user could not tell "server problem" from
 * "you have no internet". This slim, non-blocking bar sits under the status bar
 * whenever a connectivity failure is proven.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

export const OfflineBanner: React.FC = () => {
  const online = useNetworkStatus();
  const insets = useSafeAreaInsets();

  if (online) return null;

  return (
    <View
      style={[styles.banner, { top: insets.top + SPACING.xs }]}
      accessibilityRole="alert"
      accessibilityLabel="You are offline"
      // Informational only: never intercept a tap meant for the screen below.
      pointerEvents="none"
    >
      <Ionicons name="cloud-offline-outline" size={16} color={BRAND_COLORS.goldenYellow} />
      <Text style={styles.text}>Internet nahi hai — purana data dikh raha hai</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    zIndex: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  text: {
    color: BRAND_COLORS.pureWhite,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
  },
});
