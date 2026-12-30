/**
 * Explore's header — one gold block, three rows, nothing clipped.
 *
 * ## Why this is its own file
 *
 * The hero used to live inline in `ExploreScreen` and it was the worst-looking part
 * of the app: at 390dp the location pill lost its last letters, the Z-Coins chip was
 * painted *underneath* it, the search placeholder ran out of room mid-word
 * ("Search rides, karigars, me") and the scan control sat on top of the field it
 * belonged to. Four separate overflows, one cause: five controls and a 118dp mascot
 * competing for 358dp of width, each with `flexShrink` unset.
 *
 * The fix is structural, not cosmetic:
 *
 *   - **the back chevron is gone** — Explore is a tab root, so `canGoBack()` is false
 *     on a cold start and the control was a no-op; Home is one tab away anyway;
 *   - **the wallet is an icon, not a chip** — "Z-Coins" as text cost 96dp to say
 *     what a wallet glyph beside a pin already says;
 *   - **the mascot moved to the empty states** — the house rule is small mark in
 *     chrome, full mascot in empty states, and a 118dp scene in a header that the
 *     customer sees on every visit is the wrong half of that rule;
 *   - **scan is its own 44dp button** — a text label inside a text field is exactly
 *     the kind of overlap the search bar kept producing.
 *
 * What is left is 358dp of width spent on three things: where you are, what this
 * screen is for, and how to search it.
 */

import React from 'react';
import { Text, TextInput } from '@/components/LocalizedText';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  BRAND_COLORS,
  BRAND_FAMILY,
  RADII,
  RADIUS_ROLE,
  SPACING,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

import { BrandMark } from './ExploreKit';
import { ON_GOLD, surface } from '@/features/explore/exploreStyles';

const EXPLORE_BANNER = require('../../../assets/explore/explore-banner.webp');

export interface ExploreHeroProps {
  /** The bilingual subtitle line already in the phrase catalogue. */
  title: string;
  subtitle: string;
  zoneName?: string;
  searchHint: string;
  scanLabel: string;
  /** Dictionary string for the clear button — no literal accessibility labels. */
  clearLabel: string;
  walletLabel: string;
  accountLabel: string;
  query: string;
  onChangeQuery: (value: string) => void;
  onOpenWallet: () => void;
  onOpenAccount: () => void;
  onScan: () => void;
  onOpenZone: () => void;
}

export const ExploreHero: React.FC<ExploreHeroProps> = ({
  title,
  subtitle,
  zoneName,
  searchHint,
  scanLabel,
  clearLabel,
  walletLabel,
  accountLabel,
  query,
  onChangeQuery,
  onOpenWallet,
  onOpenAccount,
  onScan,
  onOpenZone,
}) => (
  <View style={styles.head}>
    {/* ── row 1 · where you are ──────────────────────────────────────────── */}
    <View style={styles.row}>
      <BrandMark size={24} />
      <Pressable
        onPress={onOpenZone}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={zoneName ?? subtitle}
        style={({ pressed }) => [styles.zonePill, pressed && styles.pressed]}
      >
        <Ionicons name="location" size={13} color={ON_GOLD} />
        <Text style={styles.zoneText} numberOfLines={1}>
          {zoneName ?? subtitle}
        </Text>
        <Ionicons name="chevron-down" size={12} color={ON_GOLD} />
      </Pressable>
      <View style={styles.spacer} />
      <Pressable
        onPress={onOpenWallet}
        accessibilityRole="button"
        accessibilityLabel={walletLabel}
        hitSlop={6}
        style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
      >
        <Ionicons name="wallet-outline" size={18} color={ON_GOLD} />
      </Pressable>
      <Pressable
        onPress={onOpenAccount}
        accessibilityRole="button"
        accessibilityLabel={accountLabel}
        hitSlop={6}
        style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
      >
        <Ionicons name="person-circle-outline" size={21} color={ON_GOLD} />
      </Pressable>
    </View>

    {/* ── row 2 · the city itself ────────────────────────────────────────── */}
    {/*
      The founder's Explore artwork, cropped by `scripts/build-brand-art.mjs` to
      the illustration only: the sheet it came from has the words "Explore Your
      City" and three chips *painted into* its bottom-left corner, which would be
      English on this screen in all four languages and four chips that cannot be
      pressed. The card below is the real one — same position over the same corner
      of the same picture, rendered from this screen's own strings.
    */}
    <View style={styles.banner}>
      <Image
        source={EXPLORE_BANNER}
        style={styles.bannerImage}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
    </View>
    <View style={styles.copy} accessibilityRole="header">
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.subtitle} numberOfLines={2}>
        {subtitle}
      </Text>
    </View>

    {/* ── row 3 · search, with scan as a real button ─────────────────────── */}
    <View style={styles.searchBar}>
      <Ionicons name="search" size={18} color={surface.textMuted} />
      <TextInput
        value={query}
        onChangeText={onChangeQuery}
        placeholder={searchHint}
        placeholderTextColor={surface.textMuted}
        style={styles.input}
        returnKeyType="search"
        accessibilityLabel={searchHint}
      />
      {query.length > 0 ? (
        <Pressable
          onPress={() => onChangeQuery('')}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          hitSlop={8}
          style={styles.clearBtn}
        >
          <Ionicons name="close-circle" size={18} color={surface.textMuted} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onScan}
        accessibilityRole="button"
        accessibilityLabel={scanLabel}
        style={({ pressed }) => [styles.scanBtn, pressed && styles.pressed]}
      >
        <Ionicons name="scan-outline" size={19} color={BRAND_FAMILY.onBrand} />
      </Pressable>
    </View>
  </View>
);

