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
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';

import { BrandMark } from './ExploreKit';
import { ON_GOLD, ON_GOLD_CHIP, surface } from '@/features/explore/exploreStyles';

export interface ExploreHeroProps {
  /** The bilingual subtitle line already in the phrase catalogue. */
  title: string;
  subtitle: string;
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
      {/*
        `minWidth: 0` is the whole fix for the clipped pill: a flex child in a row
        refuses to shrink below its text width unless it is allowed to, and a
        Pressable's default `flexShrink` is 0.
      */}
      <Pressable
        onPress={onOpenZone}
        accessibilityRole="button"
        accessibilityLabel={subtitle}
        style={({ pressed }) => [styles.zonePill, pressed && styles.pressed]}
      >
        <Ionicons name="location" size={13} color={ON_GOLD} />
        <Text style={styles.zoneText} numberOfLines={1}>
          Makrana · Borawar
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

    {/* ── row 2 · what this screen is for ────────────────────────────────── */}
    <View style={styles.copy}>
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
        <Ionicons name="scan-outline" size={19} color={ON_GOLD} />
      </Pressable>
    </View>
  </View>
);

const styles = StyleSheet.create({
  head: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: SPACING.screenPadding,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
    /*
     * A hairline of the *page* colour at the bottom, so the gold block does not
     * collide with the cream section that follows. Without it the two light
     * yellows meet with no edge and the header reads as a washed-out banner.
     */
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl,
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
    backgroundColor: ON_GOLD_CHIP,
  },
  zoneText: { ...TYPOGRAPHY.labelMd, fontSize: 12, color: ON_GOLD, flexShrink: 1, minWidth: 0 },
  spacer: { flex: 1 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ON_GOLD_CHIP,
  },
  copy: { gap: 2 },
  title: { ...TYPOGRAPHY.displayLg, fontSize: 24, lineHeight: 28, color: ON_GOLD },
  subtitle: { ...TYPOGRAPHY.bodySm, fontSize: 12.5, color: ON_GOLD, opacity: 0.82 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 52,
    paddingLeft: SPACING.lg,
    paddingRight: 4,
    borderRadius: RADII.lg,
    backgroundColor: surface.surface1,
  },
  input: {
    ...TYPOGRAPHY.bodyMd,
    fontSize: 14.5,
    flex: 1,
    minWidth: 0,
    color: surface.textPrimary,
    paddingVertical: SPACING.sm,
  },
  clearBtn: { padding: 2 },
  scanBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  pressed: { opacity: 0.82 },
});
