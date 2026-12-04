/**
 * Chrome — shared premium UI chrome for Wave-A polish.
 * ScreenHeader / SectionCard / StatTile / LinkRow / ComingSoonCard / StatusChip.
 * Every component is mode-aware (dark/light) and uses the shared token system.
 */
import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  DEPTH,
  RADII,
  SEMANTIC_RAMPS,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { useNavigation } from '@react-navigation/native';

export type ChromeMode = 'dark' | 'light';

const surfaceFor = (mode: ChromeMode): any =>
  mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;

const TONE_PALETTE = {
  success: {
    bgDark: 'rgba(12,131,31,0.18)',
    bgLight: '#DCFCE7',
    fgDark: BRAND_COLORS.electricGreenLight,
    fgLight: '#0A6919',
  },
  warning: {
    bgDark: 'rgba(245,158,11,0.18)',
    bgLight: SEMANTIC_RAMPS.warning.surface,
    fgDark: SEMANTIC_RAMPS.warning.textOnDark,
    fgLight: SEMANTIC_RAMPS.warning.textOnSurface,
  },
  error: {
    bgDark: 'rgba(220,38,38,0.18)',
    bgLight: '#FEE2E2',
    fgDark: '#EF4444',
    fgLight: '#991B1B',
  },
  info: {
    bgDark: 'rgba(37,99,235,0.18)',
    bgLight: '#DBEAFE',
    fgDark: '#60A5FA',
    fgLight: '#1E40AF',
  },
  gold: {
    bgDark: 'rgba(255,199,3,0.16)',
    bgLight: BRAND_COLORS.goldSoft,
    fgDark: BRAND_COLORS.goldenYellow,
    fgLight: BRAND_COLORS.goldInkDeep,
  },
} as const;

export type ChipTone = keyof typeof TONE_PALETTE;

// ---------------------------------------------------------------------------
// ScreenHeader — 44dp back, title stack, optional right node
// ---------------------------------------------------------------------------
export const ScreenHeader: React.FC<{
  title: string;
  subtitle?: string;
  mode: ChromeMode;
  onBack?: () => void;
  right?: React.ReactNode;
}> = ({ title, subtitle, mode, onBack, right }) => {
  const surface = surfaceFor(mode);
  return (
    <View style={[styles.header, { borderBottomColor: surface.border }]}>
      {onBack !== undefined ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={[
            styles.backBtn,
            { backgroundColor: surface.surface2, borderColor: surface.border },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={surface.textPrimary} />
        </Pressable>
      ) : (
        <View style={styles.headerSpacer} />
      )}
      <View style={styles.headerTextWrap}>
        <Text
          numberOfLines={1}
          style={[styles.headerTitle, { color: surface.textPrimary }]}
        >
          {title}
        </Text>
        {subtitle !== undefined ? (
          <Text
            numberOfLines={1}
            style={[styles.headerSub, { color: surface.textMuted }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right !== undefined ? <View>{right}</View> : <View style={styles.headerSpacer} />}
    </View>
  );
};

// ---------------------------------------------------------------------------
// SectionCard — consistent premium card
// ---------------------------------------------------------------------------
export const SectionCard: React.FC<{
  mode: ChromeMode;
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
}> = ({ mode, children, style }) => {
  const surface = surfaceFor(mode);
  const extra: any[] = Array.isArray(style)
    ? (style as any[])
    : style !== undefined
      ? [style as any]
      : [];
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: surface.surface1,
          borderColor: surface.border,
        },
        mode === 'dark' ? DEPTH.cardDark : DEPTH.cardLight,
        ...extra,
      ]}
    >
      {children}
    </View>
  );
};