const styles = StyleSheet.create({
  head: {
    backgroundColor: surface.heroTop,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl,
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 40 },
  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    minHeight: 32,
    flexShrink: 1,
    minWidth: 0,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255, 253, 249, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  zoneText: { ...TYPOGRAPHY.labelMd, fontSize: 12, color: ON_GOLD, flexShrink: 1, minWidth: 0 },
  spacer: { flex: 1 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 253, 249, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  /*
   * 16:9 exactly, so the picture is never cropped or stretched — the export's
   * image element ignores `resizeMode`, and an exact ratio makes that irrelevant.
   */
  banner: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: RADII.lg,
    overflow: 'hidden',
    backgroundColor: surface.surface1,
  },
  /*
   * The ratio lives on the plain wrapper, not on the image.
   *
   * An `<Image>` with `aspectRatio` is right on a device and 3× too tall in the
   * browser: React Native Web sizes the image's own box from the asset's pixel
   * height (608) and the ratio only governs a dimension it considers auto, so the
   * banner came out 545 dp tall and pushed the search field off the screen. A
   * plain view holds the ratio exactly on both, and the image fills it.
   */
  bannerImage: { width: '100%', height: '100%' },
  /*
   * The card straddles the picture's bottom edge, the way the artwork's own card
   * does. `gap` on the header is 16, so −44 overlaps it by 28.
   */
  copy: {
    gap: 3,
    marginTop: -44,
    marginHorizontal: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS_ROLE.card,
    backgroundColor: 'rgba(255, 253, 249, 0.94)',
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  title: { ...TYPOGRAPHY.displayLg, fontSize: 21, lineHeight: 25, color: surface.textPrimary },
  subtitle: { ...TYPOGRAPHY.bodySm, fontSize: 12.5, color: surface.textMuted },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 52,
    paddingLeft: SPACING.lg,
    paddingRight: 4,
    borderRadius: RADII.lg,
    backgroundColor: 'rgba(255, 253, 249, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    boxShadow: '3px 3px 8px rgba(150, 120, 70, 0.18), -3px -3px 8px rgba(255, 255, 255, 0.95)',
  },
  input: {
    ...TYPOGRAPHY.bodyMd,
    fontSize: 14.5,
    flex: 1,
    minWidth: 0,
    color: surface.textPrimary,
    paddingVertical: SPACING.sm,
  },
  clearBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scanBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
    boxShadow: '2px 2px 6px rgba(150, 120, 70, 0.18), -2px -2px 6px rgba(255, 255, 255, 0.95)',
  },
  pressed: { opacity: 0.82 },
});
