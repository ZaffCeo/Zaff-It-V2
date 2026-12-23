/**
 * The "this screen could not load" block, once.
 *
 * Seven dark screens (admin ops board, three merchant, three rider) had written
 * it by hand: a `SafeAreaView`, a back chip, a centred container with a title, a
 * body and a gold retry. Six of them declared the same `stateContainer` /
 * `stateTitle` / `stateBody` styles in their own style file, five used a
 * different button style for the same button, and four carried an English-only
 * body that no locale file knew about — a rider in Hindi read English there.
 *
 * The visual result is deliberately what the majority already looked like, plus
 * the badge the dashboard had, because a failure state that each screen draws
 * slightly differently reads as six different products failing.
 */
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { ScreenBackChip } from '@/components/Chrome';
import { useAppStore } from '@/store/useAppStore';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

const backToCustomer = () => useAppStore.getState().setRole('customer');

export interface ScreenErrorStateProps {
  title: string;
  body: string;
  retryLabel: string;
  onRetry: () => void;
  /** Announced instead of `retryLabel` where the visible word is too short. */
  retryA11yLabel?: string;
  /** A short tag above the title, e.g. `SYNC ERROR`. */
  badge?: string;
  /** Glyph in the tinted disc. Defaults to a cloud-off, the shared meaning. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Pass `false` on a screen with nowhere to go back to. */
  back?: boolean;
}

export const ScreenErrorState: React.FC<ScreenErrorStateProps> = ({
  title,
  body,
  retryLabel,
  onRetry,
  retryA11yLabel,
  badge,
  icon = 'cloud-offline-outline',
  back = true,
}) => (
  <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    {back ? <ScreenBackChip fallback={backToCustomer} /> : null}
    <View style={styles.container}>
      <View style={styles.disc}>
        <Ionicons name={icon} size={26} color={STATUS_COLORS.errorBright} />
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      <TouchableOpacity
        style={styles.retry}
        onPress={onRetry}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={retryA11yLabel ?? retryLabel}
      >
        <Text style={styles.retryText}>{retryLabel}</Text>
      </TouchableOpacity>
    </View>
  </SafeAreaView>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SURFACE_DARK.background },
  container: {
    flex: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
  },
  disc: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: STATUS_COLORS.errorBgDark,
    marginBottom: SPACING.xs,
  },
  badge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
    backgroundColor: STATUS_COLORS.errorBgDark,
  },
  badgeText: { ...TYPOGRAPHY.labelMd, color: STATUS_COLORS.errorBright },
  title: { ...TYPOGRAPHY.headlineMd, color: SURFACE_DARK.textPrimary, textAlign: 'center' },
  body: { ...TYPOGRAPHY.bodyMd, color: SURFACE_DARK.textSecondary, textAlign: 'center' },
  retry: {
    minHeight: TOUCH_TARGETS.primaryCtaHeight,
    minWidth: 200,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.xs,
  },
  retryText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.onPrimary },
});