// ---------------------------------------------------------------------------
// StatTile — hero stat (value + label + icon)
// ---------------------------------------------------------------------------
export const StatTile: React.FC<{
  mode: ChromeMode;
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  accent?: boolean;
  onPress?: () => void;
}> = ({ mode, icon, value, label, accent = false, onPress }) => {
  const surface = surfaceFor(mode);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={[
        styles.statTile,
        {
          backgroundColor: accent
            ? mode === 'dark'
              ? 'rgba(255,199,3,0.10)'
              : BRAND_COLORS.goldSoft
            : surface.surface2,
          borderColor: accent ? BRAND_COLORS.goldBorder : surface.border,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={16}
        color={accent ? BRAND_COLORS.goldenYellow : surface.textMuted}
      />
      <Text
        numberOfLines={1}
        style={[styles.statValue, { color: surface.textPrimary }]}
      >
        {value}
      </Text>
      <Text
        numberOfLines={1}
        style={[styles.statLabel, { color: surface.textMuted }]}
      >
        {label}
      </Text>
    </Pressable>
  );
};

// ---------------------------------------------------------------------------
// LinkRow — 56dp navigable row with icon, title, subtitle, chevron
// ---------------------------------------------------------------------------
export const LinkRow: React.FC<{
  mode: ChromeMode;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress: () => void;
  tint?: string;
  badge?: string;
  last?: boolean;
}> = ({ mode, icon, title, subtitle, onPress, tint, badge, last = false }) => {
  const surface = surfaceFor(mode);
  const rowTint = tint ?? surface.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[
        styles.linkRow,
        !last
          ? {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: surface.borderAlt,
            }
          : null,
      ]}
    >
      <View
        style={[
          styles.linkIcon,
          {
            backgroundColor:
              tint !== undefined
                ? mode === 'dark'
                  ? 'rgba(255,199,3,0.12)'
                  : BRAND_COLORS.goldSoft
                : surface.surface2,
          },
        ]}
      >
        <Ionicons name={icon} size={18} color={rowTint} />
      </View>
      <View style={styles.linkTextWrap}>
        <Text
          numberOfLines={1}
          style={[styles.linkTitle, { color: surface.textPrimary }]}
        >
          {title}
          {badge !== undefined ? (
            <Text style={[styles.linkBadge, { color: BRAND_COLORS.goldenYellow }]}>
              {'  '}{badge}
            </Text>
          ) : null}
        </Text>
        {subtitle !== undefined ? (
          <Text
            numberOfLines={1}
            style={[styles.linkSub, { color: surface.textMuted }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={surface.textMuted} />
    </Pressable>
  );
};

// ---------------------------------------------------------------------------
// ComingSoonCard — the horizontal service card on home.
//
// Two states, and the chip must tell the truth in both:
//
//   'coming-soon' (default)  the vertical is not built. Chip reads COMING SOON.
//   'live'                   the vertical IS built and the tap navigates to it.
//                            Chip reads LIVE.
//
// The second state exists because Laundry and Home Services shipped before the
// label did: their screens, RPCs (create_laundry_order, create_service_request,
// accept_service_quote) and navigation routes were all live while the home card
// still promised they were coming. Telling a customer a working feature is
// unavailable is the same kind of dishonesty as the reverse, and it was the
// reason a live service looked dead on the first screen anyone sees.
// ---------------------------------------------------------------------------
export const ComingSoonCard: React.FC<{
  mode: ChromeMode;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  note?: string;
  onPress?: () => void;
  width?: number;
  /** 'live' when the tap opens a working screen; defaults to the honest placeholder. */
  status?: 'coming-soon' | 'live';
}> = ({ mode, icon, title, subtitle, note, onPress, width = 210, status = 'coming-soon' }) => {
  const surface = surfaceFor(mode);
  const chipFg = mode === 'dark' ? BRAND_COLORS.goldenYellow : BRAND_COLORS.goldInkDeep;
  const isLive = status === 'live';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[
        styles.comingCard,
        {
          width,
          backgroundColor: mode === 'dark' ? 'rgba(255,199,3,0.08)' : BRAND_COLORS.goldSoft,
          borderColor: BRAND_COLORS.goldBorder,
        },
      ]}
    >
      <View style={styles.comingTopRow}>
        <View style={styles.comingIcon}>
          <Ionicons name={icon} size={20} color={BRAND_COLORS.charcoalBlack} />
        </View>
        <View
          style={[
            styles.comingChip,
            isLive ? { backgroundColor: BRAND_COLORS.electricGreen, borderColor: BRAND_COLORS.electricGreen } : null,
          ]}
        >
          <Text style={[styles.comingChipText, { color: isLive ? BRAND_COLORS.charcoalBlack : chipFg }]}>
            {isLive ? 'LIVE' : 'COMING SOON'}
          </Text>
        </View>
      </View>
      <Text
        numberOfLines={1}
        style={[styles.comingTitle, { color: surface.textPrimary }]}
      >
        {title}
      </Text>
      <Text
        numberOfLines={2}
        style={[styles.comingSub, { color: surface.textSecondary }]}
      >
        {subtitle}
      </Text>
      {note !== undefined ? (
        <Text
          numberOfLines={1}
          style={[styles.comingNote, { color: surface.textMuted }]}
        >
          {note}
        </Text>
      ) : null}
    </Pressable>
  );
};

// ---------------------------------------------------------------------------
// StatusChip — small pill for statuses
// ---------------------------------------------------------------------------
export const StatusChip: React.FC<{
  mode: ChromeMode;
  label: string;
  tone: ChipTone;
}> = ({ mode, label, tone }) => {
  const palette = TONE_PALETTE[tone];
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: mode === 'dark' ? palette.bgDark : palette.bgLight },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: mode === 'dark' ? palette.fgDark : palette.fgLight },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
  },
  headerSpacer: {
    width: 44,
  },
  headerTitle: {
    ...TYPOGRAPHY.headlineMd,
  },
  headerSub: {
    ...TYPOGRAPHY.bodySm,
    marginTop: 1,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.cardPadding,
  },
  statTile: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  statLabel: {
    ...TYPOGRAPHY.captionMin,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 56,
    paddingVertical: SPACING.sm,
  },
  linkIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTextWrap: {
    flex: 1,
  },
  linkTitle: {
    ...TYPOGRAPHY.titleMd,
  },
  linkBadge: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '900',
  },
  linkSub: {
    ...TYPOGRAPHY.bodySm,
    marginTop: 1,
  },
  comingCard: {
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    padding: SPACING.cardPadding,
    gap: 4,
  },
  comingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  comingIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comingChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    backgroundColor: 'rgba(255,199,3,0.14)',
  },
  comingChipText: {
    ...TYPOGRAPHY.captionMin,
    fontSize: 9,
    fontWeight: '900',
  },
  comingTitle: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  comingSub: {
    ...TYPOGRAPHY.bodySm,
  },
  comingNote: {
    ...TYPOGRAPHY.captionMin,
  },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  chipText: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '800',
  },
});

