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

/**
 * The third state of the same screens: loaded, and there is nothing in it.
 *
 * Same layout as the failure screen — same container, same title, same body,
 * same button height — because a screen that draws its three states differently
 * reads as three different products. The disc is gold here rather than red: an
 * empty inbox is not an error.
 */
export interface ScreenEmptyStateProps {
  title: string;
  body: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** A short tag above the title, e.g. `NO ORDERS YET`. */
  badge?: string;
  ctaLabel?: string;
  /** Announced instead of `ctaLabel` where the visible word is too short. */
  ctaA11yLabel?: string;
  onCtaPress?: () => void;
  back?: boolean;
}

export const ScreenEmptyState: React.FC<ScreenEmptyStateProps> = ({
  title,
  body,
  icon = 'sparkles-outline',
  badge,
  ctaLabel,
  ctaA11yLabel,
  onCtaPress,
  back = true,
}) => (
  <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    {back ? <ScreenBackChip fallback={backToCustomer} /> : null}
    <View style={styles.container}>
      <View style={styles.goldDisc}>
        <Ionicons name={icon} size={26} color={BRAND_COLORS.goldenYellow} />
      </View>
      {badge ? (
        <View style={styles.goldBadge}>
          <Text style={styles.goldBadgeText}>{badge}</Text>
        </View>
      ) : null}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {ctaLabel && onCtaPress ? (
        <TouchableOpacity
          style={styles.retry}
          onPress={onCtaPress}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={ctaA11yLabel ?? ctaLabel}
        >
          <Text style={styles.retryText}>{ctaLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  </SafeAreaView>
);

/**
 * The same empty, where there is no room to take over the screen: inside a
 * list that still has its filter chips above it.
 *
 * A card, not a centred page — the chips are the reason the list is empty, so
 * they have to stay reachable while the message is read.
 */
export interface InlineEmptyCardProps {
  title: string;
  body: string;
  icon?: keyof typeof Ionicons.glyphMap;
  ctaLabel?: string;
  /** Announced instead of `ctaLabel` where the visible word is too short. */
  ctaA11yLabel?: string;
  onCtaPress?: () => void;
}

export const InlineEmptyCard: React.FC<InlineEmptyCardProps> = ({
  title,
  body,
  icon = 'file-tray-outline',
  ctaLabel,
  ctaA11yLabel,
  onCtaPress,
}) => (
  <View style={styles.inlineCard}>
    <View style={styles.inlineDisc}>
      <Ionicons name={icon} size={22} color={BRAND_COLORS.goldenYellow} />
    </View>
    <Text style={styles.inlineTitle}>{title}</Text>
    <Text style={styles.inlineBody}>{body}</Text>
    {ctaLabel && onCtaPress ? (
      <TouchableOpacity
        style={styles.inlineCta}
        onPress={onCtaPress}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={ctaA11yLabel ?? ctaLabel}
      >
        <Text style={styles.inlineCtaText}>{ctaLabel}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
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
  goldDisc: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    marginBottom: SPACING.xs,
  },
  goldBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
  },
  goldBadgeText: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.brandOnDark },
  inlineCard: {
    marginHorizontal: SPACING.screenPadding,
    marginTop: SPACING.lg,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    backgroundColor: SURFACE_DARK.surface2,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  inlineDisc: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    marginBottom: SPACING.xxs,
  },
  inlineTitle: {
    ...TYPOGRAPHY.titleMd,
    color: SURFACE_DARK.textPrimary,
    textAlign: 'center',
  },
  inlineBody: {
    ...TYPOGRAPHY.bodySm,
    color: SURFACE_DARK.textSecondary,
    textAlign: 'center',
  },
  inlineCta: {
    marginTop: SPACING.sm,
    minHeight: 48,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCtaText: { ...TYPOGRAPHY.labelLg, color: SURFACE_DARK.brandOnDark },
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
