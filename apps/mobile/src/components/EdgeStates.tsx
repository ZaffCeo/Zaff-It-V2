import React, { useEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
  type ColorSchemeMode,
} from '@zaff-it/shared/tokens';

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
  const breathe = useRef(new Animated.Value(1)).current;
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
        backgroundColor: BRAND_COLORS.goldenYellowGlow,
        borderWidth: 2,
        borderColor: BRAND_COLORS.goldBorder,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: SPACING.md,
      }}
    >
      <Animated.Image
        source={require('../../assets/zaffy-mascot-v2.png')}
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
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.cta,
        { opacity: pressed ? 0.9 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={17} color={BRAND_COLORS.charcoalBlack} /> : null}
      <Text style={styles.ctaText}>{label}</Text>
    </Pressable>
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

/** Internet down / network error — retry-driven, no fabricated helplines. */
export const NoInternetState: React.FC<
  BaseProps & { onRetry: () => void; title?: string; subtitle?: string }
> = ({ mode = 'light', style, onRetry, title, subtitle }) => {
  const surface = useSurface(mode);
  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.haloAlt}>
        <Ionicons name="wifi-outline" size={44} color={BRAND_COLORS.goldenYellow} />
      </View>
      <Text style={[styles.title, { color: surface.textPrimary }]}>
        {title ?? 'No internet connection'}
      </Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>
        {subtitle ??
          'Zaffy is ready to look up your orders. Reconnect and try again.'}
      </Text>
      <GoldCta label="Try again" onPress={onRetry} icon="refresh" />
      <SoftChip label="Delivery in 25–30 min in Makrana" icon="time-outline" />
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
        We are coming to your area soon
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
  return (
    <View style={[styles.wrap, style]}>
      <MascotHalo size={120} />
      <Text style={[styles.title, { color: surface.textPrimary }]}>
        Your cart is empty
      </Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>
        From milk to marble — everything from Makrana stores in 25–30 minutes. Ask Zaffy for anything.
      </Text>
      <GoldCta label="Browse stores" onPress={onBrowse} icon="storefront-outline" />
      {onExplore ? (
        <Pressable
          onPress={onExplore}
          accessibilityRole="button"
          accessibilityLabel="Explore categories"
          style={styles.linkBtn}
        >
          <Text
            style={[
              styles.linkText,
              {
                color:
                  mode === 'dark'
                    ? BRAND_COLORS.goldenYellow
                    : BRAND_COLORS.goldPressedText,
              },
            ]}
          >
            Browse categories
          </Text>
          <Ionicons
            name="arrow-forward"
            size={14}
            color={mode === 'dark' ? BRAND_COLORS.goldenYellow : BRAND_COLORS.goldPressedText}
          />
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
  const surface = useSurface(mode);
  return (
    <View style={[styles.wrap, style]}>
      <MascotHalo size={116} />
      <Text style={[styles.title, { color: surface.textPrimary }]}>
        "{query}" returned no results
      </Text>
      <Text style={[styles.subtitle, { color: surface.textSecondary }]}>
        Check the spelling, or try one of these popular items — Zaffy also understands close matches.
      </Text>
      <View style={styles.promptWrap}>
        {prompts.slice(0, 6).map((p) => (
          <Pressable
            key={p.id}
            onPress={() => onPrompt(p.query)}
            accessibilityRole="button"
            accessibilityLabel={`Search ${p.label}`}
            style={[
              styles.promptChip,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.promptChipText, { color: surface.textPrimary }]}>
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {onExplore ? (
        <GoldCta label="Browse categories" onPress={onExplore} icon="grid-outline" />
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
      {ctaLabel && onCtaPress ? (
        <GoldCta label={ctaLabel} onPress={onCtaPress} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: SPACING.xl, paddingHorizontal: SPACING.lg },
  haloAlt: {
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    borderWidth: 2,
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
    shadowColor: '#000',
    shadowOpacity: 0.10,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  ctaText: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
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
  softChipText: { fontSize: TYPOGRAPHY.captionMin.fontSize, fontWeight: '700', color: BRAND_COLORS.charcoalBlack },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: SPACING.sm, paddingVertical: 8 },
  linkText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  promptWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.xs, marginBottom: SPACING.sm },
  promptChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
    backgroundColor: BRAND_COLORS.pureWhite,
  },
  promptChipText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '600' },
});
