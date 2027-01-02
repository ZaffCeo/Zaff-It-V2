/**
 * ExploreCommandHero — Clean editorial glass header for Explore v4.
 *
 * Designed for instant scan-clarity: Row 1 holds Brand + Zone drawer + Wallet +
 * Account; Row 2 merges Live status + Town Pulse + headline without a 210dp
 * billboard pushing verticals below the fold; Row 3 hosts Search + Zaffy + Scan;
 * Row 4 filters verticals with clean intent pills.
 */

import React, { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, TextInput } from '@/components/LocalizedText';
import { PressableScale, PulsingDot } from '@/shared/ui';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { BRAND_FAMILY, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { BrandMark, ZoneStrip } from './ExploreKit';
import { exploreLenses, type ExploreLens } from './exploreDiscovery';
import type { ExploreCopy } from './exploreSeed';
import type { ExploreZone } from './exploreTypes';
import { exploreV3Styles as s, WEB_INPUT_RESET } from './exploreDiscoveryStyles';

const ZAFF_COIN_IMG = require('../../../assets/zaffcoin-v2.webp');

const LENS_ICONS: Record<ExploreLens, keyof typeof Ionicons.glyphMap> = {
  all: 'compass-outline',
  rides_parcel: 'car-sport-outline',
  pros_repair: 'construct-outline',
  food_care: 'fast-food-outline',
  buy_sell_stay: 'storefront-outline',
};

export interface ExploreCommandHeroProps {
  t: ExploreCopy;
  zone: ExploreZone;
  zoneName: string;
  pulseHeadline: string;
  zoneSummaryText: string;
  query: string;
  lens: ExploreLens;
  onChangeQuery: (value: string) => void;
  onSelectZone: (zone: ExploreZone) => void;
  onSelectLens: (lens: ExploreLens) => void;
  onOpenWallet: () => void;
  onOpenAccount: () => void;
  onScan: () => void;
  onOpenZaffy: () => void;
}

export const ExploreCommandHero: React.FC<ExploreCommandHeroProps> = ({
  t,
  zone,
  zoneName,
  pulseHeadline,
  zoneSummaryText,
  query,
  lens,
  onChangeQuery,
  onSelectZone,
  onSelectLens,
  onOpenWallet,
  onOpenAccount,
  onScan,
  onOpenZaffy,
}) => {
  const [zoneDrawerOpen, setZoneDrawerOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const lenses = exploreLenses(t);

  return (
    <View style={s.heroShell}>
      {/* Row 1: Brand + Interactive Zone Switcher + Wallet + Account */}
      <View style={s.topBar}>
        <BrandMark size={26} />
        <PressableScale
          testID="explore-zone-pill"
          onPress={() => setZoneDrawerOpen((open) => !open)}
          style={s.zonePillWrap}
          containerStyle={s.zonePill}
          accessibilityRole="button"
          accessibilityLabel={zoneName}
        >
          <Ionicons name="location" size={14} color={SURFACE_CREAM.textPrimary} />
          <Text style={s.zonePillText} numberOfLines={1}>
            {zoneName}
          </Text>
          <Ionicons
            name={zoneDrawerOpen ? 'chevron-up' : 'chevron-down'}
            size={13}
            color={SURFACE_CREAM.textPrimary}
          />
        </PressableScale>

        <View style={s.topSpacer} />

        <PressableScale
          testID="explore-wallet-btn"
          onPress={onOpenWallet}
          containerStyle={s.topActionBtn}
          accessibilityRole="button"
          accessibilityLabel={t.a11yOpenWalletChip}
        >
          <Image
            source={ZAFF_COIN_IMG}
            style={s.coinArt}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        </PressableScale>

        <PressableScale
          testID="explore-account-btn"
          onPress={onOpenAccount}
          containerStyle={s.topActionBtn}
          accessibilityRole="button"
          accessibilityLabel={t.a11yOpenAccountChip}
        >
          <Ionicons name="person-circle-outline" size={22} color={SURFACE_CREAM.textPrimary} />
        </PressableScale>
      </View>

      {zoneDrawerOpen ? (
        <View style={s.zoneDrawer}>
          <Text style={s.zoneDrawerTitle}>{t.explore3ZonesDrawerLabel}</Text>
          <ZoneStrip
            selected={zone}
            onSelect={(next) => {
              onSelectZone(next);
              setZoneDrawerOpen(false);
            }}
            t={t}
          />
        </View>
      ) : null}

      {/* Row 2: Clean Editorial Title + Live Town Status Pill */}
      <View style={s.editorialHead} accessibilityRole="header">
        <View style={s.liveInlineRow}>
          <View style={s.liveInlinePill}>
            <PulsingDot color={SURFACE_CREAM.greenChipText} />
            <Text style={s.liveBadgeText} numberOfLines={1}>
              {t.explore3LiveBadge}
            </Text>
          </View>
          <Text style={s.pulseInlineSub} numberOfLines={1}>
            {zoneSummaryText}
          </Text>
        </View>
        <Text style={s.heroTitle} numberOfLines={1}>
          {t.explore2Title}
        </Text>
        <Text style={s.heroSubtitle} numberOfLines={2}>
          {pulseHeadline}
        </Text>
      </View>

      {/* Row 3: Universal Search + Zaffy AI + Parchi Scan */}
      <View style={[s.searchRow, searchFocused && s.searchRowFocused]}>
        <Ionicons name="search" size={18} color={SURFACE_CREAM.textMuted} />
        <TextInput
          testID="explore-search-input"
          value={query}
          onChangeText={onChangeQuery}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          placeholder={t.explore2SearchHint}
          placeholderTextColor={SURFACE_CREAM.textMuted}
          style={[s.searchInput, WEB_INPUT_RESET]}
          returnKeyType="search"
          accessibilityLabel={t.explore2SearchHint}
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => onChangeQuery('')}
            accessibilityRole="button"
            accessibilityLabel={t.exploreClearSearch}
            style={s.searchIconBtn}
          >
            <Ionicons name="close-circle" size={18} color={SURFACE_CREAM.textMuted} />
          </Pressable>
        ) : null}
        <PressableScale
          testID="explore-zaffy-btn"
          onPress={onOpenZaffy}
          containerStyle={s.zaffyMiniBtn}
          accessibilityRole="button"
          accessibilityLabel={t.explore3ZaffyChip}
        >
          <ZaffyMark size={18} color={SURFACE_CREAM.textPrimary} />
        </PressableScale>
        <PressableScale
          testID="explore-scan-btn"
          onPress={onScan}
          containerStyle={s.scanCtaBtn}
          accessibilityRole="button"
          accessibilityLabel={t.a11yScanParchi}
        >
          <Ionicons name="scan-outline" size={19} color={BRAND_FAMILY.onBrand} />
        </PressableScale>
      </View>

      {/* Row 4: Intent Lens Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.lensRow}
      >
        {lenses.map((item) => {
          const active = item.id === lens;
          const icon = LENS_ICONS[item.id] ?? 'apps-outline';
          return (
            <PressableScale
              key={item.id}
              testID={`explore-lens-${item.id}`}
              onPress={() => onSelectLens(item.id)}
              containerStyle={active ? [s.lensChip, s.lensChipActive] : s.lensChip}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
            >
              <Ionicons
                name={icon}
                size={15}
                color={active ? SURFACE_CREAM.surface1 : SURFACE_CREAM.textSecondary}
              />
              <Text style={[s.lensChipText, active && s.lensChipTextActive]} numberOfLines={1}>
                {item.label}
              </Text>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
};
