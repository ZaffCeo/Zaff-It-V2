/**
 * Explore — the discovery and services hub.
 *
 * **Home sells. Explore tells you what else your town can do.** Products,
 * categories, offers and ads stay on Home; this screen owns local businesses,
 * services, mobility, rewards and the rest of the company.
 *
 * Scroll order is the locked founder IA (2026-11-27): header → featured
 * experiences → everyday services → around your neighbourhood → discover by
 * category → exclusives → rewards → grow with Zaff → ecosystem last.
 *
 * Launch treatment follows the brief's P0/P1 table: live rows open real screens,
 * `ready: false` rows and the ecosystem tiles say "Coming soon" instead of
 * opening a screen that cannot take a booking. Nothing here has a price.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BRAND_COLORS, SEMANTIC_RAMPS, SPACING, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { useZaffAds } from '@/features/home/hooks/useZaffAds';
import { FALLBACK_STORES, type StoreInfo } from '@/features/home/homeData';
import type { CustomerStackParamList } from '@/navigation/types';
import { HERO_INK, styles } from '@/screens/customer/explore/exploreHubStyles';

type Nav = NativeStackNavigationProp<CustomerStackParamList>;
type T = ReturnType<typeof getTranslation>;

const surface = SURFACE_CREAM;

/** The two hero cards. Photography is bundled so a cold open has no grey boxes. */
const HEROES = [
  {
    key: 'move',
    titleKey: 'exploreDoorMoveTitle',
    bodyKey: 'exploreDoorMoveBody',
    image: require('../../../../assets/explore/zaff-move.jpg'),
    status: 'coming' as const,
  },
  {
    key: 'services',
    titleKey: 'exploreDoorServicesTitle',
    bodyKey: 'exploreDoorServicesBody',
    image: require('../../../../assets/explore/zaff-services.jpg'),
    status: 'coming' as const,
  },
];

/** `ready` decides whether a tile is a door or a badge — see the file header. */
interface EverydayTile {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: string;
  ready: boolean;
  go?: (navigation: Nav) => void;
}

const EVERYDAY: readonly EverydayTile[] = [
  {
    key: 'fresh',
    icon: 'leaf-outline',
    labelKey: 'exploreDoorFreshTitle',
    // Home owns the Fresh catalogue; this is a shortcut to it, not a second one.
    ready: true,
    // Home owns the Fresh catalogue; this is a shortcut to it, never a second one.
    go: (navigation) => navigation.getParent()?.navigate('HomeTab' as never),
  },
  {
    key: 'shops',
    icon: 'storefront-outline',
    labelKey: 'exploreEverydayShops',
    ready: true,
    go: (navigation) => navigation.navigate('ShopByCategory'),
  },
  {
    key: 'move',
    icon: 'car-outline',
    labelKey: 'exploreEverydayMove',
    ready: false,
  },
  {
    key: 'more',
    icon: 'apps-outline',
    labelKey: 'exploreEverydayMore',
    ready: true,
    go: (navigation) => navigation.navigate('Services'),
  },
];

/** The need-first category grid. Only the ones with a door behind them navigate. */
const NEEDS = [
  {
    key: 'repairs',
    icon: 'hammer-outline',
    labelKey: 'exploreCatRepairs',
    to: 'Services' as const,
  },
  { key: 'mobility', icon: 'car-outline', labelKey: 'exploreCatMobility', to: null },
  { key: 'health', icon: 'medkit-outline', labelKey: 'exploreCatHealth', to: 'Medicine' as const },
  {
    key: 'shops',
    icon: 'storefront-outline',
    labelKey: 'exploreCatShops',
    to: 'ShopByCategory' as const,
  },
  {
    key: 'learning',
    icon: 'book-outline',
    labelKey: 'exploreCatLearning',
    to: 'Services' as const,
  },
  { key: 'care', icon: 'cut-outline', labelKey: 'exploreCatPersonalCare', to: 'Services' as const },
  { key: 'home', icon: 'home-outline', labelKey: 'exploreCatHomeCare', to: 'Services' as const },
] as const;

/** A collection row: an image-free editorial list, because the photos aren't shot yet. */
const EXCLUSIVES = [
  {
    key: 'festival',
    icon: 'sparkles-outline',
    titleKey: 'exploreExclusiveFestival',
    bodyKey: 'exploreExclusiveFestivalBody',
    ctaKey: 'exploreExploreCollection',
  },
  {
    key: 'combos',
    icon: 'gift-outline',
    titleKey: 'exploreExclusiveCombos',
    bodyKey: 'exploreExclusiveCombosBody',
    ctaKey: 'exploreExploreCombos',
  },
  {
    key: 'local',
    icon: 'location-outline',
    titleKey: 'exploreExclusiveLocal',
    bodyKey: 'exploreExclusiveLocalBody',
    ctaKey: 'exploreExploreLocal',
  },
] as const;

