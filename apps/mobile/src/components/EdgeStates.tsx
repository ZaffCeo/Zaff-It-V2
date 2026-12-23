import React, { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { Text } from '@/components/LocalizedText';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_FAMILY,
  CARD,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
  type ColorSchemeMode,
} from '@zaff-it/shared/tokens';
import { PressableScale } from '@/shared/ui';
import { ErrorRetryBanner, LoadingSkeleton } from './StateViews';

/**
 * Wave 27 — premium edge-state library (Stitch design language):
 * warm surfaces, cyber-gold accents, Zaffy mascot art, honest Hinglish copy.
 * Every variant is display-honest: no fabricated phone numbers, fake notify
 * APIs or unbacked promises — CTAs only navigate/retry what actually exists.
 */

interface BaseProps {
  mode?: ColorSchemeMode;
  style?: StyleProp<ViewStyle>;
}

function useSurface(mode: ColorSchemeMode = 'light') {
  return mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
}

function MascotHalo({ size = 132 }: { size?: number }) {
  const reduced = usePrefersReducedMotion();
  // W30 founder: Zaffy idle "breathing" — the ONE permitted looping
  // animation on edge-state screens (max-1-loop rule). Reduced-motion
  // users get the static crisp mascot instead.
  const breathe = useAnimatedValue(1);
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1.03,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, reduced]);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: brandAlpha(0.08),
        borderWidth: 1.5,
        borderColor: BRAND_COLORS.goldBorder,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: SPACING.md,
      }}
    >
      <Animated.Image
        source={require('../../assets/zaffy-mascot-v2.webp')}
        style={{
          width: size * 0.66,
          height: size * 0.62,
          transform: [{ scale: breathe }],
        }}
        resizeMode="contain"
      />
    </View>
  );
}

function GoldCta({
  label,
  onPress,
  icon,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <PressableScale
      onPress={onPress}
      pressScale={0.97}
      accessibilityRole="button"
      accessibilityLabel={label}
      containerStyle={styles.cta}
    >
      {icon ? <Ionicons name={icon} size={17} color={BRAND_FAMILY.onBrand} /> : null}
      <Text style={styles.ctaText}>{label}</Text>
    </PressableScale>
  );
}

function SoftChip({ label, icon }: { label: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.softChip}>
      <Ionicons name={icon} size={13} color={BRAND_COLORS.goldenYellow} />
      <Text style={styles.softChipText}>{label}</Text>
    </View>
  );
}

/**
 * A4 — offline, as a BANNER rather than a full-screen state.
 *
 * ── WHY NOT A SCREEN ────────────────────────────────────────────────────────
 * The obvious wiring was to render this full-screen whenever the device is
 * offline. That is wrong for this app in a way that is easy to miss: the basket
 * lives in zustand and is persisted to the device, and order history is cached.
 * A customer on a train with no signal can still read their basket and their
 * last order — and a full-screen "no internet" removes exactly that. Offline is
 * a degraded mode, not an empty one.
 *
 * So this renders as a strip ABOVE content, never instead of it, and it says
 * what still works. The screen keeps its cached content and its own error
 * handling for requests that fail; this only tells the truth about why.
 *
 * ── WHY `onRetry` IS OPTIONAL ───────────────────────────────────────────────
 * The banner disappears on its own when connectivity returns (see
 * `useNetworkStatus`), so a retry is not required for correctness — it is a
 * convenience for a customer who does not want to wait for the listener. A
 * caller that cannot retry anything passes nothing, rather than passing a
 * no-op that makes a button that does nothing.
 *
 * ── THE PROMISE THAT WAS REMOVED ────────────────────────────────────────────
 * This component used to end with a chip reading "Delivery in 25–30 min in
 * Makrana" — a hardcoded delivery promise on the OFFLINE screen, of all places,
 * where the app cannot know the store's status, the rider pool, or anything
 * else. It is one of the 37 occurrences audit §6.2 counted. Removing it here
 * rather than mounting the component with it is the difference between wiring a
 * state up and shipping a lie on it.
 */
export const NoInternetState: React.FC<
  BaseProps & { onRetry?: () => void; title?: string; subtitle?: string; compact?: boolean }
