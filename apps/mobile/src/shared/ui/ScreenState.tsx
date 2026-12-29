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
  SURFACE_CREAM,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

const backToCustomer = () => useAppStore.getState().setRole('customer');

export type ScreenStateMode = 'dark' | 'light' | 'cream';

function statePalette(mode: ScreenStateMode) {
  if (mode === 'dark') {
    return {
      safeBg: SURFACE_DARK.background,
      cardBg: SURFACE_DARK.surface2,
      cardBorder: SURFACE_DARK.border,
      textPrimary: SURFACE_DARK.textPrimary,
      textSecondary: SURFACE_DARK.textSecondary,
      errBg: STATUS_COLORS.errorBgDark,
      errFg: STATUS_COLORS.errorBright,
      goldBg: BRAND_COLORS.goldenYellowGlow,
      goldFg: SURFACE_DARK.brandOnDark,
      goldIcon: BRAND_COLORS.goldenYellow,
      ctaBorder: BRAND_COLORS.goldBorder,
      ctaText: SURFACE_DARK.brandOnDark,
      retryText: SURFACE_DARK.onPrimary,
      chipTone: 'dark' as const,
    };
  }
  const s = mode === 'cream' ? SURFACE_CREAM : SURFACE_LIGHT;
  return {
    safeBg: s.background,
    cardBg: s.surface1,
    cardBorder: s.border,
    textPrimary: s.textPrimary,
    textSecondary: s.textSecondary,
    errBg: STATUS_COLORS.errorBgLight,
    errFg: STATUS_COLORS.errorTextLight,
    goldBg: BRAND_COLORS.goldSoft,
    goldFg: BRAND_COLORS.goldInkDeep,
    goldIcon: BRAND_COLORS.goldInkDeep,
    ctaBorder: s.borderStrong,
    ctaText: s.textPrimary,
    retryText: BRAND_COLORS.charcoalBlack,
    chipTone: 'light' as const,
  };
}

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
  /** Surface mode (`dark` default for partner shells; `cream` / `light` for customer). */
  mode?: ScreenStateMode;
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
  mode = 'dark',
}) => {
  const p = statePalette(mode);
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: p.safeBg }]} edges={['top', 'bottom']}>
      {back ? <ScreenBackChip fallback={backToCustomer} tone={p.chipTone} /> : null}
      <View style={styles.container}>
        <View style={[styles.disc, { backgroundColor: p.errBg }]}>
          <Ionicons name={icon} size={26} color={p.errFg} />
        </View>
        {badge ? (
          <View style={[styles.badge, { backgroundColor: p.errBg }]}>
            <Text style={[styles.badgeText, { color: p.errFg }]}>{badge}</Text>
          </View>
        ) : null}
        <Text style={[styles.title, { color: p.textPrimary }]}>{title}</Text>
        <Text style={[styles.body, { color: p.textSecondary }]}>{body}</Text>
        <TouchableOpacity
          style={styles.retry}
          onPress={onRetry}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={retryA11yLabel ?? retryLabel}
        >
          <Text style={[styles.retryText, { color: p.retryText }]}>{retryLabel}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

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
  /** Surface mode (`dark` default for partner shells; `cream` / `light` for customer). */
  mode?: ScreenStateMode;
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
  mode = 'dark',
}) => {
  const p = statePalette(mode);
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: p.safeBg }]} edges={['top', 'bottom']}>
      {back ? <ScreenBackChip fallback={backToCustomer} tone={p.chipTone} /> : null}
      <View style={styles.container}>
        <View style={[styles.goldDisc, { backgroundColor: p.goldBg }]}>
          <Ionicons name={icon} size={26} color={p.goldIcon} />
        </View>
        {badge ? (
          <View style={[styles.goldBadge, { backgroundColor: p.goldBg }]}>
            <Text style={[styles.goldBadgeText, { color: p.goldFg }]}>{badge}</Text>
          </View>
        ) : null}
        <Text style={[styles.title, { color: p.textPrimary }]}>{title}</Text>
        <Text style={[styles.body, { color: p.textSecondary }]}>{body}</Text>
        {ctaLabel && onCtaPress ? (
          <TouchableOpacity
            style={styles.retry}
            onPress={onCtaPress}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={ctaA11yLabel ?? ctaLabel}
          >
            <Text style={[styles.retryText, { color: p.retryText }]}>{ctaLabel}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </SafeAreaView>
  );
};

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
  mode?: ScreenStateMode;
}

export const InlineEmptyCard: React.FC<InlineEmptyCardProps> = ({
  title,
  body,
  icon = 'file-tray-outline',
  ctaLabel,
  ctaA11yLabel,
  onCtaPress,
  mode = 'dark',
}) => {
  const p = statePalette(mode);
  return (
    <View
      style={[
        styles.inlineCard,
        { backgroundColor: p.cardBg, borderColor: p.cardBorder },
      ]}
    >
      <View style={[styles.inlineDisc, { backgroundColor: p.goldBg }]}>
        <Ionicons name={icon} size={22} color={p.goldIcon} />
      </View>
      <Text style={[styles.inlineTitle, { color: p.textPrimary }]}>{title}</Text>
      <Text style={[styles.inlineBody, { color: p.textSecondary }]}>{body}</Text>
      {ctaLabel && onCtaPress ? (
        <TouchableOpacity
          style={[styles.inlineCta, { borderColor: p.ctaBorder }]}
          onPress={onCtaPress}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={ctaA11yLabel ?? ctaLabel}
        >
          <Text style={[styles.inlineCtaText, { color: p.ctaText }]}>{ctaLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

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