const ECOSYSTEM = ['ZaffMail', 'ZaffSite', 'ZaffDrive', 'Zaff Connect'] as const;

export const ExploreHubScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const t: T = getTranslation(useAppStore((s) => s.language));
  const bottomInset = useBottomBarHeight();
  const selectedAddressLabel = useAppStore((s) => s.selectedAddressLabel);

  /*
   * The same hook Home uses. `nearbyStores` is the live, location-scoped list;
   * `FALLBACK_STORES` is only the seed when the query has not answered yet, so
   * the section is never an empty box on a cold open. A store with no data is
   * better than a store with made-up distance — see `StoreRow`.
   */
  const { nearbyStores: liveStores } = useZaffAds();
  const stores: StoreInfo[] = liveStores.length > 0 ? liveStores : FALLBACK_STORES;

  const openStore = (store: StoreInfo) =>
    navigation.navigate('StoreDetail', { storeId: store.id, storeName: store.name });

  const label = (key: string) => (t as unknown as Record<string, string>)[key];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomInset + SPACING.xxl }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── 01 · Header — editorial, small, content-first ──────────────── */}
        <View style={styles.header}>
          <Text style={[styles.h1, { color: surface.textPrimary }]}>{t.navExplore}</Text>
          <Text style={[styles.h1Sub, { color: surface.textMuted }]}>{t.exploreHeaderSub}</Text>
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => navigation.navigate('AddressBook')}
              accessibilityRole="button"
              accessibilityLabel={selectedAddressLabel}
              style={[styles.locationPill, { borderColor: surface.border }]}
            >
              <Ionicons name="location-sharp" size={13} color={BRAND_COLORS.goldenYellowPressed} />
              <Text style={[styles.locationText, { color: surface.textPrimary }]} numberOfLines={1}>
                {selectedAddressLabel}
              </Text>
              <Ionicons name="chevron-down" size={12} color={surface.textMuted} />
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('UniversalSearch')}
              accessibilityRole="button"
              accessibilityLabel={t.exploreSearchHint}
              style={[styles.searchCapsule, { borderColor: surface.border }]}
            >
              <Ionicons name="search" size={15} color={surface.textMuted} />
              <Text
                style={[styles.searchPlaceholder, { color: surface.textMuted }]}
                numberOfLines={1}
              >
                {t.exploreSearchHint}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* ── 02 · Featured experiences — full-bleed photography ─────────── */}
        <Section label={t.exploreFeaturedSection} title={t.exploreFeaturedTitle}>
          {HEROES.map((hero) => (
            <Pressable
              key={hero.key}
              onPress={() => navigation.navigate('Services')}
              accessibilityRole="button"
              accessibilityLabel={label(hero.titleKey)}
              style={({ pressed }) => [styles.heroCard, { opacity: pressed ? 0.94 : 1 }]}
            >
              <Image source={hero.image} style={StyleSheet.absoluteFill} contentFit="cover" />
              {/*
                The scrim is what makes white type survive a photograph. It sits
                over the bottom third only, so the subject stays visible and the
                text never floats on a bright patch of sky.
              */}
              <View style={styles.heroScrim} />
              <View style={styles.heroCopy}>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>{t.zaffidStateComingSoon}</Text>
                </View>
                <Text style={styles.heroTitle}>{label(hero.titleKey)}</Text>
                <View style={styles.heroFootRow}>
                  <Text style={styles.heroBody} numberOfLines={1}>
                    {label(hero.bodyKey)}
                  </Text>
                  <Ionicons name="arrow-forward" size={16} color={HERO_INK.base} />
                </View>
              </View>
            </Pressable>
          ))}
        </Section>

        {/* ── 03 · Everyday services — 2×2 icon grid ─────────────────────── */}
        <Section label={t.exploreEverydayTitle} title={t.exploreEverydaySub}>
          <View style={styles.tileGrid}>
            {EVERYDAY.map((tile) => (
              <Pressable
                key={tile.key}
                onPress={tile.ready && tile.go ? () => tile.go!(navigation) : undefined}
                accessibilityRole="button"
                accessibilityLabel={label(tile.labelKey)}
                accessibilityState={{ disabled: !tile.ready }}
                style={({ pressed }) => [
                  styles.tile,
                  { borderColor: surface.border },
                  pressed && tile.ready && { opacity: 0.92 },
                  !tile.ready && styles.tileDisabled,
                ]}
              >
                <View style={styles.tileIcon}>
                  <Ionicons
                    name={tile.icon}
                    size={20}
                    color={tile.ready ? BRAND_COLORS.goldenYellowPressed : surface.textMuted}
                  />
                </View>
                <Text style={[styles.tileLabel, { color: surface.textPrimary }]} numberOfLines={1}>
                  {label(tile.labelKey)}
                </Text>
                {!tile.ready ? (
                  <Text style={[styles.tileNote, { color: surface.textMuted }]} numberOfLines={1}>
                    {t.zaffidStateComingSoon}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        </Section>

        {/* ── 04 · Around your neighbourhood — real, live, location-scoped ── */}
        <Section
          label={t.exploreAroundSection}
          title={t.exploreAroundSub}
          subtitle={t.exploreAroundBody}
          action={{ label: t.exploreSeeAll, onPress: () => navigation.navigate('ShopByCategory') }}
        >
          {stores.length === 0 ? (
            <Text style={[styles.emptyNote, { color: surface.textMuted }]}>
              {t.exploreAroundEmpty}
            </Text>
          ) : (
            stores.slice(0, 4).map((store) => (
              <Pressable
                key={store.id}
                onPress={() => openStore(store)}
                accessibilityRole="button"
                accessibilityLabel={store.name}
                style={({ pressed }) => [
                  styles.storeRow,
                  { borderColor: surface.border },
                  { opacity: pressed ? 0.92 : 1 },
                ]}
              >
                <View style={[styles.storeMonogram, { backgroundColor: surface.surface2 }]}>
                  <Text
                    style={[styles.storeMonogramText, { color: BRAND_COLORS.goldenYellowPressed }]}
                  >
                    {store.name
                      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
                      .slice(0, 2)
                      .toUpperCase()}
                  </Text>
                </View>
                <View style={styles.storeCopy}>
                  <Text
                    style={[styles.storeName, { color: surface.textPrimary }]}
                    numberOfLines={1}
                  >
                    {store.name}
                  </Text>
                  <Text style={[styles.storeMeta, { color: surface.textMuted }]} numberOfLines={1}>
                    {store.address_line1} · {store.city}
                  </Text>
                  <View style={styles.storeTags}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: store.is_open
                            ? SEMANTIC_RAMPS.success.base
                            : surface.textMuted,
                        },
                      ]}
                    />
                    <Text style={[styles.storeStatus, { color: surface.textMuted }]}>
                      {store.is_open ? t.exploreOpenNow : t.exploreClosedNow}
                    </Text>
                    <Text style={[styles.storeStatus, { color: surface.textMuted }]}>
                      · {store.prep_time_minutes} min
                    </Text>
                  </View>
                </View>
                <View style={styles.storeCta}>
                  <Text style={[styles.storeCtaText, { color: BRAND_COLORS.goldenYellowPressed }]}>
                    {t.exploreViewShop}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </Section>

        {/* ── 05 · Discover by category — need first, not aisle ─────────── */}
        <Section label={t.exploreCategoryTitle} title={t.exploreCategorySub}>
          <View style={styles.tileGrid}>
            {NEEDS.map((need) => (
              <Pressable
                key={need.key}
                onPress={() => (need.to ? navigation.navigate(need.to) : undefined)}
                accessibilityRole="button"
                accessibilityLabel={label(need.labelKey)}
                style={({ pressed }) => [
                  styles.tile,
                  { borderColor: surface.border },
                  pressed && need.to && { opacity: 0.92 },
                ]}
              >
                <View style={styles.tileIcon}>
                  <Ionicons
                    name={need.icon}
                    size={20}
                    color={need.to ? BRAND_COLORS.goldenYellowPressed : surface.textMuted}
                  />
                </View>
                <Text style={[styles.tileLabel, { color: surface.textPrimary }]} numberOfLines={1}>
                  {label(need.labelKey)}
                </Text>
              </Pressable>
            ))}
          </View>
        </Section>

        {/* ── 06 · Zaff Exclusives — editorial collection list ──────────── */}
        <Section label={t.exploreExclusivesTitle} title={t.exploreExclusivesSub}>
          {EXCLUSIVES.map((row) => (
            <Pressable
              key={row.key}
              onPress={() => navigation.navigate('ShopByCategory')}
              accessibilityRole="button"
              accessibilityLabel={label(row.titleKey)}
              style={({ pressed }) => [
                styles.listRow,
                { borderColor: surface.border },
                { opacity: pressed ? 0.92 : 1 },
              ]}
            >
              <View style={[styles.listIcon, { backgroundColor: surface.surface2 }]}>
                <Ionicons name={row.icon} size={17} color={BRAND_COLORS.goldenYellowPressed} />
              </View>
              <View style={styles.listCopy}>
                <Text style={[styles.listTitle, { color: surface.textPrimary }]} numberOfLines={1}>
                  {label(row.titleKey)}
                </Text>
                <Text style={[styles.listBody, { color: surface.textMuted }]} numberOfLines={2}>
                  {label(row.bodyKey)}
                </Text>
              </View>
              <View style={styles.listCta}>
                <Text style={[styles.listCtaText, { color: BRAND_COLORS.goldenYellowPressed }]}>
                  {label(row.ctaKey)}
                </Text>
                <Ionicons name="arrow-forward" size={12} color={BRAND_COLORS.goldenYellowPressed} />
              </View>
            </Pressable>
          ))}
        </Section>

        {/* ── 07 · Rewards & community — compact action rows ─────────────── */}
        <Section label={t.exploreRewardsTitle} title={t.exploreRewardsSub}>
          <ActionRow
            icon="wallet-outline"
            title={t.wlZaffCoin}
            body={t.exploreRewardsCoinBody}
            onPress={() => navigation.navigate('Wallet')}
          />
          <ActionRow
            icon="gift-outline"
            title={t.exploreRewardsInviteTitle}
            body={t.exploreRewardsInviteBody}
            onPress={() => navigation.navigate('Invite')}
          />
          <ActionRow
            icon="heart-outline"
            title={t.exploreRewardsPicksTitle}
            body={t.exploreRewardsPicksBody}
            onPress={() => navigation.navigate('ShopByCategory')}
          />
          <ActionRow
            icon="chatbubble-ellipses-outline"
            title={t.exploreRewardsFeedbackTitle}
            body={t.exploreRewardsFeedbackBody}
            onPress={() => navigation.navigate('ZaffyChat')}
          />
        </Section>

        {/* ── 08 · Grow with Zaff — real onboarding routes, not banners ──── */}
        <Section label={t.exploreGrowTitle} title={t.exploreGrowSub}>
          <ActionRow
            icon="briefcase-outline"
            title={t.exploreGrowSellerTitle}
            body={t.exploreGrowSellerBody}
            onPress={() => navigation.navigate('MerchantRegister')}
          />
          <ActionRow
            icon="bicycle-outline"
            title={t.exploreGrowRiderTitle}
            body={t.exploreGrowRiderBody}
            onPress={() => navigation.navigate('RequestIt')}
          />
          <ActionRow
            icon="people-outline"
            title={t.exploreGrowPartnerTitle}
            body={t.exploreGrowPartnerBody}
            onPress={() => navigation.navigate('VipConcierge')}
          />
        </Section>

        {/* ── 09 · The Zaff ecosystem — dark, last, honestly a preview ───── */}
        <View style={styles.ecoWrap}>
          <Text style={styles.ecoTitle}>{t.exploreEcosystemTitle}</Text>
          <Text style={styles.ecoSub}>{t.exploreEcosystemSub}</Text>
          <View style={styles.ecoGrid}>
            {ECOSYSTEM.map((name) => (
              <View key={name} style={styles.ecoTile}>
                <Text style={styles.ecoName}>{name}</Text>
                <Text style={styles.ecoNote}>{t.zaffidStateComingSoon}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/* ──────────────────────────────────────────────────────────────────────────
 * Section shell: label, title, optional subtitle, optional See-all.
 * Keeping it one component is what holds the 16/20/24 spacing rhythm, and it is
 * the reason seven sections do not drift into seven different paddings.
 * ────────────────────────────────────────────────────────────────────────── */
const Section: React.FC<{
  label: string;
  title: string;
  subtitle?: string;
  action?: { label: string; onPress: () => void };
  children: React.ReactNode;
}> = ({ label, title, subtitle, action, children }) => (
  <View style={styles.section}>
    <Text style={[styles.sectionLabel, { color: surface.textMuted }]}>{label.toUpperCase()}</Text>
    <View style={styles.sectionHeadRow}>
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>{title}</Text>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={8}
        >
          <Text style={[styles.sectionAction, { color: BRAND_COLORS.goldenYellowPressed }]}>
            {action.label} →
          </Text>
        </Pressable>
      ) : null}
    </View>
    {subtitle ? (
      <Text style={[styles.sectionSub, { color: surface.textMuted }]}>{subtitle}</Text>
    ) : null}
    <View style={styles.sectionBody}>{children}</View>
  </View>
);

/* A compact action row, used by rewards and grow. */
const ActionRow: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  onPress: () => void;
}> = ({ icon, title, body, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={title}
    style={({ pressed }) => [
      styles.listRow,
      { borderColor: surface.border },
      { opacity: pressed ? 0.92 : 1 },
    ]}
  >
    <View style={[styles.listIcon, { backgroundColor: surface.surface2 }]}>
      <Ionicons name={icon} size={17} color={BRAND_COLORS.goldenYellowPressed} />
    </View>
    <View style={styles.listCopy}>
      <Text style={[styles.listTitle, { color: surface.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <Text style={[styles.listBody, { color: surface.textMuted }]} numberOfLines={2}>
        {body}
      </Text>
    </View>
    <Ionicons name="chevron-forward" size={15} color={surface.textMuted} />
  </Pressable>
);
