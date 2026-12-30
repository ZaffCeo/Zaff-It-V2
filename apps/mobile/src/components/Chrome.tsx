/**
 * Chrome — shared premium UI chrome for Wave-A polish.
 * ScreenHeader / SectionCard / StatTile / LinkRow / ComingSoonCard / StatusChip.
 * Every component is mode-aware (dark/light) and uses the shared token system.
 */
import React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_FAMILY,
  DEPTH,
  RADII,
  RADIUS_ROLE,
  SEMANTIC_RAMPS,
  SPACING,
  SURFACE_CREAM,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, GLASS_SURFACE, WARM } from '@zaff-it/shared/warm';
import { useNavigation } from '@react-navigation/native';

export type ChromeMode = 'dark' | 'light';

/**
 * The surface ramp for a chrome mode, typed as the *union* of the two ramps rather
 * than as `any`.
 *
 * `any` here switched off every property check on `surface.*` at all ~40 call sites
 * in this file: a renamed ramp key became a silent `undefined` instead of a compile
 * error. Both ramps are generated from the same shape, so the union reads every key
 * they share — which is every key any caller uses.
 */
type ChromeSurface = typeof SURFACE_DARK | typeof SURFACE_LIGHT;
const surfaceFor = (mode: ChromeMode): ChromeSurface =>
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
    bgDark: brandAlpha(0.16),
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
        <Text numberOfLines={1} style={[styles.headerTitle, { color: surface.textPrimary }]}>
          {title}
        </Text>
        {subtitle !== undefined ? (
          <Text numberOfLines={1} style={[styles.headerSub, { color: surface.textMuted }]}>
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
  const extra: ViewStyle[] = Array.isArray(style) ? style : style !== undefined ? [style] : [];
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
  const iconDiscBg = accent
    ? brandAlpha(mode === 'dark' ? 0.16 : 0.1)
    : mode === 'dark'
      ? surface.surface3
      : WARM.sandTint;
  const iconColor = accent
    ? mode === 'dark'
      ? BRAND_FAMILY.brandOnDark
      : BRAND_FAMILY.brandInk
    : surface.textMuted;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityState={{ disabled: !onPress }}
      accessibilityRole={onPress ? 'button' : undefined}
      /* A stat is a number *and* what it counts; a screen reader given only the
         number reads "42" and nothing else. Both already arrive translated. */
      accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => [
        styles.statTile,
        {
          backgroundColor: accent
            ? mode === 'dark'
              ? brandAlpha(0.08)
              : WARM.surface
            : mode === 'dark'
              ? surface.surface2
              : WARM.surface,
          borderColor: accent
            ? brandAlpha(mode === 'dark' ? 0.4 : 0.28)
            : mode === 'dark'
              ? surface.border
              : WARM.sandBorder,
        },
        pressed && onPress ? { opacity: 0.9, transform: [{ scale: 0.985 }] } : null,
      ]}
    >
      <View style={[styles.statIconDisc, { backgroundColor: iconDiscBg }]}>
        <Ionicons name={icon} size={15} color={iconColor} />
      </View>
      <Text numberOfLines={1} style={[styles.statValue, { color: surface.textPrimary }]}>
        {value}
      </Text>
      {/*
        Two lines, not one. The pixel audit found the label truncated in this
        tile on a 390px screen: a three-up row leaves ~118px per tile, and a
        two-word label such as "Zaff-It Pro" does not fit on one line at the
        label size. One line plus an ellipsis turns a label into a puzzle; two
        lines costs 14px of height and keeps the meaning.
      */}
      <Text numberOfLines={2} style={[styles.statLabel, { color: surface.textMuted }]}>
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
  /* The badge is brand-as-text on whichever chrome it sits on; the raw brand is
   * 3.41:1 on charcoal, so dark chrome uses the ramp's derived brand. */
  const badgeTint = mode === 'dark' ? SURFACE_DARK.brandOnDark : BRAND_FAMILY.brandText;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${title}, ${subtitle}, ${badge}` : `${title}, ${subtitle}`}
      style={({ pressed }) => [
        styles.linkRow,
        pressed ? { backgroundColor: surface.surface2, opacity: 0.84 } : null,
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
                  ? brandAlpha(0.12)
                  : BRAND_COLORS.goldSoft
                : surface.surface2,
          },
        ]}
      >
        <Ionicons name={icon} size={18} color={rowTint} />
      </View>
      <View style={styles.linkTextWrap}>
        <Text numberOfLines={1} style={[styles.linkTitle, { color: surface.textPrimary }]}>
          {title}
          {badge !== undefined ? (
            <Text style={[styles.linkBadge, { color: badgeTint }]}>
              {'  '}
              {badge}
            </Text>
          ) : null}
        </Text>
        {subtitle !== undefined ? (
          <Text numberOfLines={1} style={[styles.linkSub, { color: surface.textMuted }]}>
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
}> = ({ mode, icon, title, subtitle, note, onPress, width = 188, status = 'coming-soon' }) => {
  const surface = surfaceFor(mode);
  const chipFg = mode === 'dark' ? BRAND_COLORS.goldenYellow : BRAND_COLORS.goldInkDeep;
  const isLive = status === 'live';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      /* The note carries the honesty ("opens soon"), so it is part of the name —
         a control announced only as its title would sound available. */
      accessibilityLabel={note ? `${title}, ${subtitle}, ${note}` : `${title}, ${subtitle}`}
      style={({ pressed }) => [
        styles.comingCard,
        {
          width,
          /*
           * White card, sand hairline — the warm palette's card, not a green
           * tint. `goldSoft` is the brand's soft tint, and on the old saffron
           * brand that was a warm cream; on the leaf brand the same token is a
           * mint, which read as a different design language sitting next to the
           * alabaster page.
           */
          backgroundColor: mode === 'dark' ? brandAlpha(0.08) : WARM.surface,
          borderColor: mode === 'dark' ? BRAND_COLORS.goldBorder : WARM.sandBorder,
        },
        pressed && onPress ? { opacity: 0.92, transform: [{ scale: 0.985 }] } : null,
      ]}
    >
      <View style={styles.comingTopRow}>
        <View
          style={[styles.comingIcon, mode === 'dark' ? null : { backgroundColor: WARM.sandTint }]}
        >
          <Ionicons name={icon} size={20} color={WARM.ink} />
        </View>
        <View
          style={[
            styles.comingChip,
            isLive
              ? {
                  backgroundColor: BRAND_COLORS.electricGreen,
                  borderColor: BRAND_COLORS.electricGreen,
                }
              : null,
          ]}
        >
          {/* White on the LIVE green measures 5.95:1; the brand ink used to give
              2.92:1 — it is the ink for the gold fill, not for `electricGreen`. */}
          <Text
            style={[styles.comingChipText, { color: isLive ? BRAND_COLORS.pureWhite : chipFg }]}
          >
            {isLive ? 'LIVE' : 'COMING SOON'}
          </Text>
        </View>
      </View>
      <Text numberOfLines={1} style={[styles.comingTitle, { color: surface.textPrimary }]}>
        {title}
      </Text>
      <Text numberOfLines={2} style={[styles.comingSub, { color: surface.textSecondary }]}>
        {subtitle}
      </Text>
      {note !== undefined ? (
        <Text numberOfLines={2} style={[styles.comingNote, { color: surface.textMuted }]}>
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
      style={[styles.chip, { backgroundColor: mode === 'dark' ? palette.bgDark : palette.bgLight }]}
    >
      <Text
        style={[styles.chipText, { color: mode === 'dark' ? palette.fgDark : palette.fgLight }]}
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
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  statTile: {
    flex: 1,
    borderRadius: RADIUS_ROLE.card,
    borderWidth: 1,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    gap: 4,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  statIconDisc: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  statValue: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  statLabel: {
    ...TYPOGRAPHY.captionMin,
    textAlign: 'center',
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
  /*
   * A hairline instead of 1.5pt, and a fixed content rhythm.
   *
   * On the rendered screen the service cards were the heaviest objects on the page:
   * a 1.5pt border round every one, a 20pt/800 title, and three lines of copy at
   * three different sizes ("₹69 din · ₹99 raat (10PM-6AM)" wrapping mid-number, then
   * "Ordering opens at checko…"). A card in a row of cards should be a picture, a
   * name and one supporting line. The note gets its own line and may wrap to two:
   * "Ordering opens at checko…" was a sentence cut in half, and the card is tall
   * enough to finish it.
   */
  comingCard: {
    borderRadius: RADIUS_ROLE.card,
    borderWidth: 1,
    padding: 14,
    gap: 4,
    minHeight: 162,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  comingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  comingIcon: {
    width: 38,
    height: 38,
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
    backgroundColor: brandAlpha(0.14),
  },
  comingChipText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  comingTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: -0.1,
    marginTop: 4,
  },
  comingSub: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  comingNote: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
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

/** AUDIT Wave B6: founder rule — EVERY screen has a back affordance.
    goBack when a stack entry exists; role-tab roots fall back to the
    customer shell (super-app home). */
const backChipStyles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 2 },
  chip: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GLASS_SURFACE.dark.fill,
    borderWidth: 1,
    borderColor: GLASS_SURFACE.dark.goldBorder,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.dark.blur,
          WebkitBackdropFilter: GLASS_SURFACE.dark.blur,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  chipLight: {
    backgroundColor: GLASS_SURFACE.light.fillStrong,
    borderColor: GLASS_SURFACE.light.border,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blur,
          WebkitBackdropFilter: GLASS_SURFACE.light.blur,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
});

export const ScreenBackChip: React.FC<{ fallback?: () => void; tone?: 'dark' | 'light' }> = ({
  fallback,
  tone = 'dark',
}) => {
  const navigation = useNavigation<{ canGoBack: () => boolean; goBack: () => void }>();
  const light = tone === 'light';
  return (
    <View style={backChipStyles.row}>
      <Pressable
        onPress={() => {
          if (navigation.canGoBack?.()) navigation.goBack();
          else fallback?.();
        }}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={({ pressed }) => [
          backChipStyles.chip,
          light ? backChipStyles.chipLight : null,
          pressed ? { opacity: 0.78 } : null,
        ]}
      >
        <Ionicons
          name="arrow-back"
          size={18}
          color={light ? SURFACE_CREAM.textPrimary : BRAND_COLORS.goldenYellow}
        />
      </Pressable>
    </View>
  );
};