> = ({ mode = 'light', style, onRetry, title, subtitle, compact = false }) => {
  const surface = useSurface(mode);
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);
  return (
    <View
      style={[
        compact ? styles.offlineStrip : styles.wrap,
        compact && { backgroundColor: surface.surface2, borderColor: surface.border },
        style,
      ]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      {compact ? (
        <>
          <Ionicons name="cloud-offline-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
          <View style={styles.offlineText}>
            <Text style={[styles.offlineTitle, { color: surface.textPrimary }]}>
              {title ?? t.offlineTitle}
            </Text>
            <Text style={[styles.offlineBody, { color: surface.textSecondary }]}>
              {subtitle ?? t.offlineBody}
            </Text>
          </View>
          {onRetry ? (
            <Pressable
              onPress={onRetry}
              accessibilityRole="button"
              accessibilityLabel={t.retryBtn}
              hitSlop={8}
              style={({ pressed }) => [styles.offlineRetry, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Ionicons name="refresh" size={18} color={BRAND_COLORS.charcoalBlack} />
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          <View style={styles.haloAlt}>
            <Ionicons name="wifi-outline" size={44} color={BRAND_COLORS.goldenYellow} />
          </View>
          <Text style={[styles.title, { color: surface.textPrimary }]}>
            {title ?? t.offlineTitle}
          </Text>
          <Text style={[styles.subtitle, { color: surface.textSecondary }]}>
            {subtitle ?? t.offlineBody}
          </Text>
          {onRetry ? <GoldCta label={t.retryBtn} onPress={onRetry} icon="refresh" /> : null}
        </>
      )}
    </View>
  );
};

/** Delivery zone unserviceable — honest "coming soon" promise already backed
 * by the zone serviceability system (no fake notify-me API). */
export const UnserviceableState: React.FC<
  BaseProps & { onAreaCheck?: () => void; areaLabel?: string }
> = ({ mode = 'light', style, onAreaCheck, areaLabel }) => {
  const surface = useSurface(mode);
  return (
    <View style={[styles.wrap, style]}>
      <MascotHalo />
      <Text style={[styles.title, { color: surface.textPrimary }]}>
        {getTranslation(useAppStore.getState().language).areaComingSoon}
      </Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>
        {areaLabel
          ? `"${areaLabel}" is outside our delivery zone right now. We will start service here soon.`
          : 'This location is outside our delivery zone right now. We will start service here soon.'}
      </Text>
      {onAreaCheck ? (
        <GoldCta label="Check location again" onPress={onAreaCheck} icon="locate" />
      ) : null}
      <SoftChip label="Full service across Makrana" icon="checkmark-circle" />
    </View>
  );
};

/** Empty basket — mascot + honest navigation CTAs. */
export const EmptyCartPremium: React.FC<
  BaseProps & { onBrowse: () => void; onExplore?: () => void }
> = ({ mode = 'light', style, onBrowse, onExplore }) => {
  const surface = useSurface(mode);
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);
  return (
    <View style={[styles.wrap, style]}>
      <MascotHalo size={120} />
      <Text style={[styles.title, { color: surface.textPrimary }]}>{t.emptyCartTitle}</Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>{t.emptyCartSubtitle}</Text>
      <GoldCta label={t.browseStoresBtn} onPress={onBrowse} icon="storefront-outline" />
      {onExplore ? (
        <Pressable
          onPress={onExplore}
          accessibilityRole="button"
          accessibilityLabel={t.exploreCategoriesBtn}
          style={styles.linkBtn}
        >
          <Text
            style={[
              styles.linkText,
              { color: mode === 'dark' ? SURFACE_DARK.brandOnDark : BRAND_FAMILY.brandText },
            ]}
          >
            {t.browseCategoriesBtn}
          </Text>
          <Ionicons name="arrow-forward" size={14} color={BRAND_COLORS.goldenYellow} />
        </Pressable>
      ) : null}
    </View>
  );
};

/** Search with zero hits — spelling-friendly, prompt-backed. */
export const NoResultsState: React.FC<
  BaseProps & {
    query: string;
    prompts: Array<{ id: string; label: string; query: string }>;
    onPrompt: (query: string) => void;
    onExplore?: () => void;
  }
> = ({ mode = 'light', style, query, prompts, onPrompt, onExplore }) => {
  const language = useAppStore((st) => st.language);
  const t = getTranslation(language);
  const surface = useSurface(mode);
  return (
    <View style={[styles.wrap, style]}>
      <MascotHalo size={116} />
      <Text style={[styles.title, { color: surface.textPrimary }]}>
        {translateTemplate('"{q}" returned no results', language, { q: query })}
      </Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>
        Check the spelling, or try one of these popular items — Zaffy also understands close
        matches.
      </Text>
      <View style={styles.promptWrap}>
        {prompts.slice(0, 6).map((p) => (
          <PressableScale
            key={p.id}
            onPress={() => onPrompt(p.query)}
            pressScale={0.96}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Search {x0}', language, { x0: p.label })}
            containerStyle={[
              styles.promptChip,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.promptChipText, { color: surface.textPrimary }]}>{p.label}</Text>
          </PressableScale>
        ))}
      </View>
      {onExplore ? (
        <GoldCta label={t.browseCategoriesBtn} onPress={onExplore} icon="grid-outline" />
      ) : null}
    </View>
  );
};

/** Generic premium empty for lists (orders, wallet, notifications...). */
export const PremiumEmptyState: React.FC<
  BaseProps & {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle: string;
    ctaLabel?: string;
    onCtaPress?: () => void;
  }
> = ({ mode = 'light', style, icon, title, subtitle, ctaLabel, onCtaPress }) => {
  const surface = useSurface(mode);
  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.haloAlt}>
        <Ionicons name={icon} size={40} color={BRAND_COLORS.goldenYellow} />
      </View>
      <Text style={[styles.title, { color: surface.textPrimary }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>{subtitle}</Text>
      {ctaLabel && onCtaPress ? <GoldCta label={ctaLabel} onPress={onCtaPress} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: SPACING.xl, paddingHorizontal: SPACING.lg },
  /**
   * A4 — the banner form. 16px side padding to match the app's page gutter, and
   * a fixed row height that does not jump when the retry button is absent.
   */
  offlineStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    minHeight: 48,
  },
  offlineText: { flex: 1 },
  offlineTitle: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  offlineBody: { fontSize: TYPOGRAPHY.captionMin.fontSize, lineHeight: 15 },
  offlineRetry: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloAlt: {
    width: 108,
    height: 108,
    borderRadius: RADII.full,
    backgroundColor: brandAlpha(0.08),
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '800', textAlign: 'center' },
  subtitle: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
    maxWidth: 320,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    height: 48,
    justifyContent: 'center',
    minWidth: 200,
    ...CARD.raised.layers.key,
  },
  ctaText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
    color: BRAND_FAMILY.onBrand,
  },
  softChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
  },
  softChipText: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '700',
    color: BRAND_COLORS.charcoalBlack,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: SPACING.sm,
    paddingVertical: 8,
  },
  /* No colour here on purpose: this style is shared by states on cream and on
   * charcoal. The colour is applied at the call site from the surface's own
   * brand-as-text role, because the raw brand fails AA on the dark ramp. */
  linkText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  promptWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  promptChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
    backgroundColor: BRAND_COLORS.pureWhite,
  },
  promptChipText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
});

export interface ScreenStateProps extends BaseProps {
  loading?: boolean;
  loadingRows?: number;
  error?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  empty?: boolean;
  emptyState?: React.ReactNode;
  children: React.ReactNode;
}

const NOOP = () => {};

/** Shared Loading / Error / Empty / Ready coordinator. */
export const ScreenState: React.FC<ScreenStateProps> = ({
  mode = 'light',
  loading = false,
  loadingRows = 3,
  error = null,
  onRetry,
  retryLabel,
  empty = false,
  emptyState = null,
  style,
  children,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);

  if (loading) {
    return (
      <View style={style}>
        <LoadingSkeleton rows={loadingRows} mode={mode} />
      </View>
    );
  }
  if (error) {
    return (
      <View style={style}>
        <ErrorRetryBanner
          message={error}
          retryLabel={retryLabel ?? t.retryBtn}
          onRetry={onRetry ?? NOOP}
          mode={mode}
        />
      </View>
    );
  }
  if (empty && emptyState) {
    return <View style={style}>{emptyState}</View>;
  }
  return <>{children}</>;
};