/** AUDIT Wave B (H13/H14): visible DEMO label for sample-data surfaces —
    founder honesty rule: koi screen live data ka illusion nahi de sakti. */
const demoBannerStyles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.45)',
    backgroundColor: 'rgba(255,199,3,0.10)',
  },
  icon: { fontSize: 12 },
  text: { flex: 1, fontSize: 11, fontWeight: '700', letterSpacing: 0.2, color: BRAND_COLORS.goldenYellow },
});

export const DemoDataBanner: React.FC<{ note?: string }> = ({ note }) => (
  <View style={demoBannerStyles.wrap} accessibilityLabel="Demo data notice">
    <Text style={demoBannerStyles.icon}>🧪</Text>
    <Text style={demoBannerStyles.text} numberOfLines={2}>
      {note ?? 'Demo data — live backend coming soon'}
    </Text>
  </View>
);

/** AUDIT Wave B6: founder rule — EVERY screen has a back affordance.
    goBack when a stack entry exists; role-tab roots fall back to the
    customer shell (super-app home). */
const backChipStyles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 2 },
  chip: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18,20,22,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,214,0,0.35)',
  },
});

export const ScreenBackChip: React.FC<{ fallback?: () => void }> = ({ fallback }) => {
  const navigation = useNavigation<{ canGoBack: () => boolean; goBack: () => void }>();
  return (
    <View style={backChipStyles.row}>
      <Pressable
        onPress={() => {
          if (navigation.canGoBack?.()) navigation.goBack();
          else fallback?.();
        }}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={8}
        style={backChipStyles.chip}
      >
        <Ionicons name="arrow-back" size={18} color={BRAND_COLORS.goldenYellow} />
      </Pressable>
    </View>
  );
};
